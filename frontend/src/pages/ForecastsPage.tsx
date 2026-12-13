import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../api/client";
import { fmtNum, fmtSigned, monthLabel } from "../components/format";
import { ForecastChart } from "../components/ForecastChart";
import { Alert, Badge, Card, ClusterBadge, ErrorNote, Loading, PageHeader } from "../components/ui";
import type { ClustersResponse, ForecastItem, ForecastsResponse, Observation } from "../types";

const SUB = ["₁", "₂", "₃", "₄", "₅"];

function parseOrder(orde: string): [number, number, number] {
  const m = orde.match(/\d+/g)?.map(Number) ?? [];
  return [m[0] ?? 0, m[1] ?? 0, m[2] ?? 0];
}

function paramRows(item: ForecastItem): { label: string; value: string }[] {
  const [p, , q] = parseOrder(item.orde);
  const params = (item.diagnostik.parameter ?? {}) as Record<string, number>;
  const get = (k: string) => (typeof params[k] === "number" ? fmtNum(params[k], 4) : "—");
  const rows = [{ label: "Konstanta (μ)", value: get("const") }];
  for (let i = 1; i <= p; i++) rows.push({ label: `AR (φ${SUB[i - 1] ?? i})`, value: get(`ar.L${i}`) });
  for (let i = 1; i <= q; i++) rows.push({ label: `MA (θ${SUB[i - 1] ?? i})`, value: get(`ma.L${i}`) });
  const aic = typeof item.diagnostik.aicc === "number" ? item.diagnostik.aicc : item.diagnostik.aic;
  const aicLabel = typeof item.diagnostik.aicc === "number" ? "AICc / BIC" : "AIC / BIC";
  const bic = item.diagnostik.bic;
  rows.push({
    label: aicLabel,
    value: typeof aic === "number" && typeof bic === "number" ? `${fmtNum(aic, 1)} / ${fmtNum(bic, 1)}` : "—",
  });
  return rows;
}

