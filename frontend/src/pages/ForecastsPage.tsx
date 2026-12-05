import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../api/client";
import { ForecastChart } from "../components/ForecastChart";
import type { ForecastsResponse, Observation } from "../types";

function fmt(v: number | null | undefined): string {
  return v === null || v === undefined ? "—" : v.toFixed(2).replace(".", ",");
}

export function ForecastsPage() {
  const [params] = useSearchParams();
  const runId = params.get("run_id");
  const [data, setData] = useState<ForecastsResponse | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [obs, setObs] = useState<Observation[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const qs = runId ? `?run_id=${runId}` : "";
    api<ForecastsResponse>(`/forecasts${qs}`)
      .then((res) => {
        if (!active) return;
        setData(res);
        setSelectedId((prev) => prev ?? res.items[0]?.commodity_id ?? null);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Gagal memuat proyeksi.");
      });
    return () => {
      active = false;
    };
  }, [runId]);

  useEffect(() => {
    if (selectedId === null) return;
    let active = true;
    api<Observation[]>(`/observations?commodity_id=${selectedId}`)
      .then((rows) => {
        if (active) setObs(rows);
      })
      .catch(() => {
        if (active) setObs([]);
      });
    return () => {
      active = false;
    };
  }, [selectedId]);

  if (error) {
    return (
      <section className="space-y-3">
        <h1 className="text-2xl font-semibold">Proyeksi Harga Pangan</h1>
        <p role="alert" className="rounded bg-amber-50 p-3 text-sm text-amber-900">
          {error}
        </p>
      </section>
    );
  }
  if (!data) return <p className="text-sm text-slate-500">Memuat proyeksi…</p>;

  const activeItem = data.items.find((i) => i.commodity_id === selectedId) ?? data.items[0];

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Proyeksi MtM per Komoditas (ARIMA)</h1>
          <p className="text-sm text-slate-600">
            Run #{data.run_id} · Proyeksi 6 bulan ke depan dengan interval kepercayaan 95% dan garis
            pembanding rata-rata serta nol.
          </p>
        </div>
        <label className="flex items-center gap-2 text-sm">
          Komoditas:
          <select
            aria-label="Pilih komoditas"
            value={activeItem?.commodity_id ?? ""}
            onChange={(e) => setSelectedId(Number(e.target.value))}
            className="rounded border bg-white px-3 py-1.5 text-sm"
          >
            {data.items.map((i) => (
              <option key={i.commodity_id} value={i.commodity_id}>
                {i.komoditas}
              </option>
            ))}
          </select>
        </label>
      </div>

      {activeItem && (
        <>
          <ForecastChart item={activeItem} observations={obs} catatan={data.catatan} />

          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-lg bg-white p-4 shadow-sm">
              <h2 className="mb-2 font-semibold">Tabel Proyeksi 6 Bulan ({activeItem.komoditas})</h2>
              <table className="w-full text-left text-sm">
                <thead className="border-b bg-slate-100 text-xs uppercase text-slate-600">
                  <tr>
                    <th className="px-2 py-2">Bulan</th>
                    <th className="px-2 py-2 text-right">Proyeksi (%)</th>
                    <th className="px-2 py-2 text-right">IK 95% Bawah</th>
                    <th className="px-2 py-2 text-right">IK 95% Atas</th>
                    <th className="px-2 py-2 text-right">Lebar IK</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {activeItem.titik.map((t) => (
                    <tr key={t.bulan}>
                      <td className="px-2 py-1.5">{t.bulan.slice(0, 7)}</td>
                      <td className="px-2 py-1.5 text-right font-medium">{fmt(t.nilai)}</td>
                      <td className="px-2 py-1.5 text-right">{fmt(t.ci_low)}</td>
                      <td className="px-2 py-1.5 text-right">{fmt(t.ci_high)}</td>
                      <td className="px-2 py-1.5 text-right">{fmt(t.ci_high - t.ci_low)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="space-y-3 rounded-lg bg-white p-4 shadow-sm text-sm">
              <h2 className="font-semibold">Perbandingan MAE & Diagnostik Model</h2>
              <dl className="grid grid-cols-2 gap-y-1.5">
                <dt className="text-slate-600">Orde terpilih (AIC)</dt>
                <dd className="font-medium">ARIMA{activeItem.orde}</dd>
                <dt className="text-slate-600">MAE ARIMA-AIC</dt>
                <dd>{fmt(activeItem.mae_model)} poin persen</dd>
                <dt className="text-slate-600">MAE pembanding rata-rata</dt>
                <dd>{fmt(activeItem.mae_rata_rata)} poin persen</dd>
                <dt className="text-slate-600">MAE pembanding nol</dt>
                <dd>{fmt(activeItem.mae_nol)} poin persen</dd>
                <dt className="text-slate-600">Ljung-Box p (lag 10)</dt>
                <dd>{fmt(activeItem.diagnostik.ljung_p as number | undefined)}</dd>
                <dt className="text-slate-600">Jarque-Bera p</dt>
                <dd>{fmt(activeItem.diagnostik.jarque_bera_p as number | undefined)}</dd>
              </dl>
              {Boolean(activeItem.diagnostik.ma_batas_keterbalikan) && (
                <p className="rounded bg-amber-50 p-2 text-xs text-amber-900">
                  Catatan diagnostik: akar komponen MA berada di dekat batas keterbalikan.
                </p>
              )}
              {typeof activeItem.diagnostik.jarque_bera_p === "number" &&
                activeItem.diagnostik.jarque_bera_p < 0.05 && (
                  <p className="rounded bg-amber-50 p-2 text-xs text-amber-900">
                    Catatan kehati-hatian: residual menyimpang dari distribusi normal (Jarque-Bera p
                    &lt; 0,05); lebar interval 95% perlu ditafsirkan hati-hati.
                  </p>
                )}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
