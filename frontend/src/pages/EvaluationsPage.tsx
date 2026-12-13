import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api, downloadFile } from "../api/client";
import { fmtNum, monthLabel, monthShort } from "../components/format";
import { Alert, Badge, Card, Chevron, ErrorNote, KpiCard, Loading, PageHeader } from "../components/ui";
import { LIMITATIONS } from "../data/limitations";
import type { DataQualityResponse, EvaluationsResponse } from "../types";

const MODEL_META = [
  { key: "ARIMA-BIC", label: "ARIMA (BIC)", color: "#0F766E" },
  { key: "ARIMA-AIC", label: "ARIMA (AICc)", color: "#2F6F8F" },
  { key: "Rata-rata latih", label: "Rata-rata Data Latih", color: "#D97706" },
  { key: "Nol", label: "Prediksi Nol", color: "#64748B" },
  { key: "Naive", label: "Naive (Bulan Lalu)", color: "#7C3AED" },
] as const;

function fallbackInitialTrain(nMonths: number): number {
  if (nMonths >= 35) return 34;
  if (nMonths <= 0) return 34;
  return Math.max(9, Math.min(nMonths - 3, Math.round(nMonths * 0.75)));
}

function mapeCatOf(v: number | null): string | null {
  if (v === null) return null;
  if (v < 10) return "Sangat akurat";
  if (v < 20) return "Baik";
  if (v <= 50) return "Layak";
  return "Tidak layak";
}

