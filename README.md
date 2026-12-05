# SIPANTAU-Palu

**Sistem Informasi Pemantauan Kerentanan dan Proyeksi Harga Pangan Kota Palu** untuk Tim Pengendalian Inflasi Daerah (TPID) Kota Palu. Tindak lanjut skripsi *"Analisis Data Mining Menggunakan K-Means Clustering dan ARIMA untuk Pengelompokan dan Peramalan Laju Inflasi Bahan Pangan di Kota Palu"*.

> Proyeksi hanya indikasi arah, bukan angka pasti untuk menetapkan target atau pemicu intervensi.

## Status

| Fase | Isi | Status |
|---|---|---|
| 1 | Fondasi: repo, DB, migrasi, auth berperan, seed 8 komoditas | ✅ |
| 2 | Unggah data & kualitas data | ✅ |
| 3 | Pipeline analitik (K-Means, ARIMA, evaluasi) + verifikasi angka skripsi | ✅ |
| 4 | API hasil analisis & lencana keandalan terpusat | ✅ |
| 5 | Frontend lengkap (halaman publik + panel TPID + kelola pengguna + login) | ✅ |
| 6 | Jalankan ulang analisis (background task + polling), ekspor CSV/PDF | ✅ |
| 7 | Hardening: test integrasi, handler error terpusat, dokumentasi, notebook validasi | ✅ |

## Halaman Aplikasi

- **Beranda Publik (`/`, tanpa login):** tampilan masyarakat ala SP2KP berisi peta batas 13 kabupaten/kota Sulawesi Tengah (menyorot Kota Palu sesuai cakupan data BPS), grafik perkembangan MtM + proyeksi 6 bulan (IK 95%, baseline, lencana *Keandalan rendah*, teks standar), dan tabel perbandingan 8 komoditas.
- **Panel TPID (`/panel`, wajib login):** ringkasan klaster, status keandalan, peringatan kualitas data, ekspor PDF, serta navigasi ke **Klasterisasi** (`/klaster`), **Proyeksi** (`/proyeksi`), **Evaluasi Model** (`/evaluasi`), **Data & Kualitas Data** (`/data`), **Catatan Lapangan** (`/catatan`), **Catatan Keterbatasan** (`/keterbatasan`), dan **Riwayat Analisis** (`/riwayat`).
- **Kelola Pengguna (`/pengguna`, khusus `admin`):** melihat daftar akun dan menambah akun baru (`admin`, `analis`, `viewer`).

## Struktur

```
backend/    FastAPI + SQLAlchemy 2 + Alembic (app/{api,core,models,schemas,services,analytics})
frontend/   React + Vite + TypeScript + Tailwind + Recharts
data/       data/raw (data BPS asli, tidak di-commit), data/dummy (berlabel DUMMY)
notebooks/  validasi_skripsi.ipynb (reproduksi hasil skripsi dari sipantau.db)
docs/       ERD, use case, API, deployment, validasi Fase 3
```

## Dokumentasi

- [ERD & Skema Basis Data](docs/erd.md)
- [Use Case & Matriks Hak Akses](docs/use_case.md)
- [Referensi API](docs/api.md)
- [Validasi Angka Skripsi (Fase 3)](docs/fase3_validasi.md)
- [Panduan Deployment](docs/deployment.md)

## Menjalankan secara lokal

Prasyarat: Python 3.11+ (terverifikasi pada Python 3.14), Node.js 22+.

### Backend

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\activate          # Linux/macOS: source .venv/bin/activate
pip install -e ".[dev]"
copy .env.example .env            # isi JWT_SECRET (>=32 karakter) dan FIRST_ADMIN_PASSWORD
alembic upgrade head              # buat/ubah skema DB
python -m app.services.seed       # 8 komoditas + admin pertama (idempoten)
uvicorn app.main:app --reload     # http://localhost:8000/docs
```

PostgreSQL: `pip install -e ".[postgres]"` lalu set `DATABASE_URL=postgresql+psycopg://user:pass@host:5432/sipantau`.

### Frontend

```powershell
cd frontend
npm install
npm run dev                       # http://localhost:5173 (/api diproksikan ke :8000)
```

Setelah kedua server berjalan:
- Buka `http://localhost:5173/` untuk **Beranda Publik** (peta Sulawesi Tengah & pemantauan 8 komoditas, tanpa login).
- Klik **Masuk** (`/masuk`) untuk membuka **Panel TPID** (`/panel`) dan menu **Pengguna** (`/pengguna`, khusus `admin`).

### Docker (opsional)

```powershell
docker compose up
```

## Test, lint & notebook validasi

```powershell
cd backend;  .\.venv\Scripts\python -m pytest; .\.venv\Scripts\ruff check .
cd frontend; npm test; npm run lint; npx tsc -b; npm run build
```

Catatan:
- Test verifikasi angka skripsi (`backend/tests/test_analytics.py`) otomatis berjalan bila `data/raw/bps_palu_inflasi_2023_2026.csv` tersedia, dan dilewati (`skip`) bila berkas belum ada.
- Notebook validasi (`notebooks/validasi_skripsi.ipynb`) membaca data langsung dari `backend/sipantau.db`.
