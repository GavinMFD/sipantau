"""Seed data awal: 8 komoditas, akun peran dari env, dan catatan contoh opsional. Idempoten.

Jalankan: ``python -m app.services.seed`` (tambahkan ``--with-sample-notes`` untuk data demo).
"""

import argparse
from datetime import date

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.db import SessionLocal
from app.core.security import hash_password
from app.models import Commodity, FieldNote, Role, User

COMMODITIES: list[tuple[str, str]] = [
    ("BERAS", "Beras"),
    ("BAWANG_MERAH", "Bawang Merah"),
    ("BAWANG_PUTIH", "Bawang Putih"),
    ("CABAI_MERAH", "Cabai Merah"),
    ("CABAI_RAWIT", "Cabai Rawit"),
    ("DAGING_AYAM_RAS", "Daging Ayam Ras"),
    ("TELUR_AYAM_RAS", "Telur Ayam Ras"),
    ("TOMAT", "Tomat"),
]

SAMPLE_NOTES: list[tuple[str, date, str]] = [
    (
        "CABAI_RAWIT",
        date(2026, 7, 15),
        "Pasokan dari sentra Sigi dan Parigi Moutong terganggu hujan lebat; "
        "fluktuasi harga di Pasar Masomba dipantau harian oleh TPID.",
    ),
    (
        "TOMAT",
        date(2026, 7, 18),
        "Panen serentak di Lembah Palu mendorong penurunan harga bulan berjalan; "
        "perlu pemantauan anomali data Maret–April 2025 pada publikasi BPS.",
    ),
    (
        "BERAS",
        date(2026, 7, 22),
        "Stok beras medium Bulog Sulteng cukup untuk kebutuhan 3 bulan ke depan; "
        "gerakan pangan murah dijadwalkan bila kenaikan MtM melampaui batas wajar.",
    ),
    (
        "BAWANG_MERAH",
        date(2026, 7, 25),
        "Komoditas berada di klaster Stabil tetapi paling dekat ke batas klaster "
        "(Pengamatan Khusus); distribusi pasokan dari Sulawesi Selatan diawasi.",
    ),
]


def seed_commodities(db: Session) -> int:
    """Tambahkan komoditas yang belum ada; kembalikan jumlah yang ditambahkan."""
    existing = set(db.scalars(select(Commodity.kode)))
    new = [Commodity(kode=k, nama=n) for k, n in COMMODITIES if k not in existing]
    db.add_all(new)
    db.commit()
    return len(new)


def ensure_user(
    db: Session, username: str, password: str, role: Role, full_name: str = ""
) -> bool:
    """Buat akun jika username belum ada; kembalikan True jika dibuat."""
    if db.scalar(select(User).where(User.username == username)):
        return False
    db.add(
        User(
            username=username,
            full_name=full_name,
            role=role.value,
            password_hash=hash_password(password),
        )
    )
    db.commit()
    return True


def ensure_admin(db: Session, username: str, password: str) -> bool:
    """Buat admin jika username belum ada; kembalikan True jika dibuat."""
    return ensure_user(db, username, password, Role.ADMIN, "Administrator")


def seed_sample_notes(db: Session, author_username: str) -> int:
    """Tambahkan catatan lapangan contoh bila tabel masih kosong; kembalikan jumlah ditambah."""
    if db.scalar(select(FieldNote.id).limit(1)) is not None:
        return 0
    author = db.scalar(select(User).where(User.username == author_username)) or db.scalar(
        select(User).where(User.role.in_([Role.ANALIS.value, Role.ADMIN.value])).order_by(User.id)
    )
    if author is None:
        return 0
    by_code = {c.kode: c.id for c in db.scalars(select(Commodity))}
    notes = [
        FieldNote(commodity_id=by_code[kode], tanggal=tgl, catatan=teks, user_id=author.id)
        for kode, tgl, teks in SAMPLE_NOTES
        if kode in by_code
    ]
    db.add_all(notes)
    db.commit()
    return len(notes)


def main() -> None:
    parser = argparse.ArgumentParser(description="Seed data awal SIPANTAU-Palu")
    parser.add_argument(
        "--with-sample-notes",
        action="store_true",
        help="Tambahkan catatan lapangan contoh bila field_notes masih kosong.",
    )
    args = parser.parse_args()
    s = get_settings()
    accounts = [
        (Role.ADMIN, s.first_admin_username, s.first_admin_password, "Administrator"),
        (Role.ANALIS, s.first_analis_username, s.first_analis_password, "Analis TPID"),
        (Role.VIEWER, s.first_viewer_username, s.first_viewer_password, "Viewer TPID"),
    ]
    with SessionLocal() as db:
        print(f"Komoditas ditambahkan: {seed_commodities(db)}")
        for role, username, password, full_name in accounts:
            if password:
                created = ensure_user(db, username, password, role, full_name)
                print(f"{role.value} '{username}': {'dibuat' if created else 'sudah ada'}")
            else:
                print(f"FIRST_{role.value.upper()}_PASSWORD kosong; {role.value} tidak dibuat.")
        if args.with_sample_notes:
            print(f"Catatan contoh ditambahkan: {seed_sample_notes(db, s.first_analis_username)}")


if __name__ == "__main__":
    main()
