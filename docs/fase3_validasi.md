# Validasi Pipeline Analitik — Data Baru 46 Bulan (v1.1) & Riwayat Skripsi (v1.0)

Data aktif: `data/raw/bps_palu_inflasi_2023_2026.csv` (**368 observasi**, **46 bulan × 8 komoditas**, Januari 2023 – Oktober 2026).
Versi pustaka (dikunci `==` di `pyproject.toml`, dicatat di `analysis_runs.parameter`): statsmodels 0.15.0,
scikit-learn 1.9.1, pandas 3.1.1, numpy 2.5.5, scipy 1.18.1, Python 3.14.
Reproduksi otomatis: `pytest tests/test_analytics.py`; eksplorasi manual: `python scripts/bandingkan_acuan.py --eval`.

## Pembaruan Data & Metode (Pipeline v1.1)

1. **Data 46 bulan (Jan 2023 – Okt 2026)**:
   - Tambahan 3 bulan baru (**Agustus – Oktober 2026**, 24 observasi) yang lolos uji konsistensi internal IHK vs MtM.
   - Koreksi sementara baris **Tomat Maret 2025** (`IHK 57,91; MtM -9,81%`, menggantikan anomali berkas lama `IHK 89,54; MtM 0,00%`) yang ditandai otomatis sebagai flag kualitas data `data_estimasi` (bersama 8 flag `diskontinuitas_tahun_dasar` Januari 2024; total **9 flag**).
2. **Perbaikan Seleksi Orde ARIMA untuk Sampel Pendek**:
   - **Penyaringan batas keterbalikan MA**: kandidat dengan `|akar MA| < 1,05` disaring bila tersedia kandidat lain yang keterbalikannya sehat, sehingga menghilangkan *pile-up* akar unit MA yang sebelumnya muncul pada 4 komoditas.
   - **Seleksi utama berbasis BIC & pembanding berbasis AICc**: menggantikan AIC murni yang *overfit* pada sampel pendek (`n = 34..46`). Model utama menggunakan `ARIMA-BIC` bersih (+ uji *white noise* Ljung-Box lag 10 pada model final), sedangkan `ARIMA-AIC` menggunakan koreksi sampel kecil Hurvich-Tsai (`AICc`).
3. **Jendela Evaluasi Dinamis**:
   - Evaluasi *expanding window* (`INITIAL_TRAIN = 34`, mulai Nov 2025) kini otomatis mengikuti seluruh bulan yang tersedia (`46 - 34 = 12` iterasi, Nov 2025 – Okt 2026), sembari tetap menyediakan ringkasan jendela awal 5 iterasi (Nov 2025 – Mar 2026).

## Ringkasan Hasil Pipeline v1.1 (46 Bulan, Jan 2023 – Okt 2026)

| Metrik | Sebelum Perbaikan (AIC lama, 46 bln) | Sesudah Perbaikan (v1.1, 46 bln) | Catatan |
|---|---|---|---|
| Observasi & Flag | 368 obs | 368 obs, 9 flag (8 tahun dasar + 1 estimasi) | ✅ |
| Silhouette K=2 / 3 / 4 / 5 | 0,7068 / 0,6356 / 0,4797 / 0,5315 | **0,7068** / 0,6356 / 0,4797 / 0,5315 | K=2 terpilih (ukuran 3 & 5) |
| SSE & DBI (K=2) | 6,0052; 0,3893 | **6,0052**; **0,3893** | membaik dari 43 bln (7,2481; 0,4468) |
| Rata-rata std Volatil / Stabil | 25,87 / 6,11 | **25,87** / **6,11** | Pengamatan Khusus: Bawang Merah (sil 0,584) |
| Model dengan akar MA di batas (`<1,05`) | 4 dari 8 komoditas | **0 dari 8 komoditas** | seluruh model terpilih lolos Ljung-Box |
| Rata-rata MAE 5 iter (Nov 25 – Mar 26) | 10,84 (ARIMA-AIC lama) | **9,74** (ARIMA-BIC) / **9,71** (ARIMA-AICc) | Rata-rata latih 9,67; Nol 9,69 |
| Rata-rata MAE 12 iter (Nov 25 – Okt 26) | 11,84 (ARIMA-AIC lama) | **11,10** (ARIMA-BIC) / **11,39** (ARIMA-AICc) | mengungguli Nol (11,19) & Naive (15,69); Rata-rata latih 11,08 |
| MAE Beras 12 iter | 1,36 (ARIMA-AIC lama) | **0,91** (ARIMA-BIC) | mengungguli Nol (1,07) & Rata-rata latih (1,16) |
| MAPE rata-rata 12 iter | 187,5% (ARIMA-AIC lama) | **119,9%** (ARIMA-BIC) | turun 67,6 poin persentase |
| Horizon proyeksi 6 bulan | Nov 2026 – Apr 2027 | **Nov 2026 – Apr 2027** | IK 95% bulan ke-1 masih mencakup nol pada 8 komoditas |

### Orde Model Final Terpilih (v1.1, 46 Bulan)

- **Beras**: `ARIMA(0,0,1)` (`LB p = 0,815`, `JB p = 0,0002`)
- **Bawang Merah**: `ARIMA(2,0,0)` (`LB p = 0,284`, `JB p = 0,5870`)
- **Daging Ayam Ras**: `ARIMA(0,0,1)` (`LB p = 0,078`, `JB p = 0,1223`)
- **Bawang Putih, Cabai Merah, Cabai Rawit, Telur Ayam Ras, Tomat**: `ARIMA(0,0,0)` dengan konstanta (deret sudah *white noise* pada `LB p > 0,11`, sehingga model menyusut secara parsimonius tanpa *overfitting* komponen ARMA semu).

## Riwayat Acuan Awal Skripsi (v1.0 — 43 Bulan, Jan 2023 – Jul 2026)

Sebagai arsip ketertelusuran, sebelum penambahan data Agu–Okt 2026 dan perbaikan seleksi sampel pendek v1.1, pipeline v1.0 mereproduksi angka skripsi 43 bulan: Silhouette `K=2` `0,6605` (`SSE 7,2481; DBI 0,4468`), MAE 5 iterasi `ARIMA-AIC 10,79` / `ARIMA-BIC 10,01` / `Rata-rata latih 9,65` / `Nol 9,69` / `Naive 14,44`, serta MAPE `174,2%`.
