import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api, downloadFile } from "../api/client";
import {
  clusterColor,
  clusterRank,
  fmtNum,
  isModerate,
  isVolatile,
  monthLabel,
  monthShort,
} from "../components/format";
import { STANDARD_FORECAST_NOTE } from "../components/ReliabilityBadge";
import { Alert, Badge, Card, ClusterBadge, KpiCard, Loading, PageHeader } from "../components/ui";
import type {
  ClusterMember,
  ClustersResponse,
  DataQualityResponse,
  ForecastsResponse,
  Observation,
} from "../types";

const VOLATILE_COLORS = ["#C2410C", "#E5532D", "#F28C28"];
const SPECIAL_COLOR = "#D97706";
const STABLE_COLORS = ["#2F6F8F", "#2F6F8F", "#2F6F8F", "#0F766E"];

function listNames(names: string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")}, dan ${names[names.length - 1]}`;
}

function chipStyle(volatile: boolean, moderate: boolean, special: boolean, color: string, active: boolean) {
  if (!active) return undefined;
  if (volatile) return { borderColor: "#F6B7A4", backgroundColor: "#FFEDE9", color: "#9F3315" };
  if (moderate || special) return { borderColor: "#F0CD78", backgroundColor: "#FFF6D6", color: "#92400E" };
  if (color === "#0F766E") return { borderColor: "#99F0DF", backgroundColor: "#CCFBF1", color: "#0B5F59" };
  return { borderColor: "#BFE0F7", backgroundColor: "#E3F3FF", color: "#245873" };
}

function exportChartPng(containerId: string, filename: string) {
  const svg = document.querySelector(`#${containerId} svg`);
  if (!svg) return;
  const rect = svg.getBoundingClientRect();
  const w = Math.max(rect.width, 800);
  const h = Math.max(rect.height, 360);
  const serializer = new XMLSerializer();
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  clone.setAttribute("width", String(w));
  clone.setAttribute("height", String(h));
  const svgStr = serializer.serializeToString(clone);
  const blob = new Blob([svgStr], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const img = new Image();
  img.onload = () => {
    const canvas = document.createElement("canvas");
    canvas.width = w * 2;
    canvas.height = h * 2;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.scale(2, 2);
      ctx.drawImage(img, 0, 0, w, h);
      const a = document.createElement("a");
      a.download = filename;
      a.href = canvas.toDataURL("image/png");
      a.click();
    }
    URL.revokeObjectURL(url);
  };
  img.src = url;
}

function Sparkline({
  values,
  color,
  limit,
}: {
  values: number[];
  color: string;
  limit: number;
}) {
  const w = 240;
  const h = 44;
  if (values.length < 2) return <div style={{ height: h }} />;
  const pts = values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * w;
      const y = h / 2 - (v / limit) * (h / 2 - 4);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="h-11 w-full" aria-hidden="true">
      <line x1="0" y1={h / 2} x2={w} y2={h / 2} stroke="#E2E8F0" strokeWidth="1" strokeDasharray="3 3" />
      <polyline points={pts} fill="none" stroke={color} strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  );
}

