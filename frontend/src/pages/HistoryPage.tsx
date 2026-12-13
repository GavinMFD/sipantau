import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, downloadFile } from "../api/client";
import { notifyDataChanged } from "../components/format";
import type { AnalysisRun } from "../types";

export const POLL_MS = 2000;

export function HistoryPage() {
  const [runs, setRuns] = useState<AnalysisRun[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [triggering, setTriggering] = useState(false);

  const hasActiveRun = runs.some((r) => r.status === "antre" || r.status === "berjalan");

  useEffect(() => {
    let active = true;
    api<AnalysisRun[]>("/runs")
      .then((res) => {
        if (!active) return;
        setRuns(res);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Gagal memuat riwayat analisis.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Polling status run saat ada eksekusi yang masih antre/berjalan di latar belakang.
  useEffect(() => {
    if (!hasActiveRun) return;
    let active = true;
    const id = window.setInterval(() => {
      api<AnalysisRun[]>("/runs")
        .then((res) => {
          if (!active) return;
          setRuns(res);
          if (!res.some((r) => r.status === "antre" || r.status === "berjalan")) {
            notifyDataChanged();
          }
        })
        .catch(() => {
          // Abaikan galat sementara saat polling; pengguna masih melihat daftar terakhir.
        });
    }, POLL_MS);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, [hasActiveRun]);

  async function onRunAnalysis() {
    setTriggering(true);
    setError(null);
    try {
      const created = await api<AnalysisRun>("/runs", { method: "POST" });
      setRuns((prev) => [created, ...prev.filter((r) => r.id !== created.id)]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memulai analisis.");
    } finally {
      setTriggering(false);
    }
  }

  async function onExport(path: string, filename: string) {
    setError(null);
    try {
      await downloadFile(path, filename);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal mengekspor berkas.");
    }
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-800">Riwayat Analisis</h1>
          <p className="text-sm text-slate-600">
            Setiap eksekusi pipeline menyimpan periode data, parameter metode, dan versi pustaka
            untuk reproduktibilitas.
          </p>
        </div>
        <button
          type="button"
          disabled={triggering || hasActiveRun}
          onClick={() => void onRunAnalysis()}
          className="rounded bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-600 disabled:opacity-50"
        >
          {triggering || hasActiveRun ? "Analisis berjalan…" : "Jalankan ulang analisis"}
        </button>
      </div>

      {hasActiveRun && (
        <p role="status" className="rounded bg-amber-50 p-3 text-sm text-amber-900">
          Analisis sedang diproses di latar belakang. Status diperbarui otomatis…
        </p>
      )}

      {error && (
        <p role="alert" className="rounded bg-red-50 p-3 text-sm text-red-700">
          {error}
        </p>
      )}

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="border-b bg-slate-100 text-xs uppercase text-slate-600">
            <tr>
              <th className="px-3 py-2">Run</th>
              <th className="px-3 py-2">Tanggal</th>
              <th className="px-3 py-2">Periode Data</th>
              <th className="px-3 py-2">Status</th>
              <th className="px-3 py-2">Versi Pustaka</th>
              <th className="px-3 py-2">Hasil & Ekspor</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {!loading && runs.length === 0 && (
              <tr>
                <td colSpan={6} className="px-3 py-4 text-center text-slate-500">
                  Belum ada riwayat analisis.
                </td>
              </tr>
            )}
            {runs.map((r) => {
              const libs = r.parameter?.versi_pustaka as Record<string, string> | undefined;
              return (
                <tr key={r.id}>
                  <td className="px-3 py-2 font-medium">#{r.id}</td>
                  <td className="whitespace-nowrap px-3 py-2">
                    {r.tanggal.slice(0, 16).replace("T", " ")}
                  </td>
                  <td className="px-3 py-2">{r.periode_data}</td>
                  <td className="px-3 py-2">
                    <span
                      className={`rounded px-2 py-0.5 text-xs font-medium ${
                        r.status === "selesai"
                          ? "bg-emerald-100 text-emerald-800"
                          : r.status === "gagal"
                            ? "bg-red-100 text-red-800"
                            : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {r.status}
                    </span>
                    {r.pesan_error && <p className="mt-1 text-xs text-red-700">{r.pesan_error}</p>}
                  </td>
                  <td className="px-3 py-2 text-xs text-slate-600">
                    {libs
                      ? Object.entries(libs)
                          .map(([k, v]) => `${k} ${v}`)
                          .join(", ")
                      : "—"}
                  </td>
                  <td className="px-3 py-2 text-xs">
                    {r.status === "selesai" ? (
                      <div className="flex flex-wrap gap-2">
                        <Link to={`/klaster?run_id=${r.id}`} className="text-emerald-700 underline">
                          Klaster
                        </Link>
                        <Link to={`/proyeksi?run_id=${r.id}`} className="text-emerald-700 underline">
                          Proyeksi
                        </Link>
                        <Link to={`/evaluasi?run_id=${r.id}`} className="text-emerald-700 underline">
                          Evaluasi
                        </Link>
                        <button
                          type="button"
                          onClick={() =>
                            void onExport(
                              `/export/pdf?run_id=${r.id}`,
                              `sipantau_ringkasan_run${r.id}.pdf`,
                            )
                          }
                          className="rounded border px-1.5 py-0.5 text-slate-700 hover:bg-slate-100"
                        >
                          PDF
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void onExport(
                              `/export/csv?jenis=klaster&run_id=${r.id}`,
                              `sipantau_klaster_run${r.id}.csv`,
                            )
                          }
                          className="rounded border px-1.5 py-0.5 text-slate-700 hover:bg-slate-100"
                        >
                          CSV Klaster
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void onExport(
                              `/export/csv?jenis=ramalan&run_id=${r.id}`,
                              `sipantau_ramalan_run${r.id}.csv`,
                            )
                          }
                          className="rounded border px-1.5 py-0.5 text-slate-700 hover:bg-slate-100"
                        >
                          CSV Proyeksi
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void onExport(
                              `/export/csv?jenis=evaluasi&run_id=${r.id}`,
                              `sipantau_evaluasi_run${r.id}.csv`,
                            )
                          }
                          className="rounded border px-1.5 py-0.5 text-slate-700 hover:bg-slate-100"
                        >
                          CSV Evaluasi
                        </button>
                      </div>
                    ) : (
                      "—"
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
