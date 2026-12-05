import { Link } from "react-router-dom";
import { STANDARD_FORECAST_NOTE } from "../components/ReliabilityBadge";
import { useAuth } from "../components/useAuth";

const LIMITATIONS = [
  {
    judul: "1. Panjang deret waktu terbatas (43 periode)",
    isi: "Data bulanan Januari 2023 – Juli 2026 hanya menyediakan 43 titik per komoditas. Jumlah pengamatan yang pendek membatasi kestabilan estimasi parameter ARIMA dan uji diagnostik.",
  },
  {
    judul: "2. Jumlah objek klasterisasi hanya 8 komoditas",
    isi: "Dengan n = 8, pembagian menjadi K ≥ 3 menghasilkan klaster tunggal (beranggota 1 komoditas) sehingga hanya K = 2 yang memadai secara struktur. Bawang Merah berada paling dekat ke batas klaster Stabil (silhouette 0,535) dan diberi label Pengamatan Khusus.",
  },
  {
    judul: "3. Model ARIMA univariat tanpa faktor eksogen",
    isi: "ARIMA hanya memakai riwayat laju inflasi MtM komoditas itu sendiri, tanpa memasukkan variabel cuaca, gangguan distribusi, musim panen, hari besar keagamaan, maupun intervensi pasar TPID.",
  },
  {
    judul: "4. Isu kualitas data publikasi BPS",
    isi: "Terdapat diskontinuitas IHK pada transisi Desember 2023 → Januari 2024 (perubahan tahun dasar) serta ketidaksesuaian MtM terhadap perubahan IHK pada Tomat Maret 2025 (MtM 0,00% saat IHK naik 64,21 → 89,54) dan April 2025 (MtM 9,93% saat IHK turun). Sistem menggunakan kolom MtM publikasi BPS apa adanya dan menandai anomali tanpa menghapusnya.",
  },
  {
    judul: "5. Parameter MA(1) di batas keterbalikan",
    isi: "Empat model dengan komponen MA(1) (Telur Ayam Ras, Bawang Merah, Cabai Merah, Cabai Rawit) memiliki akar MA di dekat batas keterbalikan (invertibility boundary), serta indikasi serupa pada MA(2) Tomat. Hal ini menandakan ketakstabilan estimasi dan sensitivitas terhadap sampel.",
  },
  {
    judul: "6. Residual tidak berdistribusi normal pada sebagian komoditas",
    isi: "Uji Jarque-Bera (α = 5%) menunjukkan residual menyimpang dari normalitas pada Beras, Telur Ayam Ras, dan Tomat. Akibatnya, interval kepercayaan 95% yang mengasumsikan normalitas perlu dibaca dengan hati-hati.",
  },
];

export function LimitationsPage() {
  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Catatan Keterbatasan</h1>
        <p className="text-sm text-slate-600">
          Batasan metodologis dan kualitas data yang wajib diperhatikan saat membaca hasil
          SIPANTAU-Palu.
        </p>
      </div>

      <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
        {STANDARD_FORECAST_NOTE}
      </div>

      <div className="space-y-3">
        {LIMITATIONS.map((item) => (
          <article key={item.judul} className="rounded-lg bg-white p-4 shadow-sm">
            <h2 className="font-semibold text-slate-900">{item.judul}</h2>
            <p className="mt-1 text-sm text-slate-700">{item.isi}</p>
          </article>
        ))}
      </div>
    </section>
  );
}

export function PublicLimitationsPage() {
  const { user } = useAuth();
  return (
    <div className="min-h-screen bg-slate-50 text-slate-800">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <Link to="/" className="text-lg font-bold text-emerald-800">
            SIPANTAU-Palu
          </Link>
          <div className="flex items-center gap-4 text-sm">
            <Link to="/" className="text-slate-600 hover:text-emerald-800">
              ← Beranda Publik
            </Link>
            {user ? (
              <Link
                to="/panel"
                className="rounded-md bg-emerald-700 px-3 py-1.5 font-medium text-white hover:bg-emerald-600"
              >
                Panel TPID ({user.username})
              </Link>
            ) : (
              <Link
                to="/masuk"
                className="rounded-md border border-emerald-700 px-3 py-1.5 font-medium text-emerald-800 hover:bg-emerald-50"
              >
                Masuk
              </Link>
            )}
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-6">
        <LimitationsPage />
      </main>
    </div>
  );
}