export function HomePage() {
  const [clusters, setClusters] = useState<ClustersResponse | null>(null);
  const [forecasts, setForecasts] = useState<ForecastsResponse | null>(null);
  const [dq, setDq] = useState<DataQualityResponse | null>(null);
  const [obs, setObs] = useState<Observation[]>([]);
  const [loading, setLoading] = useState(true);
  const [noRun, setNoRun] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [hidden, setHidden] = useState<Set<string>>(new Set());

  useEffect(() => {
    let active = true;
    Promise.allSettled([
      api<ClustersResponse>("/clusters"),
      api<ForecastsResponse>("/forecasts"),
      api<DataQualityResponse>("/data-quality"),
      api<Observation[]>("/observations"),
    ]).then(([c, f, d, o]) => {
      if (!active) return;
      if (c.status === "fulfilled") setClusters(c.value);
      else setNoRun(true);
      if (f.status === "fulfilled") setForecasts(f.value);
      if (d.status === "fulfilled") setDq(d.value);
      if (o.status === "fulfilled" && Array.isArray(o.value)) setObs(o.value);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  const members: ClusterMember[] = useMemo(() => {
    const m = clusters?.anggota ?? [];
    // Volatil Tinggi -> Menengah -> Stabil, lalu urut simpangan baku menurun.
    return [...m].sort((a, b) => {
      const ra = clusterRank(a.label);
      const rb = clusterRank(b.label);
      if (ra !== rb) return ra - rb;
      return (b.fitur.std ?? 0) - (a.fitur.std ?? 0);
    });
  }, [clusters]);

  const series = useMemo(() => {
    const map = new Map<string, number[]>();
    obs.forEach((o) => {
      const arr = map.get(o.komoditas) ?? [];
      arr.push(o.mtm);
      map.set(o.komoditas, arr);
    });
    return map;
  }, [obs]);

  const globalLimit = useMemo(() => {
    let mx = 1;
    series.forEach((vals) => vals.forEach((v) => (mx = Math.max(mx, Math.abs(v)))));
    return mx;
  }, [series]);

  const colorOf = useMemo(() => {
    const map = new Map<string, string>();
    let vi = 0;
    let si = 0;
    members.forEach((m) => {
      if (isVolatile(m.label)) map.set(m.komoditas, VOLATILE_COLORS[vi++ % VOLATILE_COLORS.length]);
      else if (isModerate(m.label) || m.pengamatan_khusus) map.set(m.komoditas, SPECIAL_COLOR);
      else map.set(m.komoditas, STABLE_COLORS[si++ % STABLE_COLORS.length]);
    });
    return map;
  }, [members]);

  const chartData = useMemo(() => {
    const byMonth = new Map<string, Record<string, number | string>>();
    obs.forEach((o) => {
      const key = o.bulan.slice(0, 7);
      const row = byMonth.get(key) ?? { bulan: key };
      row[o.komoditas] = o.mtm;
      byMonth.set(key, row);
    });
    return Array.from(byMonth.values()).sort((a, b) => String(a.bulan).localeCompare(String(b.bulan)));
  }, [obs]);

  const lowCount = forecasts?.items.filter((i) => i.keandalan.rendah).length ?? 0;
  const watchItem = members.find((a) => a.pengamatan_khusus);
  const volatil = members.filter((a) => isVolatile(a.label));
  const menengah = members.filter((a) => isModerate(a.label));
  const stabil = members.filter((a) => !isVolatile(a.label) && !isModerate(a.label));
  const clusterSummary = [
    `${volatil.length} Volatil Tinggi`,
    ...(menengah.length > 0 ? [`${menengah.length} Menengah`] : []),
    `${stabil.length} Stabil`,
  ].join(" · ");
  const bestMetric = clusters?.metrik.find((m) => m.k === clusters.k_terbaik);
  const silhouette = bestMetric?.silhouette ?? 0;
  const silhouetteLabel = silhouette >= 0.5 ? "Kuat" : silhouette >= 0.25 ? "Sedang" : "Lemah";
  const periodAwal = dq?.ringkasan.periode_awal ?? null;
  const periodAkhir = dq?.ringkasan.periode_akhir ?? null;
  const rentang = periodAwal && periodAkhir ? `${monthLabel(periodAwal)} – ${monthLabel(periodAkhir)}` : "";

  function toggle(name: string) {
    setHidden((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  }

  async function onExportPdf() {
    if (!clusters) return;
    setExportError(null);
    try {
      await downloadFile(
        `/export/pdf?run_id=${clusters.run_id}`,
        `sipantau_ringkasan_run${clusters.run_id}.pdf`,
      );
    } catch (err) {
      setExportError(err instanceof Error ? err.message : "Gagal mengunduh PDF ringkasan.");
    }
  }

  return (
    <section className="space-y-6">
      <PageHeader
        title={`Pemantauan ${members.length || ""} Komoditas Strategis Kota Palu`.replace("  ", " ")}
        subtitle={`Evaluasi klaster volatilitas harga pangan dan proyeksi risiko inflasi daerah${rentang ? ` periode ${rentang}` : ""}.`}
        actions={
          clusters && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void onExportPdf()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                PDF
              </button>
              <button
                type="button"
                onClick={() => exportChartPng("ringkasan-mtm-chart", `panganpalu_inflasi_run${clusters.run_id}.png`)}
                className="inline-flex items-center gap-2 rounded-lg bg-[#0F766E] px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-[#0D5F59]"
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M12 3v12M7 10l5 5 5-5M5 21h14" />
                </svg>
                Ekspor PNG
              </button>
            </div>
          )
        }
      />

      {exportError && <Alert role="alert">{exportError}</Alert>}

      {loading && <Loading>Memuat ringkasan…</Loading>}

      {!loading && noRun && (
        <Alert>
          Belum ada hasil analisis tersimpan. Unggah data BPS di halaman{" "}
          <Link to="/data" className="font-semibold underline">
            Data & Kualitas Data
          </Link>{" "}
          lalu jalankan analisis.
        </Alert>
      )}

      {clusters && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard
              label="Komoditas Dipantau"
              value={`${members.length} Komoditas Dipantau`}
              sub="Pangan strategis Kota Palu"
            />
            <KpiCard
              label="Hasil Klasterisasi"
              value={`${clusters.k_terbaik} Klaster Terbentuk`}
              sub={clusterSummary}
            />
            <KpiCard
              label="Silhouette Coefficient"
              value={fmtNum(silhouette, 4)}
              valueBadge={<Badge tone={silhouette >= 0.5 ? "success" : "warning"}>{silhouetteLabel}</Badge>}
              sub="Validasi pemisahan klaster"
            />
            <KpiCard
              label="Periode Data"
              value={`${dq?.ringkasan.jumlah_bulan ?? "—"} Bulan`}
              sub={rentang || "—"}
            />
          </div>

          <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
            <Card
              title="Peta Kerentanan Komoditas"
              subtitle="Simpangan baku (σ) laju inflasi MtM dan status klaster tiap komoditas"
              className="!border-0 !bg-transparent !p-0 !shadow-none"
            >
              <div className="grid gap-3 sm:grid-cols-2">
                {members.map((m) => (
                  <div key={m.commodity_id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-slate-900">{m.komoditas}</p>
                        <p className="mt-0.5 text-xs text-slate-500">σ {fmtNum(m.fitur.std)}</p>
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        <ClusterBadge label={m.label} />
                        {m.pengamatan_khusus && <Badge tone="warning">Pengamatan Khusus</Badge>}
                      </div>
                    </div>
                    <div className="mt-3">
                      <Sparkline
                        values={series.get(m.komoditas) ?? []}
                        color={clusterColor(m.label)}
                        limit={globalLimit}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </Card>

            <div className="space-y-4">
              <Card
                title={
                  <span className="inline-flex items-center gap-2">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#0F766E" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <rect x="4" y="3" width="16" height="18" rx="2" />
                      <path d="M8 12l3 3 5-6" />
                    </svg>
                    Rekomendasi Prioritas TPID
                  </span>
                }
                subtitle="Tindak lanjut pengendalian inflasi daerah"
              >
                <div className="space-y-3 text-xs">
                  {volatil.length > 0 && (
                    <div className="rounded-lg border border-[#FFC2B2] bg-[#FFEDE9] p-3">
                      <p className="flex items-center gap-2 font-bold text-[#7F2A12]">
                        <span className="h-1.5 w-1.5 rounded-full bg-[#E5532D]" />
                        Pantau Intensif Klaster Volatil
                      </p>
                      <p className="mt-1.5 text-[#7F2A12]">
                        Prioritaskan operasi pasar dan pasokan antardaerah untuk{" "}
                        {listNames(volatil.map((v) => v.komoditas))}.
                      </p>
                    </div>
                  )}
                  {menengah.length > 0 && (
                    <div className="rounded-lg border border-[#F0CD78] bg-[#FFF6D6] p-3">
                      <p className="flex items-center gap-2 font-bold text-[#7C3A08]">
                        <span className="h-1.5 w-1.5 rounded-full bg-[#D97706]" />
                        Pantau Berkala Klaster Menengah
                      </p>
                      <p className="mt-1.5 text-[#7C3A08]">
                        Awasi pergerakan harga musiman dan kelancaran pasokan untuk{" "}
                        {listNames(menengah.map((m) => m.komoditas))}.
                      </p>
                    </div>
                  )}
                  {stabil.length > 0 && (
                    <div className="rounded-lg border border-[#BFE0F7] bg-[#E3F3FF] p-3">
                      <p className="flex items-center gap-2 font-bold text-[#245873]">
                        <span className="h-1.5 w-1.5 rounded-full bg-[#2F6F8F]" />
                        Pantau Rutin Klaster Stabil
                      </p>
                      <p className="mt-1.5 text-[#245873]">
                        Jaga kelancaran distribusi dan stok aman untuk{" "}
                        {listNames(stabil.filter((s) => !s.pengamatan_khusus || stabil.length === 1).map((s) => s.komoditas))}.
                      </p>
                    </div>
                  )}
                  {watchItem && (
                    <div className="rounded-lg border border-[#F0CD78] bg-[#FFF6D6] p-3">
                      <p className="flex items-center gap-2 font-bold text-[#7C3A08]">
                        <span className="h-1.5 w-1.5 rounded-full bg-[#D97706]" />
                        Pengamatan Khusus {watchItem.komoditas}
                      </p>
                      <p className="mt-1.5 text-[#7C3A08]">
                        {watchItem.komoditas} (σ {fmtNum(watchItem.fitur.std)}) berada paling dekat dengan batas
                        klaster (silhouette {fmtNum(watchItem.silhouette, 3)}); siapkan intervensi dini jika tren MtM
                        naik.
                      </p>
                    </div>
                  )}
                </div>
              </Card>
            </div>
          </div>

          <Card
            title={`Laju Inflasi MtM${rentang ? ` ${rentang.replace(" – ", "–")}` : ""}`}
            subtitle="Klik chip komoditas untuk menampilkan atau menyembunyikan garis inflasi bulanan (%)"
          >
            <div className="mb-4 flex flex-wrap gap-2">
              {members.map((m) => {
                const on = !hidden.has(m.komoditas);
                const color = colorOf.get(m.komoditas) ?? "#2F6F8F";
                return (
                  <button
                    key={m.commodity_id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggle(m.komoditas)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition ${
                      on ? "" : "border-slate-200 bg-slate-50 text-slate-400"
                    }`}
                    style={chipStyle(
                      isVolatile(m.label),
                      isModerate(m.label),
                      Boolean(m.pengamatan_khusus),
                      color,
                      on,
                    )}
                  >
                    <span className="h-1.5 w-1.5 rounded-full" style={{ background: on ? color : "#CBD5E1" }} />
                    {m.komoditas}
                  </button>
                );
              })}
            </div>
            <div id="ringkasan-mtm-chart" className="h-80 w-full" aria-label="Grafik laju inflasi MtM semua komoditas">
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <LineChart data={chartData} margin={{ top: 8, right: 12, left: -8, bottom: 0 }}>
                  <CartesianGrid stroke="#eef2f6" vertical={false} />
                  <XAxis
                    dataKey="bulan"
                    tick={{ fontSize: 11, fill: "#64748b" }}
                    tickFormatter={(v: string) => monthShort(`${v}-01`)}
                    minTickGap={40}
                    axisLine={{ stroke: "#cbd5e1" }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: "#64748b" }}
                    tickFormatter={(v: number) => `${v > 0 ? "+" : ""}${v}%`}
                    width={52}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    formatter={(v, n) => [`${fmtNum(Number(v))}%`, n]}
                    labelFormatter={(l) => monthLabel(`${l}-01`)}
                  />
                  {members.map((m) =>
                    hidden.has(m.komoditas) ? null : (
                      <Line
                        key={m.commodity_id}
                        type="linear"
                        dataKey={m.komoditas}
                        stroke={colorOf.get(m.komoditas)}
                        strokeWidth={isVolatile(m.label) ? 1.6 : 1.4}
                        dot={false}
                        isAnimationActive={false}
                      />
                    ),
                  )}
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <div className="grid gap-5 md:grid-cols-2">
            <Card title="Status Keandalan Proyeksi">
              {forecasts ? (
                <p className="text-xs text-slate-600">
                  <strong className="text-slate-800">
                    {lowCount} dari {forecasts.items.length} komoditas
                  </strong>{" "}
                  berstatus keandalan rendah (interval kepercayaan 95% mencakup nol atau MAE model tidak lebih baik
                  dari baseline).
                </p>
              ) : (
                <p className="text-xs text-slate-500">Belum ada proyeksi.</p>
              )}
              <p className="mt-2 rounded-lg bg-slate-50 p-2.5 text-xs text-slate-600">
                {forecasts?.catatan ?? STANDARD_FORECAST_NOTE}
              </p>
              <Link to="/proyeksi" className="mt-2 inline-block text-xs font-semibold text-[#0F766E]">
                Lihat detail proyeksi →
              </Link>
            </Card>

            <Card title="Peringatan Kualitas Data">
              {dq ? (
                <p className="text-xs text-slate-600">
                  Tercatat <strong className="text-slate-800">{dq.ringkasan.jumlah_observasi} observasi</strong> (
                  {dq.ringkasan.jumlah_bulan} bulan) dengan{" "}
                  <strong className="text-[#B45309]">{dq.ringkasan.jumlah_flag} flag kualitas data</strong> yang
                  ditandai tanpa dihapus.
                </p>
              ) : (
                <p className="text-xs text-slate-500">Data kualitas belum termuat.</p>
              )}
              <div className="mt-2 flex gap-4 text-xs font-semibold text-[#0F766E]">
                <Link to="/data">Tinjau kualitas data →</Link>
                <Link to="/keterbatasan">Catatan keterbatasan →</Link>
              </div>
            </Card>
          </div>
        </>
      )}
    </section>
  );
}