export function ForecastsPage() {
  const [params] = useSearchParams();
  const runId = params.get("run_id");
  const [data, setData] = useState<ForecastsResponse | null>(null);
  const [clusters, setClusters] = useState<ClustersResponse | null>(null);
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
    api<ClustersResponse>(`/clusters${qs}`)
      .then((c) => {
        if (active && Array.isArray(c?.anggota)) setClusters(c);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [runId]);

  const periodeAwal = data?.periode_awal ?? null;
  const periodeAkhir = data?.periode_akhir ?? null;

  useEffect(() => {
    if (selectedId === null || !data) return;
    let active = true;
    const q = new URLSearchParams({ commodity_id: String(selectedId) });
    if (periodeAwal) q.set("start_bulan", periodeAwal);
    if (periodeAkhir) q.set("end_bulan", periodeAkhir);
    api<Observation[]>(`/observations?${q.toString()}`)
      .then((rows) => {
        if (active) setObs(Array.isArray(rows) ? rows : []);
      })
      .catch(() => {
        if (active) setObs([]);
      });
    return () => {
      active = false;
    };
  }, [selectedId, data, periodeAwal, periodeAkhir]);

  const months = useMemo(() => data?.items[0]?.titik.map((t) => t.bulan) ?? [], [data]);

  if (error) return <ErrorNote title="Proyeksi Inflasi" message={error} />;
  if (!data) return <Loading>Memuat proyeksi…</Loading>;

  const activeItem = data.items.find((i) => i.commodity_id === selectedId) ?? data.items[0];
  const clusterLabel = clusters?.anggota.find((a) => a.commodity_id === activeItem?.commodity_id)?.label;
  const coverZero = data.items.filter((i) => i.titik.some((t) => t.ci_low <= 0 && t.ci_high >= 0));
  const allCover = coverZero.length === data.items.length && data.items.length > 0;
  const rangeText =
    months.length > 0 ? ` (${monthLabel(months[0])} – ${monthLabel(months[months.length - 1])})` : "";
  const diag = activeItem?.diagnostik ?? {};
  const ljung = typeof diag.ljung_p === "number" ? diag.ljung_p : null;
  const jb = typeof diag.jarque_bera_p === "number" ? diag.jarque_bera_p : null;

  return (
    <section className="space-y-6">
      <PageHeader
        title={`Proyeksi Inflasi ${months.length || 6} Bulan${rangeText}`}
        subtitle="Model runtun waktu ARIMA(p,d,q) berbasis laju inflasi MtM bulanan."
        actions={
          activeItem && (
            <>
              <label className="relative">
                <span className="sr-only">Pilih komoditas</span>
                <select
                  aria-label="Pilih komoditas"
                  value={activeItem.commodity_id}
                  onChange={(e) => setSelectedId(Number(e.target.value))}
                  className="min-w-40 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800"
                >
                  {data.items.map((i) => (
                    <option key={i.commodity_id} value={i.commodity_id}>
                      {i.komoditas}
                    </option>
                  ))}
                </select>
              </label>
              {clusterLabel && <ClusterBadge label={clusterLabel} />}
            </>
          )
        }
      />

      <Alert>
        {allCover
          ? "Interval kepercayaan 95% mencakup nilai nol pada seluruh komoditas. "
          : coverZero.length > 0
            ? `Interval kepercayaan 95% mencakup nilai nol pada ${coverZero.length} dari ${data.items.length} komoditas. `
            : ""}
        Baca sebagai indikasi arah, bukan angka pasti.
      </Alert>

      {activeItem && (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="min-w-0 space-y-5">
            <ForecastChart item={activeItem} observations={obs} catatan={data.catatan} />

            <Card
              title="Tabel Peramalan 6 Bulan & Lebar IK 95%"
              subtitle="Nilai titik tengah peramalan MtM (%) dengan rentang ketidakpastian IK 95% (arahkan kursor pada angka)"
            >
              <div className="-mx-5 -mb-5 overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-sm">
                  <thead>
                    <tr>
                      <th className="px-5 py-3">Komoditas</th>
                      {months.map((m) => (
                        <th key={m} className="px-3 py-3 text-right">
                          {monthLabel(m)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data.items.map((it) => {
                      const sel = it.commodity_id === activeItem.commodity_id;
                      return (
                        <tr
                          key={it.commodity_id}
                          onClick={() => setSelectedId(it.commodity_id)}
                          className={`cursor-pointer ${sel ? "bg-[#EFFCF9]" : "hover:bg-slate-50"}`}
                        >
                          <td className="px-5 py-3.5 font-bold text-slate-900">{it.komoditas}</td>
                          {it.titik.map((t) => (
                            <td
                              key={t.bulan}
                              title={`IK 95%: ${fmtNum(t.ci_low)}% s.d. ${fmtNum(t.ci_high)}% (lebar ${fmtNum(t.ci_high - t.ci_low)} poin)`}
                              className={`px-3 py-3.5 text-right ${sel ? "font-semibold text-slate-900" : "text-slate-700"}`}
                            >
                              {fmtSigned(t.nilai)}%
                            </td>
                          ))}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>

          <Card title="Detail Model" className="lg:sticky lg:top-24">
            <div className="-mt-2 flex items-start justify-between gap-2">
              <p className="text-xs text-slate-500">
                Spesifikasi ARIMA:
                <br />
                {activeItem.komoditas}
              </p>
              <Badge tone="success">ARIMA{activeItem.orde}</Badge>
            </div>

            <div className="mt-4 border-t border-slate-200 pt-4">
              <p className="mb-2 text-xs font-semibold text-slate-800">Parameter Estimasi</p>
              <dl className="divide-y divide-slate-200 overflow-hidden rounded-lg border border-slate-200 bg-slate-50 text-xs">
                {paramRows(activeItem).map((r) => (
                  <div key={r.label} className="flex items-center justify-between px-3 py-2.5">
                    <dt className="text-slate-600">{r.label}</dt>
                    <dd className="font-bold tabular-nums text-slate-900">{r.value}</dd>
                  </div>
                ))}
              </dl>
            </div>

            <div className="mt-4 border-t border-slate-200 pt-4">
              <p className="mb-2 text-xs font-semibold text-slate-800">Uji Diagnostik Residual</p>
              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
                  <div>
                    <p className="font-bold text-slate-900">Ljung-Box (Q)</p>
                    <p className="text-slate-500">p-value (lag 10): {fmtNum(ljung, 4)}</p>
                  </div>
                  {ljung !== null && (
                    <Badge tone={ljung > 0.05 ? "success" : "volatile"}>
                      {ljung > 0.05 ? "White Noise ✓" : "Autokorelasi ✗"}
                    </Badge>
                  )}
                </div>
                <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
                  <div>
                    <p className="font-bold text-slate-900">Jarque-Bera</p>
                    <p className="text-slate-500">p-value: {fmtNum(jb, 4)}</p>
                  </div>
                  {jb !== null && (
                    <Badge tone={jb > 0.05 ? "success" : "volatile"}>{jb > 0.05 ? "Normal ✓" : "Normal ✗"}</Badge>
                  )}
                </div>
              </div>
              {Boolean(diag.ma_batas_keterbalikan) && (
                <p className="mt-2 rounded-lg bg-[#FFF6D6] p-2.5 text-xs text-[#7C3A08]">
                  Catatan diagnostik: akar komponen MA berada di dekat batas keterbalikan.
                </p>
              )}
              {jb !== null && jb < 0.05 && (
                <p className="mt-2 rounded-lg bg-[#FFF6D6] p-2.5 text-xs text-[#7C3A08]">
                  Catatan kehati-hatian: residual menyimpang dari distribusi normal (Jarque-Bera p &lt; 0,05);
                  lebar interval 95% perlu ditafsirkan hati-hati.
                </p>
              )}
            </div>

            <div className="mt-4 border-t border-slate-200 pt-4">
              <p className="mb-2 text-xs font-semibold text-slate-800">Perbandingan MAE (poin persen)</p>
              <dl className="space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <dt className="text-slate-600">Model ARIMA{activeItem.orde}</dt>
                  <dd className="font-semibold">{fmtNum(activeItem.mae_model)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-600">Pembanding rata-rata</dt>
                  <dd className="font-semibold">{fmtNum(activeItem.mae_rata_rata)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-600">Pembanding nol</dt>
                  <dd className="font-semibold">{fmtNum(activeItem.mae_nol)}</dd>
                </div>
              </dl>
            </div>
          </Card>
        </div>
      )}
    </section>
  );
}
