import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "../api/client";
import { useAuth } from "../components/useAuth";
import { ForecastChart } from "../components/ForecastChart";
import { STANDARD_FORECAST_NOTE } from "../components/ReliabilityBadge";
import { SultengMap } from "../components/SultengMap";
import type { Observation, PublicOverview } from "../types";

function fmt(v: number | null | undefined): string {
  return v === null || v === undefined ? "—" : v.toFixed(2).replace(".", ",");
}

export function PublicPage() {
  const { user } = useAuth();
  const [data, setData] = useState<PublicOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedCommodityId, setSelectedCommodityId] = useState<number | null>(null);
  const [selectedMonth, setSelectedMonth] = useState<string>("");

  useEffect(() => {
    let active = true;
    api<PublicOverview>("/public/overview")
      .then((res) => {
        if (!active) return;
        setData(res);
        setSelectedCommodityId((prev) => prev ?? res.komoditas[0]?.id ?? null);
        const months = Array.from(new Set(res.observasi.map((o) => o.bulan.slice(0, 7)))).sort();
        setSelectedMonth((prev) => prev || (months[months.length - 1] ?? ""));
        setError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Gagal memuat data pemantauan publik.");
      });
    return () => {
      active = false;
    };
  }, []);

  const months = useMemo(() => {
    if (!data) return [];
    return Array.from(new Set(data.observasi.map((o) => o.bulan.slice(0, 7)))).sort();
  }, [data]);

  const activeMonth = selectedMonth || months[months.length - 1] || "";
  const prevMonth = useMemo(() => {
    const idx = months.indexOf(activeMonth);
    return idx > 0 ? months[idx - 1] : "";
  }, [months, activeMonth]);

  const activeCommodity =
    data?.komoditas.find((c) => c.id === selectedCommodityId) ?? data?.komoditas[0] ?? null;

  const clusterByCom = useMemo(() => {
    const m = new Map<number, PublicOverview["klaster"][number]>();
    data?.klaster.forEach((c) => m.set(c.commodity_id, c));
    return m;
  }, [data]);

  const obsByComMonth = useMemo(() => {
    const m = new Map<string, PublicOverview["observasi"][number]>();
    data?.observasi.forEach((o) => m.set(`${o.commodity_id}|${o.bulan.slice(0, 7)}`, o));
    return m;
  }, [data]);

  const activeObs = activeCommodity
    ? obsByComMonth.get(`${activeCommodity.id}|${activeMonth}`) ?? null
    : null;

  const activeCluster = activeCommodity ? clusterByCom.get(activeCommodity.id) ?? null : null;
  const activeForecast =
    activeCommodity && data
      ? data.proyeksi.find((p) => p.commodity_id === activeCommodity.id) ?? null
      : null;

  const seriesForActive: Observation[] = useMemo(() => {
    if (!data || !activeCommodity) return [];
    return data.observasi
      .filter((o) => o.commodity_id === activeCommodity.id)
      .map((o, idx) => ({
        id: idx,
        komoditas: o.komoditas,
        bulan: o.bulan,
        ihk: o.ihk,
        mtm: o.mtm,
        ytd: null,
        yoy: null,
        andil: null,
        jumlah_flag: 0,
      }));
  }, [data, activeCommodity]);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800">
      {/* Header publik bersih ala SP2KP */}
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div>
            <p className="text-lg font-bold text-emerald-800">SIPANTAU-Palu</p>
            <p className="text-xs text-slate-600">
              Sistem Informasi Pemantauan Kerentanan & Proyeksi Harga Pangan — TPID Kota Palu
            </p>
          </div>
          <div className="flex items-center gap-4 text-sm">
            <span className="font-semibold text-emerald-800">Beranda Publik</span>
            <Link to="/keterbatasan-publik" className="text-slate-600 hover:text-emerald-800">
              Catatan Keterbatasan
            </Link>
            {user ? (
              <Link
                to="/panel"
                className="rounded-md bg-emerald-700 px-3 py-1.5 font-medium text-white hover:bg-emerald-600"
              >
                Panel TPID ({user.username})
              </Link>
            ) : (
              <Link
                to="/masuk"
                className="rounded-md border border-emerald-700 px-3 py-1.5 font-medium text-emerald-800 hover:bg-emerald-50"
              >
                Masuk
              </Link>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6">
        {error && (
          <p role="alert" className="rounded bg-red-50 p-3 text-sm text-red-700">
            {error}
          </p>
        )}

        {!data && !error && <p className="text-sm text-slate-500">Memuat data pemantauan…</p>}

        {data && (
          <div className="grid gap-6 lg:grid-cols-12">
            {/* Kolom Kiri: Peta Sulawesi Tengah (sorotan Kota Palu) + Grafik */}
            <div className="space-y-6 lg:col-span-7">
              <div className="space-y-3 rounded-lg bg-white p-4 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h1 className="text-sm font-bold uppercase tracking-wide text-slate-800">
                      Peta Pemantauan Inflasi Pangan — Sulawesi Tengah
                    </h1>
                    <p className="text-xs text-slate-500">
                      Cakupan data aktif: <strong>Kota Palu</strong> (sumber BPS Kota Palu)
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <select
                      aria-label="Pilih komoditas peta"
                      value={activeCommodity?.id ?? ""}
                      onChange={(e) => setSelectedCommodityId(Number(e.target.value))}
                      className="rounded border border-slate-300 bg-white px-2.5 py-1 text-sm"
                    >
                      {data.komoditas.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.nama}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Pilih bulan pemantauan"
                      value={activeMonth}
                      onChange={(e) => setSelectedMonth(e.target.value)}
                      className="rounded border border-slate-300 bg-white px-2.5 py-1 text-sm"
                      disabled={months.length === 0}
                    >
                      {months.length === 0 && <option value="">Belum ada data</option>}
                      {[...months].reverse().map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <SultengMap
                  komoditas={activeCommodity?.nama ?? ""}
                  bulan={activeMonth}
                  mtm={activeObs?.mtm ?? null}
                  ihk={activeObs?.ihk ?? null}
                  klaster={activeCluster?.label ?? null}
                />
              </div>

              {/* Grafik perkembangan & proyeksi */}
              {activeForecast ? (
                <ForecastChart
                  item={activeForecast}
                  observations={seriesForActive}
                  catatan={data.catatan}
                />
              ) : (
                <div className="space-y-3 rounded-lg bg-white p-4 shadow-sm">
                  <h2 className="text-base font-semibold">
                    Perkembangan MtM (%) — {activeCommodity?.nama ?? ""}
                  </h2>
                  {seriesForActive.length > 0 ? (
                    <div className="h-64 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart
                          data={seriesForActive.map((o) => ({
                            bulan: o.bulan.slice(0, 7),
                            mtm: o.mtm,
                          }))}
                        >
                          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                          <XAxis dataKey="bulan" tick={{ fontSize: 11 }} minTickGap={18} />
                          <YAxis tick={{ fontSize: 11 }} unit="%" />
                          <Tooltip />
                          <ReferenceLine y={0} stroke="#64748b" strokeDasharray="4 4" />
                          <Line
                            type="monotone"
                            dataKey="mtm"
                            name="MtM (%)"
                            stroke="#0f766e"
                            dot={false}
                            strokeWidth={2}
                            isAnimationActive={false}
                          />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  ) : (
                    <p className="text-sm text-slate-500">Belum ada data observasi.</p>
                  )}
                  <p className="rounded border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
                    {data.catatan || STANDARD_FORECAST_NOTE}
                  </p>
                </div>
              )}
            </div>

            {/* Kolom Kanan: Tabel 8 Komoditas ala SP2KP */}
            <div className="space-y-4 lg:col-span-5">
              <div className="rounded-lg bg-white p-4 shadow-sm">
                <div className="mb-3 flex items-center justify-between">
                  <div>
                    <span className="inline-block rounded bg-emerald-700 px-2.5 py-1 text-xs font-semibold text-white">
                      8 KOMODITAS PANGAN KOTA PALU
                    </span>
                    <p className="mt-1 text-xs text-slate-500">
                      Klik baris komoditas untuk melihat peta dan grafiknya.
                    </p>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b bg-slate-50 text-xs uppercase text-slate-600">
                      <tr>
                        <th className="px-2 py-2">Komoditas</th>
                        <th className="px-2 py-2 text-right">{prevMonth || "Bulan lalu"}</th>
                        <th className="px-2 py-2 text-right">{activeMonth || "Bulan ini"}</th>
                        <th className="px-2 py-2 text-right">MtM (%)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {data.komoditas.map((c) => {
                        const curr = obsByComMonth.get(`${c.id}|${activeMonth}`);
                        const prev = prevMonth ? obsByComMonth.get(`${c.id}|${prevMonth}`) : undefined;
                        const cl = clusterByCom.get(c.id);
                        const selected = c.id === activeCommodity?.id;
                        const mtmVal = curr?.mtm ?? null;
                        const arrow =
                          mtmVal === null ? "" : mtmVal > 0 ? "↑" : mtmVal < 0 ? "↓" : "=";
                        const colorCls =
                          mtmVal === null
                            ? "text-slate-400"
                            : mtmVal > 0
                              ? "text-red-600"
                              : mtmVal < 0
                                ? "text-emerald-700"
                                : "text-slate-600";
                        return (
                          <tr
                            key={c.id}
                            onClick={() => setSelectedCommodityId(c.id)}
                            className={`cursor-pointer hover:bg-emerald-50/60 ${
                              selected ? "bg-emerald-50" : ""
                            }`}
                          >
                            <td className="px-2 py-2">
                              <p className="font-medium text-slate-900">{c.nama}</p>
                              {cl && (
                                <span
                                  className={`mt-0.5 inline-block rounded px-1.5 py-0.5 text-[10px] font-medium ${
                                    cl.label === "Volatil Tinggi"
                                      ? "bg-red-100 text-red-800"
                                      : "bg-emerald-100 text-emerald-800"
                                  }`}
                                >
                                  {cl.label}
                                </span>
                              )}
                              {cl?.pengamatan_khusus && (
                                <span className="ml-1 inline-block rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-900">
                                  Pengamatan Khusus
                                </span>
                              )}
                            </td>
                            <td className="px-2 py-2 text-right text-xs text-slate-600">
                              {prev ? `IHK ${fmt(prev.ihk)}` : "—"}
                            </td>
                            <td className="px-2 py-2 text-right text-xs font-medium text-slate-800">
                              {curr ? `IHK ${fmt(curr.ihk)}` : "—"}
                            </td>
                            <td className={`whitespace-nowrap px-2 py-2 text-right text-xs font-semibold ${colorCls}`}>
                              {arrow} {fmt(mtmVal)}%
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="mt-4 space-y-1.5 border-t border-slate-200 pt-3 text-xs text-slate-600">
                  <p>
                    * Sumber: BPS Kota Palu (kolom MtM publikasi BPS dipakai apa adanya; tidak
                    dihitung ulang dari IHK).
                  </p>
                  <p>
                    * Tercatat <strong>{data.jumlah_flag} flag kualitas data</strong> (termasuk
                    penyesuaian tahun dasar IHK Jan 2024) yang ditandai tanpa dihapus.
                  </p>
                  <p className="text-amber-900">* {data.catatan || STANDARD_FORECAST_NOTE}</p>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
