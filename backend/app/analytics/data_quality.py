"""Pembacaan, validasi, dan deteksi kualitas data inflasi (murni pandas, tanpa web/DB).

Format masukan: tabel panjang, satu baris per (bulan, komoditas), kolom
``bulan, komoditas, ihk, mtm`` (wajib) dan ``ytd, yoy, andil`` (opsional).
MtM publikasi BPS dipakai apa adanya; IHK hanya untuk mendeteksi ketidakkonsistenan.
Baris yang ditandai TIDAK dihapus atau diubah.
"""

import io
import re
from dataclasses import dataclass, field

import pandas as pd

REQUIRED = ["bulan", "komoditas", "ihk", "mtm"]
OPTIONAL = ["ytd", "yoy", "andil"]
TEXT_OPTIONAL = ["status_data", "keterangan"]
ALIASES: dict[str, set[str]] = {
    "bulan": {"bulan", "periode", "tanggal"},
    "komoditas": {"komoditas", "nama komoditas"},
    "ihk": {"ihk"},
    "mtm": {"mtm", "mtm (%)", "m-to-m", "m-to-m (%)", "inflasi mtm", "inflasi mtm (%)"},
    "ytd": {"ytd", "ytd (%)", "y-to-d", "y-to-d (%)", "inflasi ytd"},
    "yoy": {"yoy", "yoy (%)", "y-on-y", "y-on-y (%)", "inflasi yoy"},
    "andil": {"andil", "andil (%)", "andil inflasi", "andil inflasi (%)", "andil mtm"},
    "status_data": {"status_data", "status data"},
    "keterangan": {"keterangan", "catatan sumber"},
}
TOLERANSI_PP = 0.1  # batas selisih MtM BPS vs hitung ulang IHK (poin persen)
# Bulan pertama setelah penyesuaian tahun dasar IHK oleh BPS.
BASE_YEAR_BREAKS = [pd.Timestamp("2024-01-01")]
JENIS_SELISIH = "selisih_mtm_ihk"
JENIS_DISKONTINUITAS = "diskontinuitas_tahun_dasar"
JENIS_ESTIMASI = "data_estimasi"
MAX_ERRORS = 20

_BULAN_ID = {"januari": 1, "jan": 1, "februari": 2, "feb": 2, "pebruari": 2, "maret": 3,
             "mar": 3, "april": 4, "apr": 4, "mei": 5, "juni": 6, "jun": 6, "juli": 7, "jul": 7,
             "agustus": 8, "agu": 8, "agt": 8, "ags": 8, "aug": 8, "september": 9, "sep": 9,
             "oktober": 10, "okt": 10, "oct": 10, "november": 11, "nov": 11, "desember": 12,
             "des": 12, "dec": 12, "may": 5}


class DataValidationError(Exception):
    def __init__(self, errors: list[str]) -> None:
        super().__init__("; ".join(errors))
        self.errors = errors


@dataclass
class QualityFlag:
    komoditas: str
    bulan: pd.Timestamp
    jenis: str
    keterangan: str


@dataclass
class ValidationResult:
    data: pd.DataFrame
    peringatan: list[str] = field(default_factory=list)


def _norm(s: str) -> str:
    return " ".join(str(s).split()).casefold()


def fmt(x: float) -> str:
    """Format angka gaya Indonesia, 2 desimal (1234.5 -> '1234,50')."""
    return f"{x:.2f}".replace(".", ",")


def read_table(content: bytes, filename: str) -> pd.DataFrame:
    """Baca CSV/Excel menjadi DataFrame bertipe string."""
    if not content:
        raise DataValidationError(["Berkas kosong."])
    name = filename.lower()
    try:
        if name.endswith((".xlsx", ".xls")):
            return pd.read_excel(io.BytesIO(content), dtype=str)
        if name.endswith(".csv"):
            try:
                text = content.decode("utf-8-sig")
            except UnicodeDecodeError:
                text = content.decode("latin-1")
            # sep=None: deteksi otomatis koma atau titik koma (umum pada CSV berlokal Indonesia).
            return pd.read_csv(io.StringIO(text), sep=None, engine="python", dtype=str)
    except DataValidationError:
        raise
    except Exception as e:  # noqa: BLE001  pesan pustaka diteruskan ke pengguna
        raise DataValidationError([f"Berkas tidak dapat dibaca: {e}"]) from e
    raise DataValidationError(["Format berkas harus .csv, .xlsx, atau .xls."])


