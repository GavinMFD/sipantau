"""Impor observasi ke DB dan sinkronisasi flag kualitas data."""

from dataclasses import dataclass

import pandas as pd
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.analytics.data_quality import detect_flags
from app.models import Commodity, DataQualityFlag, Observation

VALUE_COLS = ["ihk", "mtm", "ytd", "yoy", "andil"]
TEXT_COLS = ["status_data", "keterangan"]


@dataclass
class ImportResult:
    ditambah: int
    diperbarui: int
    tidak_berubah: int


def _clean(v: object) -> float | None:
    return None if pd.isna(v) else float(v)  # type: ignore[arg-type]


def _clean_text(v: object) -> str | None:
    if v is None or pd.isna(v):
        return None
    s = str(v).strip()
    return s or None


def import_observations(
    db: Session, df: pd.DataFrame, *, replace: bool = False
) -> ImportResult:
    """Upsert observasi per (komoditas, bulan) dari DataFrame hasil ``validate``. Tidak commit.

    Jika ``replace=True``, seluruh observasi dan flag lama dihapus terlebih dahulu sebelum
    memasukkan isi ``df`` (berguna untuk menganalisis satu tahun/periode tertentu saja).
    """
    ids = {c.nama: c.id for c in db.scalars(select(Commodity))}
    if replace:
        db.execute(delete(DataQualityFlag))
        db.execute(delete(Observation))
        db.flush()
        existing: dict[tuple[int, object], Observation] = {}
    else:
        existing = {(o.commodity_id, o.bulan): o for o in db.scalars(select(Observation))}
    has_text = {c: c in df.columns for c in TEXT_COLS}
    added = updated = same = 0
    for r in df.itertuples(index=False):
        key = (ids[r.komoditas], r.bulan.date())
        values: dict[str, float | str | None] = {c: _clean(getattr(r, c)) for c in VALUE_COLS}
        for c in TEXT_COLS:
            values[c] = _clean_text(getattr(r, c)) if has_text[c] else None
        obs = existing.get(key)
        if obs is None:
            db.add(Observation(commodity_id=key[0], bulan=key[1], **values))  # type: ignore[arg-type]
            added += 1
        elif any(getattr(obs, c) != v for c, v in values.items()):
            for c, v in values.items():
                setattr(obs, c, v)
            updated += 1
        else:
            same += 1
    db.flush()
    return ImportResult(added, updated, same)


def load_observations_df(db: Session) -> pd.DataFrame:
    """Seluruh observasi sebagai DataFrame (id, komoditas, bulan, nilai, dan metadata sumber)."""
    all_cols = [*VALUE_COLS, *TEXT_COLS]
    rows = db.execute(
        select(Observation.id, Commodity.nama.label("komoditas"), Observation.bulan,
               *[getattr(Observation, c) for c in all_cols])
        .join(Commodity).order_by(Commodity.id, Observation.bulan)
    ).all()
    df = pd.DataFrame(rows, columns=["id", "komoditas", "bulan", *all_cols])
    df["bulan"] = pd.to_datetime(df["bulan"])
    return df


def refresh_flags(db: Session) -> int:
    """Hitung ulang flag otomatis untuk seluruh data. Status konfirmasi BPS pada flag yang
    masih berlaku dipertahankan; flag yang tidak lagi terdeteksi dihapus. Tidak commit."""
    df = load_observations_df(db)
    obs_id = {(r.komoditas, r.bulan): r.id for r in df.itertuples()}
    detected = {(obs_id[(f.komoditas, f.bulan)], f.jenis): f.keterangan for f in detect_flags(df)}
    current = {(f.observation_id, f.jenis): f for f in db.scalars(select(DataQualityFlag))}
    for key, flag in current.items():
        if key in detected:
            flag.keterangan = detected[key]
        else:
            db.delete(flag)
    for (oid, jenis), ket in detected.items():
        if (oid, jenis) not in current:
            db.add(DataQualityFlag(observation_id=oid, jenis=jenis, keterangan=ket))
    db.flush()
    return len(detected)
