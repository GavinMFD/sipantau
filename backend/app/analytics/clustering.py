"""K-Means klasterisasi volatilitas MtM antar komoditas (replikasi skripsi). Murni, tanpa web/DB.

Fitur per komoditas: simpangan baku, rentang, rata-rata, maksimum, minimum dari deret MtM.
Z-score dihitung ANTAR komoditas (n=8), bukan per deret.
"""

from dataclasses import dataclass

import numpy as np
import pandas as pd
from sklearn.cluster import KMeans
from sklearn.decomposition import PCA
from sklearn.metrics import davies_bouldin_score, silhouette_samples, silhouette_score
from sklearn.preprocessing import StandardScaler

FEATURES = ["std", "rentang", "rata_rata", "maks", "min"]
K_RANGE = range(2, 6)
SPECIAL_WATCH_MARGIN = 0.6  # silhouette di bawah ini = dekat batas klaster (lihat catatan di bawah)


@dataclass
class KResult:
    k: int
    silhouette: float
    sse: float
    dbi: float
    ukuran: list[int]
    labels: np.ndarray
    peringatan: list[str]


@dataclass
class ClusteringResult:
    fitur: pd.DataFrame  # indeks = komoditas, kolom = FEATURES (nilai asli)
    hasil_k: dict[int, KResult]
    k_terbaik: int  # silhouette tertinggi
    klaster: pd.DataFrame  # k_terbaik: klaster, label, silhouette, pc1, pc2, pengamatan_khusus
    rata_std_klaster: dict[str, float]  # label -> rata-rata std
    pca_variance_ratio: list[float]


def compute_features(mtm: pd.DataFrame, ddof: int = 1) -> pd.DataFrame:
    """mtm: baris = bulan, kolom = komoditas. ddof=1 (sampel) adalah asumsi bawaan."""
    f = pd.DataFrame({
        "std": mtm.std(ddof=ddof), "rentang": mtm.max() - mtm.min(), "rata_rata": mtm.mean(),
        "maks": mtm.max(), "min": mtm.min(),
    })
    return f[FEATURES]


def fit_k(z: np.ndarray, k: int) -> KResult:
    km = KMeans(n_clusters=k, init="k-means++", n_init=100, random_state=42).fit(z)
    sizes = np.bincount(km.labels_, minlength=k).tolist()
    warn = [f"K={k}: klaster {i} hanya beranggota 1 komoditas." for i, s in enumerate(sizes)
            if s == 1]
    return KResult(k, float(silhouette_score(z, km.labels_)), float(km.inertia_),
                   float(davies_bouldin_score(z, km.labels_)), sizes, km.labels_, warn)


def run_clustering(mtm: pd.DataFrame, ddof: int = 1) -> ClusteringResult:
    fitur = compute_features(mtm, ddof)
    z = StandardScaler().fit_transform(fitur.to_numpy())  # antar komoditas
    hasil = {k: fit_k(z, k) for k in K_RANGE}
    best = max(hasil.values(), key=lambda r: r.silhouette).k
    r = hasil[best]
    # Klaster dengan rata-rata std tertinggi = "Volatil Tinggi".
    mean_std = fitur.groupby(r.labels)["std"].mean()
    order = mean_std.sort_values(ascending=False).index.tolist()
    names = {c: ("Volatil Tinggi" if i == 0 else "Stabil" if i == len(order) - 1
                 else f"Menengah {i}") for i, c in enumerate(order)}
    pca = PCA(n_components=2).fit(z)
    pc = pca.transform(z)
    sil = silhouette_samples(z, r.labels)
    out = pd.DataFrame({"klaster": r.labels, "label": [names[c] for c in r.labels],
                        "silhouette": sil, "pc1": pc[:, 0], "pc2": pc[:, 1]}, index=fitur.index)
    # "Pengamatan Khusus": anggota klaster Stabil dengan silhouette terendah (paling dekat ke
    # batas klaster). shortcut: aturan heuristik; skripsi hanya menyebut Bawang Merah.
    out["pengamatan_khusus"] = False
    multi = out.groupby("klaster")["klaster"].transform("size") > 1
    stabil = out[(out["label"] == "Stabil") & multi]
    if not stabil.empty:
        out.loc[stabil["silhouette"].idxmin(), "pengamatan_khusus"] = True
    rata = {names[c]: float(v) for c, v in mean_std.items()}
    return ClusteringResult(fitur, hasil, best, out, rata, pca.explained_variance_ratio_.tolist())
