# Validasi Fase 3 terhadap angka acuan skripsi

Data: `data/raw/bps_palu_inflasi_2023_2026.csv` (BPS asli, 344 observasi, 43 bulan × 8 komoditas).
Versi (dikunci `==` di `pyproject.toml`, dicatat di `analysis_runs.parameter`): statsmodels 0.15.0,
scikit-learn 1.9.1, pandas 3.1.1, numpy 2.5.5, scipy 1.18.1, Python 3.14.
Reproduksi: `pytest tests/test_analytics.py`; ringkasan manual: `scripts/bandingkan_acuan.py --eval`.

## Keputusan metode (dikonfirmasi pengguna)

- ARIMA: `statsmodels.tsa.arima.model.ARIMA(order=(p,0,q), trend="c")`, MLE.
- Iterasi evaluasi: ADF + pemilihan (p,q) AIC diulang dari data latih saja; **tanpa** fallback Ljung-Box (skripsi Bab 4.1.4). Fallback hanya untuk model final (`forecast()`).
- MAPE: observasi aktual = 0 dikeluarkan dan jumlahnya dicatat (`ev.attrs["aktual_nol_dikeluarkan"]`; = 0 pada Nov 2025–Jul 2026). MAE tidak terpengaruh.

## Hasil

| Acuan | Skripsi | Hasil | Status |
|---|---|---|---|
| Silhouette K=2/3/4/5 | 0,6605 / 0,5896 / 0,4163 / 0,5425 | identik | ✅ |
| SSE, DBI (K=2) | 7,2481; 0,4468 | identik | ✅ |
| Ukuran klaster K=2 | 3 dan 5 | 3 dan 5 | ✅ |
| Rata-rata std volatil / stabil | 25,38 / 6,18 | 25,38 / 6,18 (ddof=1) | ✅ |
| Silhouette Bawang Merah | 0,535 | 0,535 | ✅ |
| Orde AIC 8 komoditas, d=0 | spesifikasi | identik | ✅ |
| MAE ARIMA-AIC / BIC / rata-rata latih / nol / naive (5 iter) | 10,79 / 10,01 / 9,65 / 9,69 / 14,44 | 10,795 / 10,005 / 9,646 / 9,686 / 14,444 | ✅ |
| MAE Beras / Cabai Rawit / Cabai Merah | 1,81 / 27,65 / 20,70 | identik | ✅ |
| MAPE rata-rata ARIMA-AIC | 174,2% | 174,16% | ✅ |
| Ramalan 6 bulan (Tabel 4.8), toleransi 0,01 | 48 nilai | seluruhnya cocok | ✅ |
| Lebar IK 95% bulan pertama (toleransi 0,1) | 8 nilai | seluruhnya cocok | ✅ |
| IK 95% bulan pertama mencakup nol, 8 komoditas | ya | ya | ✅ |

Uji ketahanan 9 iterasi: MAE AIC 11,30; BIC 10,65; rata-rata latih 10,52; nol 10,43; naive 16,23.

**Riwayat selisih:** sebelum fallback Ljung-Box dikeluarkan dari iterasi evaluasi, MAPE 178,0% (MAE AIC 10,80). Penyebabnya perbedaan aturan seleksi, bukan rumus MAPE. Kini seluruh angka acuan tereproduksi; tidak ada selisih tersisa.

## Catatan interpretasi

- **"Pengamatan Khusus"**: aturan implementasi = anggota klaster Stabil dengan silhouette terendah → Bawang Merah (0,535). Heuristik; Cabai Rawit (0,491) lebih rendah tetapi berada di klaster volatil.
- **MA(1) di batas keterbalikan**: keempat model ber-q=1 (Telur, Bawang Merah, Cabai Merah, Cabai Rawit) terdeteksi (|akar MA| < 1,05). Tomat (2,0,2) ikut ditandai (akar MA(2)); temuan tambahan.
- **Residual tidak normal** (Jarque-Bera p<0,05): Beras, Telur, Tomat terkonfirmasi.
- Ljung-Box lag 10 tanpa koreksi derajat bebas.
