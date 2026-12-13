import { STANDARD_FORECAST_NOTE } from "../components/ReliabilityBadge";
import { LIMITATIONS } from "../data/limitations";

export function LimitationsPage() {
  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-800">Catatan Keterbatasan</h1>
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
          <article key={item.judul} className="pp-card">
            <h2 className="font-semibold text-slate-900">{item.judul}</h2>
            <p className="mt-1 text-sm text-slate-700">{item.isi}</p>
          </article>
        ))}
      </div>
    </section>
  );
}
