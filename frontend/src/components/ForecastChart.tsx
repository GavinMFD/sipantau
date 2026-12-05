import {
  Area,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { ForecastItem, Observation } from "../types";
import { ReliabilityBadge, STANDARD_FORECAST_NOTE } from "./ReliabilityBadge";

interface ChartRow {
  bulan: string;
  aktual?: number;
  proyeksi?: number;
  ik95?: [number, number];
}

function fmtPct(v: number): string {
  return `${v.toFixed(2).replace(".", ",")}%`;
}

export function ForecastChart({
  item,
  observations,
  catatan = STANDARD_FORECAST_NOTE,
}: {
  item: ForecastItem;
  observations: Observation[];
  catatan?: string;
}) {
  const actualRows: ChartRow[] = observations.map((o) => ({
    bulan: o.bulan.slice(0, 7),
    aktual: o.mtm,
  }));
  const forecastRows: ChartRow[] = item.titik.map((t) => ({
    bulan: t.bulan.slice(0, 7),
    proyeksi: Number(t.nilai.toFixed(2)),
    ik95: [Number(t.ci_low.toFixed(2)), Number(t.ci_high.toFixed(2))],
  }));
  const data = [...actualRows, ...forecastRows];

  return (
    <div className="space-y-3 rounded-lg bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold">
            {item.komoditas} — ARIMA{item.orde}
          </h2>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-700">
            <span className="text-slate-500">Garis pembanding:</span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block w-4 border-t-2 border-dashed border-sky-600" />
              rata-rata historis ({fmtPct(item.baseline_rata_rata)})
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block w-4 border-t-2 border-dashed border-slate-500" />
              nol (0,00%)
            </span>
          </div>
        </div>
        <ReliabilityBadge keandalan={item.keandalan} showReasons />
      </div>

      <div className="h-72 w-full sm:h-80" aria-label={`Grafik proyeksi ${item.komoditas}`}>
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <ComposedChart data={data} margin={{ top: 10, right: 12, left: -8, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
            <XAxis dataKey="bulan" tick={{ fontSize: 11 }} minTickGap={22} />
            <YAxis tick={{ fontSize: 11 }} unit="%" width={44} />
            <Tooltip
              formatter={(value, name) => {
                if (Array.isArray(value) && value.length === 2) {
                  return [`${fmtPct(Number(value[0]))} s.d. ${fmtPct(Number(value[1]))}`, name];
                }
                return [typeof value === "number" ? fmtPct(value) : String(value), name];
              }}
            />
            <Legend
              formatter={(value) => <span className="text-xs text-slate-700">{value}</span>}
            />
            <ReferenceLine y={item.baseline_nol} stroke="#64748b" strokeDasharray="4 4" />
            <ReferenceLine y={item.baseline_rata_rata} stroke="#0284c7" strokeDasharray="3 3" />
            <Area
              type="monotone"
              dataKey="ik95"
              name="Interval kepercayaan 95%"
              fill="#fbbf24"
              stroke="#f59e0b"
              strokeOpacity={0.35}
              fillOpacity={0.32}
              isAnimationActive={false}
            />
            <Line
              type="monotone"
              dataKey="aktual"
              name="Aktual MtM (%)"
              stroke="#0f766e"
              dot={false}
              strokeWidth={2}
              isAnimationActive={false}
            />
            <Line
              type="monotone"
              dataKey="proyeksi"
              name="Proyeksi MtM (%)"
              stroke="#b45309"
              strokeWidth={2}
              dot={{ r: 3 }}
              isAnimationActive={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      <p className="rounded border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
        {catatan}
      </p>
    </div>
  );
}
