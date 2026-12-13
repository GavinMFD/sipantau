"""Cetak ramalan 6 bulan implementasi (BUKAN acuan) agar bisa dicocokkan manual dengan Tabel 4.8."""

import pandas as pd

from app.analytics.arima import forecast
from app.analytics.data_quality import read_table, validate
from app.services.seed import COMMODITIES

P = "../data/raw/bps_palu_inflasi_2023_2026.csv"
df = validate(read_table(open(P, "rb").read(), P), [n for _, n in COMMODITIES]).data
mtm = df.pivot(index="bulan", columns="komoditas", values="mtm")
rows = []
for c in mtm.columns:
    f = forecast(mtm[c], 6)
    for h in range(6):
        orde = "x".join(map(str, f.selection.terpilih.order))
        rows.append((c, h + 1, f.bulan[h].strftime("%Y-%m"), orde,
                     round(f.nilai[h], 2), round(f.ci_low[h], 2), round(f.ci_high[h], 2),
                     round(f.ci_high[h] - f.ci_low[h], 2), f.selection.ljung_lolos))
print(pd.DataFrame(rows, columns=["komoditas", "h", "bulan", "orde", "nilai", "ci_low", "ci_high",
                                  "lebar", "LB_lolos"]).to_string(index=False))