def _parse_month(s: pd.Series) -> pd.Series:
    def one(v: object) -> pd.Timestamp:
        if pd.isna(v) or not str(v).strip():
            return pd.NaT
        txt = _norm(str(v))
        m = re.fullmatch(r"([a-z]+)[\s\-/]+(\d{4})", txt)
        if m and m.group(1) in _BULAN_ID:
            return pd.Timestamp(year=int(m.group(2)), month=_BULAN_ID[m.group(1)], day=1)
        ts = pd.to_datetime(txt, errors="coerce", dayfirst=not re.match(r"\d{4}", txt))
        return pd.NaT if pd.isna(ts) else pd.Timestamp(year=ts.year, month=ts.month, day=1)

    return s.map(one)


def _parse_number(s: pd.Series) -> pd.Series:
    t = s.astype("string").str.strip().str.replace("%", "", regex=False)
    t = t.str.replace("\u2212", "-", regex=False)  # tanda minus Unicode
    both = t.str.contains(".", regex=False) & t.str.contains(",", regex=False)
    t = t.where(~both.fillna(False), t.str.replace(".", "", regex=False))  # 1.234,56
    t = t.str.replace(",", ".", regex=False)
    return pd.to_numeric(t.replace("", pd.NA), errors="coerce")


def _merge_year_month(raw: pd.DataFrame) -> pd.DataFrame:
    """Format BPS: kolom 'Tahun' dan 'Bulan' (angka 1-12) terpisah -> satu kolom 'YYYY-MM'."""
    cols = {_norm(c): c for c in raw.columns}
    if "tahun" not in cols or "bulan" not in cols:
        return raw
    th = pd.to_numeric(raw[cols["tahun"]], errors="coerce")
    bl = pd.to_numeric(raw[cols["bulan"]], errors="coerce")
    ok = th.notna() & bl.notna()
    merged = (th.astype("Int64").astype("string") + "-" + bl.astype("Int64").astype("string")
              .str.zfill(2)).where(ok, raw[cols["bulan"]])
    return raw.drop(columns=[cols["tahun"]]).assign(**{cols["bulan"]: merged})


def validate(raw: pd.DataFrame, commodity_names: list[str]) -> ValidationResult:
    """Validasi skema & isi. Melempar DataValidationError jika ada kesalahan pemblokir."""
    errors: list[str] = []
    raw = _merge_year_month(raw)
    rename: dict[str, str] = {}
    for col in raw.columns:
        for target, names in ALIASES.items():
            if _norm(col) in names and target not in rename.values():
                rename[col] = target
    df = raw.rename(columns=rename)
    missing = [c for c in REQUIRED if c not in df.columns]
    if missing:
        raise DataValidationError([f"Kolom wajib tidak ditemukan: {', '.join(missing)}. "
                                   f"Kolom yang dibaca: {', '.join(map(str, raw.columns))}."])
    df = df[[c for c in REQUIRED + OPTIONAL + TEXT_OPTIONAL if c in df.columns]].copy()
    df = df.dropna(how="all")
    if df.empty:
        raise DataValidationError(["Berkas tidak berisi baris data."])
    baris = df.index + 2  # nomor baris di berkas (baris 1 = header)

    def report(mask: pd.Series, msg: str) -> None:
        if mask.any():
            rows = ", ".join(map(str, baris[mask.to_numpy()][:10]))
            errors.append(f"{msg} (baris {rows}{', …' if mask.sum() > 10 else ''}).")

    by_norm = {_norm(n): n for n in commodity_names}
    raw_kom = df["komoditas"]
    df["komoditas"] = raw_kom.map(lambda v: by_norm.get(_norm(v)) if pd.notna(v) else None)
    report(raw_kom.isna(), "Komoditas kosong")
    unknown = raw_kom.notna() & df["komoditas"].isna()
    if unknown.any():
        names = ", ".join(sorted(set(map(str, raw_kom[unknown]))))
        report(unknown, f"Komoditas tidak dikenal: {names}")

    raw_bulan = df["bulan"]
    df["bulan"] = _parse_month(raw_bulan)
    report(raw_bulan.isna(), "Bulan kosong")
    report(raw_bulan.notna() & df["bulan"].isna(), "Format bulan tidak dikenali")

    for col in REQUIRED[2:] + [c for c in OPTIONAL if c in df.columns]:
        raw_col = df[col]
        df[col] = _parse_number(raw_col)
        blank = raw_col.isna() | (raw_col.astype("string").str.strip() == "")
        if col in REQUIRED:
            report(blank, f"Nilai {col.upper()} kosong")
        report(~blank & df[col].isna(), f"Nilai {col.upper()} bukan angka")
    report(df["ihk"] <= 0, "IHK harus lebih besar dari 0")
    report(df["mtm"] <= -100, "MtM harus lebih besar dari -100%")

    dup = df.duplicated(["komoditas", "bulan"], keep=False) & df["komoditas"].notna()
    report(dup & df["bulan"].notna(), "Duplikasi pasangan bulan × komoditas")

    if errors:
        raise DataValidationError(errors[:MAX_ERRORS])
    for col in OPTIONAL:
        if col not in df.columns:
            df[col] = float("nan")
    for col in TEXT_OPTIONAL:
        if col in df.columns:
            s = df[col].astype("string").str.strip()
            df[col] = s.where(s.notna() & (s != ""), None).astype(object)
        else:
            df[col] = None
    df = df.sort_values(["komoditas", "bulan"]).reset_index(drop=True)
    return ValidationResult(data=df, peringatan=completeness_warnings(df, commodity_names))


