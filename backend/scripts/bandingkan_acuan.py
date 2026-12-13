"""Eksplorasi: bandingkan hasil pipeline dengan angka acuan skripsi. Jalankan dari backend/."""

import sys
import time

from app.analytics.arima import select_order
from app.analytics.clustering import run_clustering
from app.analytics.data_quality import read_table, validate
from app.analytics.evaluation import evaluate_all, mean_mae, summarize
from app.services.seed import COMMODITIES

P = "../data/raw/bps_palu_inflasi_2023_2026.csv"
df = validate(read_table(open(P, "rb").read(), P), [n for _, n in COMMODITIES]).data
mtm = df.pivot(index="bulan", columns="komoditas", values="mtm")

for ddof in (1, 0):
    r = run_clustering(mtm, ddof)
    print(f"--- ddof={ddof}")
    for k, h in r.hasil_k.items():
        print(k, round(h.silhouette, 4), round(h.sse, 4), round(h.dbi, 4), h.ukuran)
    print(r.klaster[["label", "silhouette"]].round(3).to_string())
    print(r.rata_std_klaster)

print("--- ORDE TERPILIH (seluruh data)")
for c in mtm.columns:
    s = select_order(mtm[c].to_numpy())
    print(c, "terpilih=", s.terpilih.order, "AICc=", s.aic.order, "BIC=", s.bic.order, "d=", s.d,
          "LBp=", round(s.ljung_p, 3), s.ljung_lolos, "JBp=", round(s.jarque_bera_p, 4),
          "MAedge=", s.ma_batas_keterbalikan, "ditolak=", s.kandidat_ma_ditolak)

if "--eval" in sys.argv:
    t = time.time()
    ev = evaluate_all(mtm)
    n_max = int(ev["iterasi"].max())
    print("eval detik", round(time.time() - t))
    print("MAE rata-rata 5:", mean_mae(ev, 5).round(2).to_dict())
    print(f"MAE rata-rata {n_max}:", mean_mae(ev, n_max).round(2).to_dict())
    s = summarize(ev, n_max)
    print("MAPE ARIMA-BIC:", round(s[s.model == "ARIMA-BIC"].mape.mean(), 1))
    print(s[s.model == "ARIMA-BIC"].round(2).to_string())
    ev.to_pickle("_ev.pkl")
