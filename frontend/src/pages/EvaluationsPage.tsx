import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "../api/client";
import type { EvaluationsResponse } from "../types";

function fmt(v: number | null | undefined): string {
  return v === null || v === undefined ? "—" : v.toFixed(2).replace(".", ",");
}

export function EvaluationsPage() {
  const [params] = useSearchParams();
  const runId = params.get("run_id");
  const [data, setData] = useState<EvaluationsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const qs = runId ? `?run_id=${runId}` : "";
    api<EvaluationsResponse>(`/evaluations${qs}`)
      .then((res) => {
        if (!active) return;
        setData(res);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Gagal memuat evaluasi.");
      });
    return () => {
      active = false;
    };
  }, [runId]);

  if (error) {
    return (
      <section className="space-y-3">
        <h1 className="text-2xl font-semibold">Evaluasi Model</h1>
        <p role="alert" className="rounded bg-amber-50 p-3 text-sm text-amber-900">
          {error}
        </p>
      </section>
    );
  }
  if (!data) return <p className="text-sm text-slate-500">Memuat evaluasi model…</p>;

  const chartData = data.rata_rata.map((r) => ({
    model: r.model,
    utama: r.mae !== null ? Number(r.mae.toFixed(2)) : 0,
    ketahanan: r.mae_ketahanan !== null ? Number(r.mae_ketahanan.toFixed(2)) : 0,
  }));

  const aicAvg = data.rata_rata.find((r) => r.model === "ARIMA-AIC")?.mae;
  const meanAvg = data.rata_rata.find((r) => r.model === "Rata-rata latih")?.mae;
  const nolAvg = data.rata_rata.find((r) => r.model === "Nol")?.mae;
  const worseThanBaseline =
    aicAvg !== null &&
    aicAvg !== undefined &&
    ((meanAvg !== null && meanAvg !== undefined && aicAvg >= meanAvg) ||
      (nolAvg !== null && nolAvg !== undefined && aicAvg >= nolAvg));

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Evaluasi Model (Expanding Window)</h1>
        <p className="text-sm text-slate-600">
          Run #{data.run_id} · Uji satu langkah ke depan: {data.iterasi_utama} iterasi utama dan{" "}
          {data.iterasi_ketahanan} iterasi ketahanan. Orde dipilih ulang di tiap iterasi hanya dari
          data latih.
        </p>
      </div>

      {worseThanBaseline && (
        <div className="rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <strong>Catatan jujur:</strong> rata-rata MAE ARIMA-AIC ({fmt(aicAvg)} poin persen) tidak
          mengalahkan model pembanding sederhana (model MAE terendah:{" "}
          <strong>{data.model_mae_terendah}</strong>).
        </div>
      )}

      <div className="rounded-lg bg-white p-4 shadow-sm">
        <h2 className="mb-2 font-semibold">Perbandingan Rata-rata MAE Antar Model (Poin Persen)</h2>
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 10, right: 20, bottom: 0, left: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="model" tick={{ fontSize: 12 }} />
              <YAxis tick={{ fontSize: 12 }} />
              <Tooltip formatter={(v) => `${fmt(Number(v))} pp`} />
              <Legend />
              <Bar
                dataKey="utama"
                name={`MAE Utama (${data.iterasi_utama} iterasi)`}
                fill="#0f766e"
                isAnimationActive={false}
              />
              <Bar
                dataKey="ketahanan"
                name={`MAE Ketahanan (${data.iterasi_ketahanan} iterasi)`}
                fill="#64748b"
                isAnimationActive={false}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <p className="mt-2 text-xs text-slate-500">
          Observasi dengan nilai aktual = 0 yang dikeluarkan dari perhitungan MAPE:{" "}
          {data.aktual_nol_dikeluarkan} (MAE tidak terpengaruh).
        </p>
      </div>

      <div className="rounded-lg bg-white p-4 shadow-sm">
        <h2 className="mb-1 font-semibold">Tabel MAE & MAPE per Komoditas dan Model</h2>
        <p className="mb-3 text-xs text-slate-600">
          Metrik utama adalah MAE (poin persen). Kolom kategori MAPE mengacu pada skala baku uji
          satu langkah ke depan (&lt;10, 10–20, 20–50, &gt;50) dan bukan penilaian keandalan
          proyeksi multi-bulan.
        </p>
        <div className="max-h-96 overflow-auto">
          <table className="w-full text-left text-sm">
            <thead className="sticky top-0 border-b bg-slate-100 text-xs uppercase text-slate-600">
              <tr>
                <th className="px-3 py-2">Komoditas</th>
                <th className="px-3 py-2">Model</th>
                <th className="px-3 py-2 text-right">MAE ({data.iterasi_utama})</th>
                <th className="px-3 py-2 text-right">MAPE (%)</th>
                <th className="px-3 py-2">Kategori MAPE</th>
                <th className="px-3 py-2 text-right">MAE ({data.iterasi_ketahanan})</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {data.baris.map((r) => (
                <tr key={`${r.commodity_id}-${r.model}`}>
                  <td className="px-3 py-1.5 font-medium">{r.komoditas}</td>
                  <td className="px-3 py-1.5">{r.model}</td>
                  <td className="px-3 py-1.5 text-right">{fmt(r.mae)}</td>
                  <td className="px-3 py-1.5 text-right">{fmt(r.mape)}</td>
                  <td className="px-3 py-1.5 text-xs">{r.kategori_mape ?? "—"}</td>
                  <td className="px-3 py-1.5 text-right">{fmt(r.mae_ketahanan)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