function addMonths(iso: string, n: number): string {
  const [y, m] = iso.slice(0, 7).split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-01`;
}

function mapeTone(cat: string | null | undefined): "success" | "warning" | "volatile" | "neutral" {
  if (!cat) return "neutral";
  if (cat === "Tidak layak") return "volatile";
  if (cat === "Layak") return "warning";
  return "success";
}

function Accordion({
  title,
  icon,
  children,
  defaultOpen = false,
  bordered = false,
}: {
  title: ReactNode;
  icon?: ReactNode;
  children: ReactNode;
  defaultOpen?: boolean;
  bordered?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className={bordered ? "border-t border-slate-200" : ""}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between gap-3 px-1 py-3.5 text-left text-sm font-semibold text-slate-800"
      >
        <span className="inline-flex items-center gap-2">
          {icon}
          {title}
        </span>
        <Chevron open={open} />
      </button>
      {open && <div className="px-1 pb-4 text-sm text-slate-600">{children}</div>}
    </div>
  );
}

const QMARK = (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#0F766E" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="9" />
    <path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7M12 17v.01" />
  </svg>
);

export function EvaluationsPage() {
  const [params] = useSearchParams();
  const runId = params.get("run_id");
  const [data, setData] = useState<EvaluationsResponse | null>(null);
  const [dq, setDq] = useState<DataQualityResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [windowMode, setWindowMode] = useState<"penuh" | "awal">("penuh");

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
    api<DataQualityResponse>("/data-quality")
      .then((d) => {
        if (active && d?.ringkasan) setDq(d);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [runId]);

  const primaryKey = useMemo(
    () => (data?.rata_rata.some((r) => r.model === "ARIMA-BIC") ? "ARIMA-BIC" : "ARIMA-AIC"),
    [data],
  );
  const useFull = Boolean(data && windowMode === "penuh" && data.iterasi_ketahanan > 0);

  const pivot = useMemo(() => {
    if (!data) return [];
    const map = new Map<number, { id: number; nama: string; mae: Record<string, number | null>; mape: number | null; kategori: string | null }>();
    data.baris.forEach((r) => {
      const row = map.get(r.commodity_id) ?? { id: r.commodity_id, nama: r.komoditas, mae: {}, mape: null, kategori: null };
      const maeVal = useFull ? (r.mae_ketahanan ?? r.mae) : r.mae;
      const mapeVal = useFull ? (r.mape_ketahanan ?? r.mape) : r.mape;
      row.mae[r.model] = maeVal;
      if (r.model === primaryKey) {
        row.mape = mapeVal;
        row.kategori = useFull ? mapeCatOf(mapeVal) : (r.kategori_mape ?? mapeCatOf(mapeVal));
      }
      map.set(r.commodity_id, row);
    });
    // Urut dari galat terbesar (komoditas paling volatil).
    return Array.from(map.values()).sort((a, b) => (b.mae[primaryKey] ?? 0) - (a.mae[primaryKey] ?? 0));
  }, [data, primaryKey, useFull]);

  if (error) return <ErrorNote title="Evaluasi Kinerja Peramalan" message={error} />;
  if (!data) return <Loading>Memuat evaluasi model…</Loading>;

  const primaryLabel = primaryKey === "ARIMA-BIC" ? "ARIMA (BIC)" : "ARIMA (AICc)";
  const avg = (m: string) => {
    const row = data.rata_rata.find((r) => r.model === m);
    if (!row) return null;
    return useFull ? (row.mae_ketahanan ?? row.mae) : row.mae;
  };
  const arimaAvg = avg(primaryKey);
  const meanAvg = avg("Rata-rata latih");
  const nolAvg = avg("Nol");
  const worseThanBaseline =
    arimaAvg !== null && ((meanAvg !== null && arimaAvg >= meanAvg) || (nolAvg !== null && arimaAvg >= nolAvg));

  const mapes = pivot.map((p) => p.mape).filter((v): v is number => v !== null);
  const mapeAvg = mapes.length ? mapes.reduce((s, v) => s + v, 0) / mapes.length : null;
  const mapeCat = mapeCatOf(mapeAvg);
  const allBad = pivot.length > 0 && pivot.every((p) => p.kategori === "Tidak layak");

  const sortedMape = [...mapes].sort((a, b) => a - b);
  const median = sortedMape.length ? sortedMape[Math.floor(sortedMape.length / 2)] : 0;
  const outlier = pivot.find((p) => p.mape !== null && p.mape === sortedMape[sortedMape.length - 1] && p.mape > 2 * median);

  const chartData = pivot.map((p) => ({
    name: p.nama.replace(" Ras", ""),
    ...Object.fromEntries(MODEL_META.map((m) => [m.key, p.mae[m.key] !== null && p.mae[m.key] !== undefined ? Number((p.mae[m.key] as number).toFixed(2)) : 0])),
  }));

  const nBulan = data.jumlah_bulan || dq?.ringkasan.jumlah_bulan || 0;
  const awal = data.periode_awal ?? dq?.ringkasan.periode_awal ?? null;
  const akhir = data.periode_akhir ?? dq?.ringkasan.periode_akhir ?? null;
  const initialTrain = data.latih_awal ?? fallbackInitialTrain(nBulan);
  const nKomoditas = pivot.length;
  const expectedObs = nKomoditas * nBulan;
  const obsCount = data.jumlah_observasi || dq?.ringkasan.jumlah_observasi || 0;
  const missing = Math.max(expectedObs - obsCount, 0);
  const samePeriodAsCurrentDq =
    Boolean(dq && (!data.periode_awal || (dq.ringkasan.periode_awal === awal && dq.ringkasan.periode_akhir === akhir)));
  const qualityNotes: { title: string; text: string }[] = samePeriodAsCurrentDq
    ? dq && dq.ringkasan.peringatan.length > 0
      ? dq.ringkasan.peringatan.map((t) => ({ title: "Peringatan Data", text: t }))
      : (dq?.flags ?? []).slice(0, 2).map((f) => ({
          title: `${f.jenis} — ${f.komoditas} (${monthLabel(f.bulan)})`,
          text: f.keterangan,
        }))
    : data.jumlah_flag
      ? [
          {
            title: "Snapshot Flag Kualitas Data",
            text: `Tercatat ${data.jumlah_flag} flag kualitas data pada periode run ini (${monthLabel(awal)} – ${monthLabel(akhir)}).`,
          },
        ]
      : [];
  const nIter = useFull ? data.iterasi_ketahanan : data.iterasi_utama;
  const bestInWindow = data.rata_rata
    .map((r) => ({ model: r.model, val: useFull ? (r.mae_ketahanan ?? r.mae) : r.mae }))
    .filter((r): r is { model: string; val: number } => r.val !== null)
    .sort((a, b) => a.val - b.val)[0]?.model ?? data.model_mae_terendah;

  async function onExportCsv() {
    if (!data) return;
    setExportError(null);
    try {
      await downloadFile(
        `/export/csv?jenis=evaluasi&run_id=${data.run_id}`,
        `sipantau_evaluasi_run${data.run_id}.csv`,
      );
    } catch (err) {
      setExportError(err instanceof Error ? err.message : "Gagal mengunduh berkas CSV evaluasi.");
    }
  }

  return (
    <section className="space-y-6">
      <PageHeader
        title="Evaluasi Kinerja Peramalan & Uji Pembanding"
        subtitle="Perbandingan objektif performa ARIMA (dengan saringan keterbalikan MA & koreksi sampel pendek) terhadap pembanding sederhana menggunakan skema expanding window."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {data.iterasi_ketahanan > data.iterasi_utama && (
              <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5 text-xs font-medium">
                <button
                  type="button"
                  onClick={() => setWindowMode("penuh")}
                  className={`rounded-md px-2.5 py-1.5 ${
                    useFull ? "bg-[#0F766E] text-white" : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Evaluasi Penuh ({data.iterasi_ketahanan} Iterasi)
                </button>
                <button
                  type="button"
                  onClick={() => setWindowMode("awal")}
                  className={`rounded-md px-2.5 py-1.5 ${
                    !useFull ? "bg-[#0F766E] text-white" : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Jendela Awal ({data.iterasi_utama} Iterasi)
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={() => void onExportCsv()}
              className="inline-flex items-center gap-2 rounded-lg bg-[#0F766E] px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#0D5F59]"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 3v12M7 10l5 5 5-5M5 21h14" />
              </svg>
              Unduh Hasil Analisis (CSV)
            </button>
          </div>
        }
      />

      {exportError && <Alert role="alert">{exportError}</Alert>}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard label={`Rata-rata MAE ${primaryLabel}`} value={fmtNum(arimaAvg)} sub="Poin persentase MtM" />
        <KpiCard label="Rata-rata Latih" value={fmtNum(meanAvg)} sub="Baseline rata-rata historis" />
        <KpiCard label="Prediksi Nol" value={fmtNum(nolAvg)} sub="Baseline perubahan 0,0%" />
        <KpiCard
          label="MAPE"
          value={mapeAvg === null ? "—" : `${fmtNum(mapeAvg, 1)}%`}
          sub="Sensitif terhadap nilai mendekati nol"
          badge={mapeCat && <Badge tone={mapeTone(mapeCat)}>{mapeCat === "Tidak layak" ? "Tidak layak" : mapeCat}</Badge>}
        />
      </div>

      {worseThanBaseline && (
        <Alert>
          <span className="font-semibold">
            ARIMA belum mengungguli seluruh model pembanding sederhana
            {nBulan ? ` pada data ${nBulan} periode` : ""}.
          </span>{" "}
          <span className="text-xs">
            Rata-rata MAE {primaryLabel} ({fmtNum(arimaAvg)} poin persen); model MAE terendah:{" "}
            <strong>{bestInWindow}</strong>.
          </span>
        </Alert>
      )}

      <Card
        title="Perbandingan MAE per Komoditas"
        subtitle={`Mean Absolute Error (poin persentase MtM) pada uji keluar-sampel ${nIter} iterasi`}
        right={
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
            {MODEL_META.map((m) => (
              <span key={m.key} className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: m.color }} />
                {m.label}
              </span>
            ))}
          </div>
        }
      >
        <div className="h-72 w-full" aria-label="Perbandingan MAE per komoditas">
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <BarChart data={chartData} margin={{ top: 10, right: 12, bottom: 0, left: -12 }} barCategoryGap="22%">
              <CartesianGrid stroke="#eef2f6" vertical={false} />
              <XAxis dataKey="name" interval={0} tick={{ fontSize: 10, fill: "#334155" }} axisLine={{ stroke: "#cbd5e1" }} tickLine={false} />
              <YAxis tick={{ fontSize: 10, fill: "#64748b" }} axisLine={false} tickLine={false} />
              <Tooltip formatter={(v, n) => [`${fmtNum(Number(v))} pp`, MODEL_META.find((m) => m.key === n)?.label ?? n]} />
              {MODEL_META.map((m) => (
                <Bar key={m.key} dataKey={m.key} name={m.key} fill={m.color} radius={[2, 2, 0, 0]} isAnimationActive={false} />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>
        <p className="mt-2 text-xs text-slate-500">
          Observasi dengan nilai aktual = 0 yang dikeluarkan dari perhitungan MAPE: {data.aktual_nol_dikeluarkan} (MAE
          tidak terpengaruh). Iterasi ketahanan: {data.iterasi_ketahanan}.
        </p>
      </Card>

      <Card
        title="Rincian MAE dan MAPE per Komoditas"
        subtitle={
          allBad
            ? "Seluruh komoditas masuk kategori MAPE Tidak layak karena nilai aktual MtM sering mendekati nol"
            : "Kategori MAPE mengacu pada skala baku uji 1 langkah ke depan, bukan keandalan proyeksi multi-bulan"
        }
      >
        <div className="-mx-5 overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead>
              <tr>
                <th className="px-5 py-3">Komoditas</th>
                <th className="px-3 py-3 text-right">ARIMA (BIC)</th>
                <th className="px-3 py-3 text-right">ARIMA (AICc)</th>
                <th className="px-3 py-3 text-right">Rata-rata Latih</th>
                <th className="px-3 py-3 text-right">Prediksi Nol</th>
                <th className="px-3 py-3 text-right">Naive</th>
                <th className="px-3 py-3 text-right">MAPE</th>
                <th className="px-5 py-3">Kategori MAPE</th>
              </tr>
            </thead>
            <tbody>
              {pivot.map((p) => {
                const hi = outlier?.id === p.id;
                return (
                  <tr key={p.id} className={hi ? "bg-[#FFF6D6]" : ""}>
                    <td className="px-5 py-3.5 font-bold text-slate-900">{p.nama}</td>
                    <td className="px-3 py-3.5 text-right">{fmtNum(p.mae["ARIMA-BIC"])}</td>
                    <td className="px-3 py-3.5 text-right">{fmtNum(p.mae["ARIMA-AIC"])}</td>
                    <td className="px-3 py-3.5 text-right">{fmtNum(p.mae["Rata-rata latih"])}</td>
                    <td className="px-3 py-3.5 text-right">{fmtNum(p.mae["Nol"])}</td>
                    <td className="px-3 py-3.5 text-right">{fmtNum(p.mae["Naive"])}</td>
                    <td className={`px-3 py-3.5 text-right ${hi ? "font-bold" : ""}`}>
                      {p.mape === null ? "—" : `${fmtNum(p.mape, 1)}%`}
                    </td>
                    <td className="px-5 py-3.5">
                      {p.kategori ? <Badge tone={mapeTone(p.kategori)}>{p.kategori}</Badge> : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="-mx-5 -mb-5 mt-1 border-t border-slate-200 px-5">
          {outlier && outlier.mape !== null && (
            <Accordion title={`Kenapa MAPE ${outlier.nama} ${fmtNum(outlier.mape, 1)}%?`} icon={QMARK}>
              MAPE membagi galat absolut dengan nilai aktual. Ketika laju inflasi MtM {outlier.nama} pada bulan uji
              mendekati nol, pembagian menghasilkan rasio yang sangat besar meski MAE-nya kecil. Karena itu MAE lebih
              layak dijadikan acuan utama, dan MAPE dibaca sebagai indikator sensitivitas.
            </Accordion>
          )}
          <Accordion title="Tabel MAE & MAPE lengkap per model (termasuk iterasi ketahanan)" icon={QMARK}>
            <div className="max-h-96 overflow-auto">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0">
                  <tr>
                    <th className="px-3 py-2">Komoditas</th>
                    <th className="px-3 py-2">Model</th>
                    <th className="px-3 py-2 text-right">MAE ({data.iterasi_utama})</th>
                    <th className="px-3 py-2 text-right">MAPE (%)</th>
                    <th className="px-3 py-2">Kategori MAPE</th>
                    <th className="px-3 py-2 text-right">MAE ({data.iterasi_ketahanan})</th>
                  </tr>
                </thead>
                <tbody>
                  {data.baris.map((r) => (
                    <tr key={`${r.commodity_id}-${r.model}`}>
                      <td className="px-3 py-1.5 font-medium text-slate-800">{r.komoditas}</td>
                      <td className="px-3 py-1.5">{r.model}</td>
                      <td className="px-3 py-1.5 text-right">{fmtNum(r.mae)}</td>
                      <td className="px-3 py-1.5 text-right">{fmtNum(r.mape)}</td>
                      <td className="px-3 py-1.5">{r.kategori_mape ?? "—"}</td>
                      <td className="px-3 py-1.5 text-right">{fmtNum(r.mae_ketahanan)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Accordion>
        </div>
      </Card>

      {awal && nBulan > 0 && nIter > 0 && (
        <Card
          title={`Skema Expanding Window (${nIter} Iterasi)`}
          subtitle={`Data latih bertambah ${initialTrain}–${initialTrain + nIter - 1} bulan, menguji prediksi 1 langkah ke depan pada ${monthLabel(addMonths(awal, initialTrain))} – ${monthLabel(addMonths(awal, initialTrain + nIter - 1))}`}
          right={
            <div className="flex items-center gap-4 text-[11px] text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-[3px] bg-[#0F766E]" /> Data Latih
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-[3px] border border-[#E5532D]" /> Data Uji (1 Bln)
              </span>
            </div>
          }
        >
          <div className="space-y-2.5">
            {Array.from({ length: nIter }, (_, i) => {
              const train = initialTrain + i;
              const widthPct = Math.min(86, (train / Math.max(nBulan, train + 1)) * 80);
              return (
                <div key={i} className="flex items-center gap-3 text-xs">
                  <span className="w-14 shrink-0 font-medium text-slate-600">Iterasi {i + 1}</span>
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <div
                      className="truncate rounded-md bg-[#0F766E] px-3 py-1.5 font-semibold text-white"
                      style={{ width: `${widthPct}%` }}
                    >
                      {train} Bln ({monthShort(awal)}–{monthShort(addMonths(awal, train - 1))})
                    </div>
                    <span className="rounded-md border border-[#E5532D] bg-[#FFEDE9] px-2 py-1 font-semibold text-[#9F3315]">
                      {monthShort(addMonths(awal, train))}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      <Card
        title={
          <span className="inline-flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#CCFBF1] text-[#0F766E]">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="4" y="3" width="16" height="18" rx="2" />
                <path d="M8 8h8M8 12h8M8 16h4" />
              </svg>
            </span>
            Catatan Metodologi
          </span>
        }
        subtitle={`Alur KDD, sumber data BPS Kota Palu (${obsCount || "—"} observasi), catatan kualitas data, dan ${LIMITATIONS.length} keterbatasan penelitian`}
      >
        <div className="mb-3 flex items-center justify-between">
          <p className="text-sm font-semibold text-slate-800">Alur Proses KDD (Knowledge Discovery in Databases)</p>
          <Badge tone="success">5 Tahap Selesai</Badge>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {[
            { t: "Seleksi", d: `${nKomoditas} komoditas pangan strategis IHK Kota Palu${awal && akhir ? ` periode ${monthLabel(awal)} – ${monthLabel(akhir)}` : ""}.` },
            { t: "Praproses", d: `Verifikasi kelengkapan ${obsCount || "—"} observasi (${missing} nilai hilang) dan penandaan anomali.` },
            { t: "Transformasi", d: "Ekstraksi statistik volatilitas & reduksi dimensi PCA (PC1 & PC2)." },
            { t: "Data Mining", d: "Klasterisasi K-Means dan peramalan ARIMA(p,d,q) per komoditas." },
            { t: "Evaluasi", d: "Validasi Silhouette, expanding window MAE & uji diagnostik residual." },
          ].map((s, i) => (
            <div
              key={s.t}
              className={`rounded-xl border p-3.5 text-xs ${i === 3 ? "border-[#0F766E] bg-[#EFFCF9]" : "border-slate-200 bg-white"}`}
            >
              <div className="mb-2 flex items-center justify-between">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#0F766E] text-[10px] font-bold text-white">
                  {i + 1}
                </span>
                <span className="text-slate-400">{i === 4 ? "✓" : "→"}</span>
              </div>
              <p className="font-bold text-slate-900">{s.t}</p>
              <p className="mt-1 leading-relaxed text-slate-600">{s.d}</p>
            </div>
          ))}
        </div>

        <div className="mt-5 grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-sm font-bold text-slate-900">Sumber Data Resmi</p>
                <p className="text-slate-500">Badan Pusat Statistik (BPS) Kota Palu</p>
              </div>
              <Badge tone="success">{missing} Nilai Hilang</Badge>
            </div>
            <dl className="mt-4 grid grid-cols-3 gap-2 border-t border-slate-200 pt-3">
              <div>
                <dt className="text-slate-500">Komoditas</dt>
                <dd className="mt-0.5 text-base font-bold text-slate-900">{nKomoditas}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Periode</dt>
                <dd className="mt-0.5 text-base font-bold text-slate-900">{nBulan} Bln</dd>
              </div>
              <div>
                <dt className="text-slate-500">Observasi</dt>
                <dd className="mt-0.5 text-base font-bold text-[#0F766E]">{obsCount}</dd>
              </div>
            </dl>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs">
            <div className="mb-3 flex items-center justify-between">
              <p className="text-sm font-bold text-slate-900">Catatan Kualitas Data</p>
              <Badge tone="warning">{qualityNotes.length} Peringatan Aktif</Badge>
            </div>
            <div className="space-y-2.5">
              {qualityNotes.length === 0 && <p className="text-slate-500">Tidak ada peringatan kualitas data.</p>}
              {qualityNotes.map((n, i) => (
                <div key={i} className="rounded-lg border border-[#F0CD78] bg-[#FFF6D6] p-3 text-[#7C3A08]">
                  <p className="font-bold">{n.title}</p>
                  <p className="mt-1 leading-relaxed">{n.text}</p>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-6">
          <p className="text-sm font-bold text-slate-900">Keterbatasan Penelitian</p>
          <p className="mb-2 text-xs text-slate-500">
            Batasan metodologis yang perlu diperhatikan analis TPID saat menginterpretasikan hasil klasterisasi dan
            peramalan.
          </p>
          <div>
            {LIMITATIONS.map((l, i) => (
              <Accordion key={l.judul} title={l.judul} bordered defaultOpen={i === 0}>
                {l.isi}
              </Accordion>
            ))}
          </div>
        </div>
      </Card>
    </section>
  );
}
