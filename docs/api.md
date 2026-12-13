# Referensi API — SIPANTAU-Palu

Dokumentasi interaktif OpenAPI tersedia otomatis di `/docs` (Swagger UI) dan `/openapi.json` saat backend dijalankan. Seluruh endpoint bersifat terbuka tanpa autentikasi token/login.

## Rute Frontend Utama

- `/` — Ringkasan Dashboard: ringkasan klaster, status keandalan, peringatan kualitas data, serta ekspor PDF/PNG.
- `/peta` — Peta Pemantauan: peta Sulawesi Tengah dengan sorotan Kota Palu, grafik MtM & proyeksi, serta tabel 8 komoditas (`GET /api/public/overview`).
- `/klaster` — Klasterisasi K-Means (`GET /api/clusters`).
- `/proyeksi` — Peramalan ARIMA 6 bulan (`GET /api/forecasts`).
- `/evaluasi` — Evaluasi & Metodologi (`GET /api/evaluations`).
- `/data` — Data & Kualitas Data (`POST /api/data/upload`, `GET /api/data-quality`, `PATCH /api/data-quality/{flag_id}`).
- `/catatan` — Catatan Lapangan (`GET/POST/PUT/DELETE /api/notes*`).
- `/keterbatasan` — Catatan Keterbatasan.
- `/riwayat` — Riwayat Analisis & ekspor per *run* (`GET/POST /api/runs`, `GET /api/export/*`).

## Sistem & Ringkasan Peta

| Metode & Path | Keterangan |
|---|---|
| `GET /api/health` | Pemeriksaan kesehatan layanan (`{"status": "ok"}`). |
| `GET /api/commodities` | Daftar 8 komoditas terpantau. |
| `GET /api/public/overview` | Ringkasan untuk halaman Peta Pemantauan (`/peta`): daftar 8 komoditas, observasi IHK & MtM Kota Palu, klaster & proyeksi 6 bulan dari run `selesai` terbaru, serta `jumlah_flag`. |

## Data & Kualitas Data

| Metode & Path | Keterangan |
|---|---|
| `POST /api/data/upload` | Unggah `.csv`/`.xlsx`/`.xls` (maks 5 MB; query opsional `replace=true`). Validasi *all-or-nothing*; hitung ulang flag otomatis. |
| `GET /api/observations` | Daftar observasi. Query opsional: `commodity_id`. |
| `GET /api/data-quality` | Ringkasan periode, peringatan kelengkapan, dan daftar flag kualitas data. |
| `PATCH /api/data-quality/{flag_id}` | Ubah `status_konfirmasi_bps` (`belum`, `dikonfirmasi`, `dibantah`). |

## Analisis, Catatan & Ekspor

| Metode & Path | Keterangan |
|---|---|
| `GET /api/runs` | Daftar riwayat `analysis_runs` (terbaru di atas). |
| `GET /api/runs/{run_id}` | Detail satu run (dipakai untuk polling status `antre`/`berjalan`/`selesai`/`gagal`). |
| `POST /api/runs` | Mengembalikan `202 Accepted`; menjalankan pipeline K-Means + ARIMA + evaluasi di latar belakang. |
| `GET /api/clusters` | Hasil klasterisasi, metrik K=2..5, PCA, dan peringatan klaster tunggal. Query: `run_id` (default run `selesai` terbaru). |
| `GET /api/forecasts` | Proyeksi 6 bulan + CI 95%, baseline rata-rata & nol, MAE, lencana `keandalan`, diagnostik, dan teks standar. Query: `run_id`, `commodity_id`. |
| `GET /api/evaluations` | Tabel MAE/MAPE 5 model (utama & ketahanan), rata-rata MAE, model terbaik, dan jumlah aktual=0 dikeluarkan. Query: `run_id`. |
| `GET /api/notes` | Daftar catatan lapangan. Query opsional: `commodity_id`. |
| `POST /api/notes` | Tambah catatan lapangan (`commodity_id`, `tanggal`, `catatan`, opsional `penulis`). |
| `PUT /api/notes/{note_id}` | Perbarui isi catatan lapangan. |
| `DELETE /api/notes/{note_id}` | Hapus catatan lapangan (`204 No Content`). |
| `GET /api/export/csv` | Unduh CSV (UTF-8 BOM). Query wajib: `jenis=klaster\|ramalan\|evaluasi`; opsional: `run_id`. |
| `GET /api/export/pdf` | Unduh PDF ringkasan bulanan (memuat teks standar & lencana keandalan). Query opsional: `run_id`. |

## Format Galat Standar

Semua pesan galat menggunakan Bahasa Indonesia:
- `404`: sumber daya atau run selesai tidak ditemukan.
- `409`: konflik data (integritas DB / run belum selesai).
- `422`: kesalahan validasi (`{"detail": "...", "kesalahan": [...]}`).
- `500`: kesalahan internal (`{"detail": "Terjadi kesalahan internal pada server."}`, tanpa stack trace).
