import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  LabelList,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "../api/client";
import { clusterColor, clusterRank, fmtNum, isVolatile } from "../components/format";
import { Alert, Badge, Card, ClusterBadge, ErrorNote, Loading, PageHeader } from "../components/ui";
import type { ClusterMember, ClustersResponse } from "../types";

interface Centroid {
  label: string;
  pc1: number;
  pc2: number;
}

function CentroidShape(props: { cx?: number; cy?: number; payload?: Centroid }) {
  const { cx = 0, cy = 0, payload } = props;
  const label = payload?.label ?? "";
  const vol = isVolatile(label);
  const color = clusterColor(label);
  return (
    <g>
      <circle
        cx={cx}
        cy={cy}
        r={vol ? 58 : 66}
        fill={color}
        fillOpacity={0.07}
        stroke={color}
        strokeOpacity={0.32}
        strokeWidth={1}
        strokeDasharray="4 3"
      />
      <path
        d={`M${cx - 5} ${cy - 5}L${cx + 5} ${cy + 5}M${cx + 5} ${cy - 5}L${cx - 5} ${cy + 5}`}
        stroke={color}
        strokeWidth={2.2}
        strokeLinecap="round"
      />
    </g>
  );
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

  const sorted: ClusterMember[] = useMemo(() => {
    if (!data) return [];
    return [...data.anggota].sort((a, b) => {
      const ra = clusterRank(a.label);
      const rb = clusterRank(b.label);
      return ra !== rb ? ra - rb : (b.fitur.std ?? 0) - (a.fitur.std ?? 0);
    });
  }, [data]);

  const centroids: Centroid[] = useMemo(() => {
    if (!data) return [];
    const groups = Array.from(new Set(data.anggota.map((a) => a.label)));
    return groups.map((label) => {
      const m = data.anggota.filter((a) => a.label === label && a.pc1 !== null && a.pc2 !== null);
      return {
        label,
        pc1: m.reduce((s, a) => s + (a.pc1 ?? 0), 0) / Math.max(m.length, 1),
        pc2: m.reduce((s, a) => s + (a.pc2 ?? 0), 0) / Math.max(m.length, 1),
      };
    });
  }, [data]);

  if (error) return <ErrorNote title="Segmentasi Volatilitas Komoditas Pangan" message={error} />;
  if (!data) return <Loading>Memuat hasil klasterisasi…</Loading>;

  const groups = Array.from(new Set(data.anggota.map((a) => a.label)));
  const pc1Pct = fmtNum((data.pca_variance[0] ?? 0) * 100, 1);
  const pc2Pct = fmtNum((data.pca_variance[1] ?? 0) * 100, 1);
  const kMax = Math.max(...data.metrik.map((m) => m.k));
  const kMin = Math.min(...data.metrik.map((m) => m.k));
  const barData = data.metrik.map((m) => ({
    name: m.k === data.k_terbaik ? `K = ${m.k} (Terpilih)` : `K = ${m.k}`,
    k: m.k,
    silhouette: Number(m.silhouette.toFixed(4)),
  }));

  return (
    <section className="space-y-6">
      <PageHeader
        title={`Segmentasi Volatilitas ${data.anggota.length} Komoditas Pangan`}
        subtitle="Pengelompokan berbasis fitur statistik inflasi MtM dengan reduksi dimensi PCA dan validasi Silhouette."
      />

      <div className="grid items-stretch gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <Card
          title="Proyeksi Klaster (PCA)"
          subtitle={`PC1 (${pc1Pct}% varians) vs PC2 (${pc2Pct}% varians)`}
        >
          <div className="h-72 w-full" aria-label="Proyeksi klaster PCA">
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <ScatterChart margin={{ top: 10, right: 24, bottom: 18, left: 0 }}>
                <CartesianGrid stroke="#eef2f6" />
                <ReferenceLine x={0} stroke="#cbd5e1" strokeDasharray="3 3" />
                <ReferenceLine y={0} stroke="#cbd5e1" strokeDasharray="3 3" />
                <XAxis
                  type="number"
                  dataKey="pc1"
                  name="PC1"
                  tick={{ fontSize: 10, fill: "#64748b" }}
                  tickFormatter={(v: number) => fmtNum(v, 1)}
                  label={{ value: `PC1 (${pc1Pct}% varians)`, position: "insideBottom", offset: -10, fontSize: 10, fill: "#64748b" }}
                />
                <YAxis
                  type="number"
                  dataKey="pc2"
                  name="PC2"
                  tick={{ fontSize: 10, fill: "#64748b" }}
                  tickFormatter={(v: number) => fmtNum(v, 1)}
                  label={{ value: `PC2 (${pc2Pct}% varians)`, angle: -90, position: "insideLeft", fontSize: 10, fill: "#64748b" }}
                />
                <Tooltip
                  cursor={{ strokeDasharray: "3 3" }}
                  formatter={(v) => fmtNum(Number(v))}
                  labelFormatter={(_, payload) =>
                    (payload?.[0]?.payload as { komoditas?: string } | undefined)?.komoditas ?? ""
                  }
                />
                {groups.map((label) => (
                  <Scatter
                    key={label}
                    name={label}
                    data={data.anggota.filter((a) => a.label === label)}
                    fill={clusterColor(label)}
                    isAnimationActive={false}
                  >
                    <LabelList dataKey="komoditas" position="top" fontSize={9} fontWeight={600} fill="#1e293b" />
                  </Scatter>
                ))}
                <Scatter
                  name="Centroid Klaster"
                  data={centroids}
                  shape={(p: unknown) => <CentroidShape {...(p as { cx?: number; cy?: number; payload?: Centroid })} />}
                  isAnimationActive={false}
                  legendType="none"
                />
              </ScatterChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-slate-200 pt-3 text-xs text-slate-600">
            {groups.map((label) => (
              <span key={label} className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full" style={{ background: clusterColor(label) }} />
                {label} ({data.anggota.filter((a) => a.label === label).length})
              </span>
            ))}
            <span className="inline-flex items-center gap-1.5">
              <span className="text-[13px] font-bold leading-none text-slate-500">×</span> Centroid Klaster
            </span>
          </div>
        </Card>

        <Card
          title="Statistik Deskriptif & Silhouette per Komoditas"
          subtitle="Metrik laju inflasi MtM (%) periode data"
        >
          <div className="-mx-1 overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="sticky top-0">
                <tr>
                  <th className="rounded-l-lg px-3 py-2.5">Komoditas</th>
                  <th className="px-3 py-2.5">Klaster</th>
                  <th className="px-3 py-2.5 text-right">Simp. Baku</th>
                  <th className="px-3 py-2.5 text-right">Rentang</th>
                  <th className="px-3 py-2.5 text-right">Rata-rata</th>
                  <th className="px-3 py-2.5 text-right">Maks</th>
                  <th className="px-3 py-2.5 text-right">Min</th>
                  <th className="rounded-r-lg px-3 py-2.5 text-right">Silhouette</th>
                </tr>
              </thead>
              <tbody>
                {sorted.map((a) => (
                  <tr key={a.commodity_id}>
                    <td className="px-3 py-3 font-bold text-slate-900">{a.komoditas}</td>
                    <td className="px-3 py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <ClusterBadge label={a.label} />
                        {a.pengamatan_khusus && <Badge tone="warning">Pengamatan Khusus</Badge>}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-right">{fmtNum(a.fitur.std)}</td>
                    <td className="px-3 py-3 text-right">{fmtNum(a.fitur.rentang)}</td>
                    <td className="px-3 py-3 text-right">{fmtNum(a.fitur.rata_rata)}</td>
                    <td className={`px-3 py-3 text-right ${isVolatile(a.label) ? "font-semibold text-[#C8421F]" : ""}`}>
                      {fmtNum(a.fitur.maks)}
                    </td>
                    <td className="px-3 py-3 text-right">{fmtNum(a.fitur.min)}</td>
                    <td className="px-3 py-3 text-right">{fmtNum(a.silhouette, 3)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      <Card
        title={
          <span className="inline-flex items-center gap-2">
            Pemilihan Jumlah Klaster (K)
            <Badge tone="success">K = {data.k_terbaik} Terpilih</Badge>
          </span>
        }
        subtitle={`Perbandingan statis Silhouette Coefficient, Sum of Squared Errors (SSE), Davies-Bouldin Index (DBI), dan ukuran klaster untuk K = ${kMin} sampai K = ${kMax}`}
      >
        {data.peringatan.length > 0 && (
          <div className="mb-5">
            <Alert>
              <p className="font-medium">
                {data.peringatan.length === 1
                  ? data.peringatan[0]
                  : `K ≥ 3 menghasilkan klaster beranggota tunggal pada ${data.anggota.length} objek.`}
              </p>
              {data.peringatan.length > 1 && (
                <ul className="mt-1 list-disc pl-5 text-xs">
                  {data.peringatan.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              )}
            </Alert>
          </div>
        )}

        <div className="grid items-center gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <div className="h-56 w-full" aria-label="Silhouette per jumlah klaster">
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <ComposedChart data={barData} margin={{ top: 18, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid stroke="#eef2f6" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 10, fill: "#334155", fontWeight: 600 }} axisLine={{ stroke: "#cbd5e1" }} tickLine={false} />
                <YAxis tick={{ fontSize: 10, fill: "#64748b" }} domain={[0, "auto"]} tickFormatter={(v: number) => fmtNum(v)} axisLine={false} tickLine={false} />
                <Tooltip formatter={(v) => fmtNum(Number(v), 4)} />
                <Bar dataKey="silhouette" name="Silhouette" barSize={34} radius={[4, 4, 0, 0]} isAnimationActive={false}>
                  {barData.map((d) => (
                    <Cell key={d.k} fill={d.k === data.k_terbaik ? "#0F766E" : "#CBD5E1"} />
                  ))}
                  <LabelList dataKey="silhouette" position="top" fontSize={10} fontWeight={700} formatter={(v: unknown) => fmtNum(Number(v), 4)} />
                </Bar>
                <Line type="monotone" dataKey="silhouette" stroke="#0F766E" strokeDasharray="4 3" dot={{ r: 3, fill: "#0F766E" }} isAnimationActive={false} legendType="none" />
              </ComposedChart>
            </ResponsiveContainer>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-sm">
              <thead>
                <tr>
                  <th className="rounded-l-lg px-3 py-2.5">K</th>
                  <th className="px-3 py-2.5 text-right">Silhouette Coefficient</th>
                  <th className="px-3 py-2.5 text-right">SSE</th>
                  <th className="px-3 py-2.5 text-right">DBI</th>
                  <th className="px-3 py-2.5">Ukuran Klaster</th>
                  <th className="rounded-r-lg px-3 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody>
                {data.metrik.map((m) => {
                  const chosen = m.k === data.k_terbaik;
                  const singleton = m.ukuran.some((u) => u === 1);
                  return (
                    <tr key={m.k} className={chosen ? "bg-[#EFFCF9]" : ""}>
                      <td className="px-3 py-3 font-bold text-slate-900">K = {m.k}</td>
                      <td className={`px-3 py-3 text-right ${chosen ? "font-bold" : ""}`}>{fmtNum(m.silhouette, 4)}</td>
                      <td className="px-3 py-3 text-right">{fmtNum(m.sse, 4)}</td>
                      <td className="px-3 py-3 text-right">{fmtNum(m.dbi, 4)}</td>
                      <td className="px-3 py-3 font-medium text-[#2F6F8F]">{m.ukuran.join(", ")}</td>
                      <td className="px-3 py-3">
                        {chosen ? (
                          <Badge tone="success">Terpilih</Badge>
                        ) : singleton ? (
                          <Badge tone="warning">Singleton</Badge>
                        ) : (
                          <Badge tone="neutral">Alternatif</Badge>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </Card>
    </section>
  );
}
