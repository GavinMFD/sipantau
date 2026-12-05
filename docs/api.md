# Referensi API — SIPANTAU-Palu

Dokumentasi interaktif OpenAPI tersedia otomatis di `/docs` (Swagger UI) dan `/openapi.json` saat backend dijalankan.
Semua endpoint (kecuali `/api/health`, `/api/auth/login`, dan `/api/public/overview`) memerlukan header `Authorization: Bearer <token>`.

## Publik (tanpa login)

| Metode & Path | Peran | Keterangan |
|---|---|---|
| `GET /api/public/overview` | Publik | Ringkasan baca-saja untuk Beranda Publik (`/`): daftar 8 komoditas, observasi IHK & MtM Kota Palu, klaster & proyeksi 6 bulan (beserta lencana `keandalan` dan teks standar) dari run `selesai` terbaru, serta `jumlah_flag`. |

## Rute Frontend Utama

- `/` — Beranda Publik (tanpa login): peta Sulawesi Tengah dengan sorotan Kota Palu, grafik MtM & proyeksi, serta tabel 8 komoditas (memakai `GET /api/public/overview`).
- `/keterbatasan-publik` — Catatan Keterbatasan publik (tanpa login).
- `/masuk` — Halaman masuk (JWT).
- `/panel` — Beranda TPID internal (wajib login): ringkasan klaster, status keandalan, peringatan kualitas data, dan ekspor PDF.
- `/pengguna` — Kelola Pengguna (khusus `admin`, terhubung ke `GET/POST /api/users`).

## Autentikasi & pengguna

| Metode & Path | Peran | Keterangan |
|---|---|---|
| `GET /api/health` | Publik | Pemeriksaan kesehatan layanan (`{"status": "ok"}`). |
| `POST /api/auth/login` | Publik | Form OAuth2 (`username`, `password`) → token JWT (`access_token`, `token_type`). |
| `GET /api/auth/me` | Semua | Profil pengguna saat ini (`id`, `username`, `full_name`, `role`, `is_active`, `created_at`). |
| `GET /api/users` | `admin` | Daftar seluruh pengguna untuk halaman `/pengguna`. |
| `POST /api/users` | `admin` | Tambah pengguna baru (`username`, `password` min. 8 karakter, `role`: `admin` \| `analis` \| `viewer`, `full_name`). |
| `PATCH /api/users/{user_id}` | `admin` | Ubah `role`, `is_active`, atau reset `password` pengguna (akun diri sendiri tidak dapat dinonaktifkan/diturunkan). |
| `GET /api/commodities` | Semua | Daftar 8 komoditas terpantau. |

## Data & kualitas data

| Metode & Path | Peran | Keterangan |
|---|---|---|
| `POST /api/data/upload` | `admin`, `analis` | Unggah `.csv`/`.xlsx`/`.xls` (maks 5 MB). Validasi all-or-nothing; hitung ulang flag otomatis. |
| `GET /api/observations` | Semua | Daftar observasi. Query opsional: `commodity_id`. |
| `GET /api/data-quality` | Semua | Ringkasan periode, peringatan kelengkapan, dan daftar flag kualitas data. |
| `PATCH /api/data-quality/{flag_id}` | `admin`, `analis` | Ubah `status_konfirmasi_bps` (`belum`, `dikonfirmasi`, `dibantah`). |

## Analisis, catatan & ekspor

| Metode & Path | Peran | Keterangan |
|---|---|---|
| `GET /api/runs` | Semua | Daftar riwayat `analysis_runs` (terbaru di atas). |
| `GET /api/runs/{run_id}` | Semua | Detail satu run (dipakai untuk polling status `antre`/`berjalan`/`selesai`/`gagal`). |
| `POST /api/runs` | `admin`, `analis` | Mengembalikan `202 Accepted`; menjalankan pipeline K-Means + ARIMA + evaluasi di latar belakang. |
| `GET /api/clusters` | Semua | Hasil klasterisasi, metrik K=2..5, PCA, dan peringatan klaster tunggal. Query: `run_id` (default run `selesai` terbaru). |
| `GET /api/forecasts` | Semua | Proyeksi 6 bulan + CI 95%, baseline rata-rata & nol, MAE, lencana `keandalan`, diagnostik, dan teks standar. Query: `run_id`, `commodity_id`. |
| `GET /api/evaluations` | Semua | Tabel MAE/MAPE 5 model (utama & ketahanan), rata-rata MAE, model terbaik, dan jumlah aktual=0 dikeluarkan. Query: `run_id`. |
| `GET /api/notes` | Semua | Daftar catatan lapangan. Query opsional: `commodity_id`. |
| `POST /api/notes` | `admin`, `analis` | Tambah catatan lapangan (`commodity_id`, `tanggal`, `catatan`). |
| `PUT /api/notes/{note_id}` | `admin`, `analis` | Perbarui isi catatan (hanya penulis atau `admin`). |
| `DELETE /api/notes/{note_id}` | `admin`, `analis` | Hapus catatan (`204 No Content`, hanya penulis atau `admin`). |
| `GET /api/export/csv` | Semua | Unduh CSV (UTF-8 BOM). Query wajib: `jenis=klaster\|ramalan\|evaluasi`; opsional: `run_id`. |
| `GET /api/export/pdf` | Semua | Unduh PDF ringkasan bulanan (memuat teks standar & lencana keandalan). Query opsional: `run_id`. |

## Format galat standar

Semua pesan galat menggunakan Bahasa Indonesia:
- `401`: sesi tidak sah / kedaluwarsa.
- `403`: peran tidak memiliki hak akses.
- `404`: sumber daya atau run selesai tidak ditemukan.
- `409`: konflik data (duplikasi username / integritas DB / run belum selesai).
- `422`: kesalahan validasi (`{"detail": "...", "kesalahan": [...]}`).
- `500`: kesalahan internal (`{"detail": "Terjadi kesalahan internal pada server."}`, tanpa stack trace).
