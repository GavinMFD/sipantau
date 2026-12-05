import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, downloadFile } from "../api/client";
import { ReliabilityBadge, STANDARD_FORECAST_NOTE } from "../components/ReliabilityBadge";
import type { ClustersResponse, DataQualityResponse, ForecastsResponse } from "../types";

function fmt(v: number): string {
  return v.toFixed(2).replace(".", ",");
}

export function HomePage() {
  const [clusters, setClusters] = useState<ClustersResponse | null>(null);
  const [forecasts, setForecasts] = useState<ForecastsResponse | null>(null);
  const [dq, setDq] = useState<DataQualityResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [noRun, setNoRun] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.allSettled([
      api<ClustersResponse>("/clusters"),
      api<ForecastsResponse>("/forecasts"),
      api<DataQualityResponse>("/data-quality"),
    ]).then(([c, f, d]) => {
      if (!active) return;
      if (c.status === "fulfilled") setClusters(c.value);
      else setNoRun(true);
      if (f.status === "fulfilled") setForecasts(f.value);
      if (d.status === "fulfilled") setDq(d.value);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  const lowCount = forecasts?.items.filter((i) => i.keandalan.rendah).length ?? 0;
  const watchItem = clusters?.anggota.find((a) => a.pengamatan_khusus);
  const volatil = clusters?.anggota.filter((a) => a.label === "Volatil Tinggi") ?? [];
  const stabil = clusters?.anggota.filter((a) => a.label === "Stabil") ?? [];

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold">Beranda</h1>
          <p className="text-sm text-slate-600">
            Ringkasan kerentanan volatilitas harga pangan Kota Palu dan peringatan kualitas proyeksi.
          </p>
        </div>
        {clusters && (
          <button
            type="button"
            onClick={() =>
              void downloadFile(
                `/export/pdf?run_id=${clusters.run_id}`,
                `sipantau_ringkasan_run${clusters.run_id}.pdf`,
              )
            }
            className="rounded border border-emerald-700 px-3 py-1.5 text-sm font-medium text-emerald-800 hover:bg-emerald-50"
          >
            Unduh Ringkasan PDF
          </button>
        )}
      </div>

      {loading && <p className="text-sm text-slate-500">Memuat ringkasan…</p>}

      {!loading && noRun && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          Belum ada hasil analisis tersimpan. Unggah data BPS di halaman{" "}
          <Link to="/data" className="font-medium underline">
            Data & Kualitas Data
          </Link>{" "}
          lalu jalankan analisis.
        </div>
      )}

      {clusters && (
        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-lg border-l-4 border-red-600 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-red-800">Klaster Volatil Tinggi ({volatil.length})</h2>
              <span className="text-xs text-slate-600">
                Rata-rata std: {fmt(clusters.rata_std["Volatil Tinggi"] ?? 0)}
              </span>
            </div>
            <ul className="mt-2 flex flex-wrap gap-2 text-sm">
              {volatil.map((a) => (
                <li key={a.commodity_id} className="rounded bg-red-50 px-2.5 py-1 text-red-900">
                  {a.komoditas}
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-lg border-l-4 border-emerald-600 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-emerald-800">Klaster Stabil ({stabil.length})</h2>
              <span className="text-xs text-slate-600">
                Rata-rata std: {fmt(clusters.rata_std["Stabil"] ?? 0)}
              </span>
            </div>
            <ul className="mt-2 flex flex-wrap gap-2 text-sm">
              {stabil.map((a) => (
                <li
                  key={a.commodity_id}
                  className="rounded bg-emerald-50 px-2.5 py-1 text-emerald-900"
                >
                  {a.komoditas}
                  {a.pengamatan_khusus && (
                    <span className="ml-1.5 rounded bg-amber-200 px-1.5 py-0.5 text-xs font-medium text-amber-900">
                      Pengamatan Khusus
                    </span>
                  )}
                </li>
              ))}
            </ul>
            {watchItem && (
              <p className="mt-2 text-xs text-slate-600">
                <strong>{watchItem.komoditas}</strong> paling dekat ke batas klaster (silhouette{" "}
                {watchItem.silhouette?.toFixed(3).replace(".", ",")}) dan diberi label Pengamatan
                Khusus.
              </p>
            )}
          </div>
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-2 rounded-lg bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">Status Keandalan Proyeksi</h2>
            {forecasts && lowCount > 0 && (
              <ReliabilityBadge keandalan={{ rendah: true, alasan: [] }} />
            )}
          </div>
          {forecasts ? (
            <p className="text-sm text-slate-700">
              <strong>
                {lowCount} dari {forecasts.items.length} komoditas
              </strong>{" "}
              berstatus keandalan rendah (interval kepercayaan 95% mencakup nol atau MAE model tidak
              lebih baik dari baseline).
            </p>
          ) : (
            <p className="text-sm text-slate-500">Belum ada proyeksi.</p>
          )}
          <p className="rounded bg-slate-50 p-2 text-xs text-slate-700">
            {forecasts?.catatan ?? STANDARD_FORECAST_NOTE}
          </p>
          <Link to="/proyeksi" className="inline-block text-sm font-medium text-emerald-700 underline">
            Lihat detail proyeksi →
          </Link>
        </div>

        <div className="space-y-2 rounded-lg bg-white p-4 shadow-sm">
          <h2 className="font-semibold">Peringatan Kualitas Data</h2>
          {dq ? (
            <p className="text-sm text-slate-700">
              Tercatat <strong>{dq.ringkasan.jumlah_observasi} observasi</strong> (
              {dq.ringkasan.jumlah_bulan} bulan) dengan{" "}
              <strong className="text-amber-700">{dq.ringkasan.jumlah_flag} flag kualitas data</strong>{" "}
              yang ditandai tanpa dihapus.
            </p>
          ) : (
            <p className="text-sm text-slate-500">Data kualitas belum termuat.</p>
          )}
          <div className="flex gap-4 pt-1 text-sm font-medium text-emerald-700">
            <Link to="/data" className="underline">
              Tinjau kualitas data →
            </Link>
            <Link to="/keterbatasan" className="underline">
              Catatan keterbatasan →
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
