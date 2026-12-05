"""Pembuat data DUMMY untuk pengembangan & test. BUKAN data BPS.

Nilai MtM diacak (seed tetap). IHK dirantai dari MtM sehingga konsisten, kecuali tiga
anomali yang sengaja disuntikkan meniru temuan kualitas data skripsi:
  a. Perubahan tahun dasar Des 2023 -> Jan 2024 (semua komoditas; Cabai Rawit 245,47 -> 87,62,
     MtM -52,33).
  b. Tomat Maret 2025: MtM 0,00 padahal IHK 64,21 -> 89,54.
     Tomat April 2025: MtM 9,93 padahal IHK 89,54 -> 63,66 (-28,90%).

Jalankan dari root repo: ``python data/dummy/buat_dummy.py``
"""

from pathlib import Path

import numpy as np
import pandas as pd

OUT = Path(__file__).with_name("DUMMY_inflasi_palu.csv")
MONTHS = pd.date_range("2023-01-01", "2026-07-01", freq="MS")  # 43 bulan
JAN24 = MONTHS.get_loc(pd.Timestamp("2024-01-01"))
FEB25, MAR25, APR25 = (MONTHS.get_loc(pd.Timestamp(f"2025-0{m}-01")) for m in (2, 3, 4))

# Simpangan baku MtM rekaan (bukan hasil skripsi).
STD = {"Beras": 1.0, "Telur Ayam Ras": 3.0, "Bawang Putih": 3.0, "Daging Ayam Ras": 5.0,
       "Bawang Merah": 9.0, "Cabai Merah": 20.0, "Cabai Rawit": 25.0, "Tomat": 25.0}


def build(rng: np.random.Generator) -> pd.DataFrame:
    rows = []
    for nama, sd in STD.items():
        mtm = np.clip(rng.normal(0.3, sd, len(MONTHS)), -60, 150).round(2)
        ihk = np.empty(len(MONTHS))
        # Segmen 2023 (tahun dasar lama): rantai mundur dari IHK Des 2023.
        ihk[JAN24 - 1] = 245.47 if nama == "Cabai Rawit" else rng.uniform(110, 140)
        for t in range(JAN24 - 1, 0, -1):
            ihk[t - 1] = ihk[t] / (1 + mtm[t] / 100)
        # Segmen 2024+ (tahun dasar baru): rantai maju dari jangkar Jan 2024.
        if nama == "Cabai Rawit":
            mtm[JAN24], ihk[JAN24] = -52.33, 87.62
        elif nama == "Tomat":
            ihk[JAN24] = 64.21 / np.prod(1 + mtm[JAN24 + 1 : FEB25 + 1] / 100)
        else:
            ihk[JAN24] = rng.uniform(90, 110)
        for t in range(JAN24 + 1, len(MONTHS)):
            ihk[t] = ihk[t - 1] * (1 + mtm[t] / 100)
            if nama == "Tomat" and t == MAR25:
                mtm[t], ihk[t] = 0.00, 89.54
            elif nama == "Tomat" and t == APR25:
                mtm[t], ihk[t] = 9.93, 63.66
        for t, bulan in enumerate(MONTHS):
            ytd = (np.prod(1 + mtm[t - bulan.month + 1 : t + 1] / 100) - 1) * 100
            yoy = (np.prod(1 + mtm[t - 11 : t + 1] / 100) - 1) * 100 if t >= 11 else np.nan
            rows.append({"bulan": bulan.strftime("%Y-%m"), "komoditas": nama,
                         "ihk": round(ihk[t], 2), "mtm": mtm[t], "ytd": round(ytd, 2),
                         "yoy": round(yoy, 2), "andil": round(mtm[t] * 0.01, 4)})
    return pd.DataFrame(rows)


if __name__ == "__main__":
    df = build(np.random.default_rng(2026))
    df.to_csv(OUT, index=False)
    print(f"{len(df)} baris DUMMY ditulis ke {OUT}")
