# ⚠️ DATA DUMMY — BUKAN DATA BPS

File di folder ini **rekaan** untuk pengembangan dan test. Jangan dipakai untuk analisis,
laporan, atau memverifikasi angka skripsi.

- `buat_dummy.py` — pembuat data (seed tetap, dapat diulang).
- `DUMMY_inflasi_palu.csv` — 8 komoditas × 43 bulan (Jan 2023 – Jul 2026), format panjang:
  `bulan, komoditas, ihk, mtm, ytd, yoy, andil`.

Anomali yang sengaja disuntikkan (untuk menguji deteksi kualitas data):
1. Perubahan tahun dasar IHK Des 2023 → Jan 2024 di semua komoditas (Cabai Rawit 245,47 → 87,62; MtM −52,33).
2. Tomat Maret 2025: MtM 0,00 padahal IHK 64,21 → 89,54.
3. Tomat April 2025: MtM 9,93 padahal IHK turun 28,90%.

Data BPS asli diletakkan di `data/raw/` (tidak di-commit).