def completeness_warnings(df: pd.DataFrame, commodity_names: list[str]) -> list[str]:
    """Peringatan (bukan pemblokir) jika panel bulan × komoditas tidak lengkap."""
    if df.empty:
        return ["Belum ada data observasi."]
    months = pd.date_range(df["bulan"].min(), df["bulan"].max(), freq="MS")
    warnings = []
    for nama in commodity_names:
        have = set(df.loc[df["komoditas"] == nama, "bulan"])
        lack = [m for m in months if m not in have]
        if len(lack) == len(months):
            warnings.append(f"{nama}: belum ada data.")
        elif lack:
            daftar = ", ".join(m.strftime("%Y-%m") for m in lack[:6])
            warnings.append(f"{nama}: {len(lack)} bulan tidak ada data ({daftar}"
                            f"{', …' if len(lack) > 6 else ''}).")
    return warnings


def detect_flags(df: pd.DataFrame) -> list[QualityFlag]:
    """Tandai baris yang MtM BPS-nya berbeda > TOLERANSI_PP dari hitung ulang IHK.

    Pada bulan pergantian tahun dasar (BASE_YEAR_BREAKS) jenisnya diskontinuitas, karena IHK
    sebelum dan sesudahnya tidak sebanding. Bulan tanpa data bulan sebelumnya dilewati.
    """
    d = df.sort_values(["komoditas", "bulan"])
    g = d.groupby("komoditas")
    prev_ihk, prev_bulan = g["ihk"].shift(), g["bulan"].shift()
    consecutive = prev_bulan + pd.DateOffset(months=1) == d["bulan"]
    mtm_ihk = (d["ihk"] / prev_ihk - 1) * 100
    selisih = d["mtm"] - mtm_ihk
    flags = []
    for i in d.index[consecutive & (selisih.abs() > TOLERANSI_PP)]:
        r = d.loc[i]
        angka = (f"IHK {fmt(prev_ihk[i])} → {fmt(r.ihk)} (setara {fmt(mtm_ihk[i])}%), "
                 f"sedangkan MtM BPS {fmt(r.mtm)}%; selisih {fmt(abs(selisih[i]))} poin persen.")
        if r.bulan in BASE_YEAR_BREAKS:
            jenis, ket = JENIS_DISKONTINUITAS, (
                f"Penyesuaian tahun dasar IHK: {angka} IHK sebelum dan sesudah tidak sebanding; "
                "MtM BPS tetap dipakai.")
        else:
            jenis, ket = JENIS_SELISIH, f"MtM BPS tidak sesuai perubahan IHK: {angka}"
        flags.append(QualityFlag(r.komoditas, r.bulan, jenis, ket))
    if "status_data" in d.columns:
        status_s = d["status_data"].astype("string").fillna("")
        est_mask = status_s.str.contains("estimasi", case=False, na=False)
        for i in d.index[est_mask]:
            r = d.loc[i]
            st = str(r.status_data).strip()
            raw_cat = r.keterangan if "keterangan" in d.columns else None
            cat = str(raw_cat).strip() if pd.notna(raw_cat) and str(raw_cat).strip() else ""
            ket = (
                f"Data estimasi ({st}): {cat}"
                if cat
                else f"Data estimasi ({st}); belum ada angka resmi BPS."
            )
            flags.append(QualityFlag(r.komoditas, r.bulan, JENIS_ESTIMASI, ket))
    return flags
