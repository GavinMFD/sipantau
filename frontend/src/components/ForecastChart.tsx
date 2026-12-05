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
        <div>
          <h2 className="text-lg font-semibold">
            {item.komoditas} — ARIMA{item.orde}
          </h2>
          <p className="text-xs text-slate-600">
            Garis pembanding: rata-rata historis ({item.baseline_rata_rata.toFixed(2).replace(".", ",")}%)
            dan nol (0,00%).
          </p>
        </div>
        <ReliabilityBadge keandalan={item.keandalan} showReasons />
      </div>

      <div className="h-80 w-full" aria-label={`Grafik proyeksi ${item.komoditas}`}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 10, right: 20, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
            <XAxis dataKey="bulan" tick={{ fontSize: 11 }} minTickGap={18} />
            <YAxis tick={{ fontSize: 11 }} unit="%" />
            <Tooltip />
            <Legend />
            <ReferenceLine
              y={item.baseline_nol}
              stroke="#64748b"
              strokeDasharray="4 4"
              label={{ value: "Nol (0%)", position: "insideTopRight", fontSize: 10 }}
            />
            <ReferenceLine
              y={item.baseline_rata_rata}
              stroke="#0284c7"
              strokeDasharray="3 3"
              label={{ value: "Rata-rata", position: "insideBottomRight", fontSize: 10 }}
            />
            <Area
              type="monotone"
              dataKey="ik95"
              name="Interval kepercayaan 95%"
              fill="#fde68a"
              stroke="none"
              fillOpacity={0.55}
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
