import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "../api/client";
import type { ClustersResponse } from "../types";

function fmt(v: number | null | undefined, digits = 2): string {
  return v === null || v === undefined ? "—" : v.toFixed(digits).replace(".", ",");
}

export function ClustersPage() {
  const [params] = useSearchParams();
  const runId = params.get("run_id");
  const [data, setData] = useState<ClustersResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const qs = runId ? `?run_id=${runId}` : "";
    api<ClustersResponse>(`/clusters${qs}`)
      .then((res) => {
        if (!active) return;
        setData(res);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Gagal memuat klasterisasi.");
      });
    return () => {
      active = false;
    };
  }, [runId]);

  if (error) {
    return (
      <section className="space-y-3">
        <h1 className="text-2xl font-semibold">Klasterisasi</h1>
        <p role="alert" className="rounded bg-amber-50 p-3 text-sm text-amber-900">
          {error}
        </p>
      </section>
    );
  }
  if (!data) return <p className="text-sm text-slate-500">Memuat hasil klasterisasi…</p>;

  const groups = Array.from(new Set(data.anggota.map((a) => a.label)));
  const pc1Pct = ((data.pca_variance[0] ?? 0) * 100).toFixed(1).replace(".", ",");
  const pc2Pct = ((data.pca_variance[1] ?? 0) * 100).toFixed(1).replace(".", ",");

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Klasterisasi Kerentanan Harga (K-Means)</h1>
        <p className="text-sm text-slate-600">
          Run #{data.run_id} · K terpilih: <strong>{data.k_terbaik}</strong> (berdasarkan
          Silhouette tertinggi, standardisasi Z-score antar komoditas).
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {groups.map((label) => {
          const members = data.anggota.filter((a) => a.label === label);
          const isVolatil = label === "Volatil Tinggi";
          return (
            <div
              key={label}
              className={`rounded-lg border-l-4 bg-white p-4 shadow-sm ${
                isVolatil ? "border-red-600" : "border-emerald-600"
              }`}
            >
              <div className="flex items-center justify-between">
                <h2 className="font-semibold">
                  {label} ({members.length} komoditas)
                </h2>
                <span className="text-xs text-slate-600">
                  Rata-rata std: {fmt(data.rata_std[label])}
                </span>
              </div>
              <ul className="mt-2 space-y-1 text-sm">
                {members.map((m) => (
                  <li key={m.commodity_id} className="flex items-center justify-between">
                    <span>
                      {m.komoditas}
                      {m.pengamatan_khusus && (
                        <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-xs font-medium text-amber-900">
                          Pengamatan Khusus
                        </span>
                      )}
                    </span>
                    <span className="text-xs text-slate-500">
                      Silhouette {fmt(m.silhouette, 3)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>

      {data.peringatan.length > 0 && (
        <div className="rounded border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <p className="font-medium">Peringatan klaster tunggal (n = 8 komoditas)</p>
          <ul className="mt-1 list-disc pl-5">
            {data.peringatan.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-lg bg-white p-4 shadow-sm">
          <h2 className="mb-2 font-semibold">Visualisasi PCA 2 Komponen</h2>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart margin={{ top: 10, right: 20, bottom: 10, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis
                  type="number"
                  dataKey="pc1"
                  name="PC1"
                  label={{ value: `PC1 (${pc1Pct}%)`, position: "insideBottom", offset: -4, fontSize: 11 }}
                />
                <YAxis
                  type="number"
                  dataKey="pc2"
                  name="PC2"
                  label={{ value: `PC2 (${pc2Pct}%)`, angle: -90, position: "insideLeft", fontSize: 11 }}
                />
                <Tooltip
                  cursor={{ strokeDasharray: "3 3" }}
                  formatter={(v) => fmt(Number(v))}
                  labelFormatter={(_, payload) =>
                    (payload?.[0]?.payload as { komoditas?: string } | undefined)?.komoditas ?? ""
                  }
                />
                <Legend />
                {groups.map((label) => (
                  <Scatter
                    key={label}
                    name={label}
                    data={data.anggota.filter((a) => a.label === label)}
                    fill={label === "Volatil Tinggi" ? "#dc2626" : "#059669"}
                    isAnimationActive={false}
                  />
                ))}
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-lg bg-white p-4 shadow-sm">
          <h2 className="mb-2 font-semibold">Evaluasi Jumlah Klaster (K = 2..5)</h2>
          <table className="w-full text-left text-sm">
            <thead className="border-b bg-slate-100 text-xs uppercase text-slate-600">
              <tr>
                <th className="px-2 py-2">K</th>
                <th className="px-2 py-2 text-right">Silhouette</th>
                <th className="px-2 py-2 text-right">SSE</th>
                <th className="px-2 py-2 text-right">DBI</th>
                <th className="px-2 py-2">Ukuran klaster</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {data.metrik.map((m) => (
                <tr key={m.k} className={m.k === data.k_terbaik ? "bg-emerald-50 font-medium" : ""}>
                  <td className="px-2 py-2">
                    {m.k} {m.k === data.k_terbaik && "(Terpilih)"}
                  </td>
                  <td className="px-2 py-2 text-right">{fmt(m.silhouette, 4)}</td>
                  <td className="px-2 py-2 text-right">{fmt(m.sse, 4)}</td>
                  <td className="px-2 py-2 text-right">{fmt(m.dbi, 4)}</td>
                  <td className="px-2 py-2">{m.ukuran.join(", ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="rounded-lg bg-white p-4 shadow-sm">
        <h2 className="mb-2 font-semibold">Tabel Fitur MtM per Komoditas</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b bg-slate-100 text-xs uppercase text-slate-600">
              <tr>
                <th className="px-3 py-2">Komoditas</th>
                <th className="px-3 py-2">Klaster</th>
                <th className="px-3 py-2 text-right">Simpangan Baku</th>
                <th className="px-3 py-2 text-right">Rentang</th>
                <th className="px-3 py-2 text-right">Rata-rata</th>
                <th className="px-3 py-2 text-right">Maksimum</th>
                <th className="px-3 py-2 text-right">Minimum</th>
                <th className="px-3 py-2 text-right">Silhouette</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {data.anggota.map((a) => (
                <tr key={a.commodity_id}>
                  <td className="px-3 py-2 font-medium">
                    {a.komoditas}
                    {a.pengamatan_khusus && (
                      <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-900">
                        Pengamatan Khusus
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2">{a.label}</td>
                  <td className="px-3 py-2 text-right">{fmt(a.fitur.std)}</td>
                  <td className="px-3 py-2 text-right">{fmt(a.fitur.rentang)}</td>
                  <td className="px-3 py-2 text-right">{fmt(a.fitur.rata_rata)}</td>
                  <td className="px-3 py-2 text-right">{fmt(a.fitur.maks)}</td>
                  <td className="px-3 py-2 text-right">{fmt(a.fitur.min)}</td>
                  <td className="px-3 py-2 text-right">{fmt(a.silhouette, 3)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
