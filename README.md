# SIPANTAU-Palu

**Sistem Informasi Pemantauan Kerentanan dan Proyeksi Harga Pangan Kota Palu** untuk Tim Pengendalian Inflasi Daerah (TPID) Kota Palu. Tindak lanjut skripsi *"Analisis Data Mining Menggunakan K-Means Clustering dan ARIMA untuk Pengelompokan dan Peramalan Laju Inflasi Bahan Pangan di Kota Palu"*.

> Proyeksi hanya indikasi arah, bukan angka pasti untuk menetapkan target atau pemicu intervensi.

## Status

| Fase | Isi | Status |
|---|---|---|
| 1 | Fondasi: repo, DB, migrasi, seed 8 komoditas | ✅ |
| 2 | Unggah data & kualitas data | ✅ |
| 3 | Pipeline analitik (K-Means, ARIMA, evaluasi) + verifikasi angka skripsi | ✅ |
| 4 | API hasil analisis & lencana keandalan terpusat | ✅ |
| 5 | Frontend dashboard terpadu tanpa login | ✅ |
| 6 | Jalankan ulang analisis (background task + polling), ekspor CSV/PDF | ✅ |
| 7 | Hardening: test integrasi, handler error terpusat, dokumentasi, notebook validasi | ✅ |

## Halaman Aplikasi

Seluruh fitur tergabung dalam satu dashboard terpadu tanpa halaman login maupun pembagian peran:

- **Ringkasan (`/`):** ringkasan klaster volatilitas, status keandalan proyeksi, peringatan kualitas data, serta ekspor PDF & PNG.
- **Peta Pemantauan (`/peta`):** peta batas 13 kabupaten/kota Sulawesi Tengah (menyorot Kota Palu sesuai cakupan data BPS), grafik perkembangan MtM + proyeksi 6 bulan (IK 95%, baseline, lencana *Keandalan rendah*, teks standar), dan tabel perbandingan 8 komoditas.
- **Klasterisasi (`/klaster`):** hasil K-Means (`K = 2..5`), Silhouette, PCA 2D, dan komoditas pengamatan khusus.
- **Peramalan (`/proyeksi`):** proyeksi ARIMA 6 bulan ke depan per komoditas beserta diagnostik residual dan lencana keandalan.
- **Evaluasi & Metodologi (`/evaluasi`):** perbandingan MAE/MAPE *expanding window* terhadap model *baseline* dan unduh CSV evaluasi.
- **Data & Kualitas Data (`/data`):** unggah data BPS (CSV/Excel, mode tambah/perbarui maupun ganti seluruh data) dan konfirmasi *flag* kualitas data.
- **Catatan Lapangan (`/catatan`):** tambah, ubah, dan hapus konteks kualitatif pasar pendamping angka statistik.
- **Keterbatasan (`/keterbatasan`):** batasan metodologis dan kualitas data.
- **Riwayat Analisis (`/riwayat`):** jalankan ulang pipeline analisis di latar belakang (*polling* otomatis) serta unduh hasil CSV/PDF per *run*.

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
- [Use Case Aplikasi](docs/use_case.md)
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
copy .env.example .env            # opsional: sesuaikan DATABASE_URL / CORS_ORIGINS
alembic upgrade head              # buat/ubah skema DB
python -m app.services.seed       # seed 8 komoditas (idempoten)
uvicorn app.main:app --reload     # http://localhost:8000/docs
```

PostgreSQL: `pip install -e ".[postgres]"` lalu set `DATABASE_URL=postgresql+psycopg://user:pass@host:5432/sipantau`.

### Frontend

```powershell
cd frontend
npm install
npm run dev                       # http://localhost:5173 (/api diproksikan ke :8000)
```

Setelah kedua server berjalan, buka `http://localhost:5173/` untuk langsung mengakses seluruh menu dashboard.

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
