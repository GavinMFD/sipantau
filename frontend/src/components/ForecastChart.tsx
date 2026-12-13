import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { fmtNum, monthLabel, monthShort } from "./format";
import { ReliabilityBadge, STANDARD_FORECAST_NOTE } from "./ReliabilityBadge";
import { Card } from "./ui";
import type { ForecastItem, Observation } from "../types";

interface ChartRow {
  bulan: string;
  aktual?: number;
  proyeksi?: number;
  ik95?: [number, number];
}

const HIST_MONTHS = 24;
const LINE = "#0F766E";
const FC = "#E5532D";

function fmtPct(v: number): string {
  return `${fmtNum(v)}%`;
}

function prevMonthKey(iso: string): string {
  const [y, m] = iso.slice(0, 7).split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 2, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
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
  const firstFc = item.titik[0]?.bulan;
  const firstFcKey = firstFc?.slice(0, 7);
  const eligible = firstFcKey
    ? observations.filter((o) => o.bulan.slice(0, 7) < firstFcKey)
    : observations;
  const hist = eligible.slice(-HIST_MONTHS);
  const actualRows: ChartRow[] = hist.map((o) => ({ bulan: o.bulan.slice(0, 7), aktual: o.mtm }));
  const last = hist[hist.length - 1];
  const forecastRows: ChartRow[] = item.titik.map((t) => ({
    bulan: t.bulan.slice(0, 7),
    proyeksi: Number(t.nilai.toFixed(2)),
    ik95: [Number(t.ci_low.toFixed(2)), Number(t.ci_high.toFixed(2))],
  }));
  // Sambungkan garis proyeksi hanya bila titik historis terakhir tepat mendahului bulan proyeksi pertama.
  const isConsecutive = Boolean(last && (!firstFc || last.bulan.slice(0, 7) === prevMonthKey(firstFc)));
  if (last && actualRows.length && isConsecutive) {
    actualRows[actualRows.length - 1] = {
      ...actualRows[actualRows.length - 1],
      proyeksi: last.mtm,
      ik95: [last.mtm, last.mtm],
    };
  }
  const data = [...actualRows, ...forecastRows];
  const awal = hist[0]?.bulan;
  const akhir = hist[hist.length - 1]?.bulan;
  const subtitleText =
    hist.length > 0
      ? `Historis ${hist.length} bulan terakhir (${monthLabel(awal)} – ${monthLabel(akhir)}) dan proyeksi ${item.titik.length} bulan`
      : `Proyeksi ${item.titik.length} bulan (${monthLabel(item.titik[0]?.bulan)} – ${monthLabel(item.titik[item.titik.length - 1]?.bulan)})`;

  return (
    <Card
      title={`Laju Inflasi MtM: ${item.komoditas}`}
      subtitle={subtitleText}
      right={
        <div className="flex items-center gap-4 text-[11px] text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-5 border-t-2" style={{ borderColor: LINE }} /> Historis
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-5 border-t-2 border-dotted" style={{ borderColor: FC }} /> Peramalan
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-3.5 rounded-sm border border-[#F6B7A4] bg-[#FDDDD3]" /> IK 95%
          </span>
        </div>
      }
    >
      <div className="h-72 w-full" aria-label={`Grafik proyeksi ${item.komoditas}`}>
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <ComposedChart data={data} margin={{ top: 10, right: 12, left: -6, bottom: 0 }}>
            <CartesianGrid stroke="#eef2f6" vertical={false} />
            <XAxis
              dataKey="bulan"
              tick={{ fontSize: 10, fill: "#64748b" }}
              tickFormatter={(v: string) => monthShort(`${v}-01`)}
              minTickGap={34}
              axisLine={{ stroke: "#cbd5e1" }}
              tickLine={false}
            />
            <YAxis
              tick={{ fontSize: 10, fill: "#64748b" }}
              tickFormatter={(v: number) => `${v > 0 ? "+" : ""}${v}%`}
              width={50}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              labelFormatter={(l) => monthLabel(`${l}-01`)}
              formatter={(value, name) => {
                if (Array.isArray(value) && value.length === 2) {
                  return [`${fmtPct(Number(value[0]))} s.d. ${fmtPct(Number(value[1]))}`, name];
                }
                return [typeof value === "number" ? fmtPct(value) : String(value), name];
              }}
            />
            <ReferenceLine
              y={item.baseline_nol}
              stroke="#64748b"
              strokeDasharray="4 4"
              label={{ value: "Garis Nol (0,0%)", position: "insideTopLeft", fontSize: 10, fill: "#64748b" }}
            />
            <ReferenceLine y={item.baseline_rata_rata} stroke="#2F6F8F" strokeDasharray="2 4" />
            <Area
              type="monotone"
              dataKey="ik95"
              name="IK 95%"
              fill="#FDDDD3"
              stroke="#F6B7A4"
              strokeOpacity={0.6}
              fillOpacity={0.85}
              isAnimationActive={false}
            />
            <Line
              type="linear"
              dataKey="aktual"
              name="Historis"
              stroke={LINE}
              dot={false}
              strokeWidth={1.8}
              isAnimationActive={false}
            />
            <Line
              type="monotone"
              dataKey="proyeksi"
              name="Peramalan"
              stroke={FC}
              strokeWidth={1.8}
              strokeDasharray="3 3"
              dot={{ r: 2.5, fill: FC, stroke: FC }}
              isAnimationActive={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-[11px] text-slate-500">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block w-4 border-t-2 border-dotted border-[#2F6F8F]" />
          rata-rata historis ({fmtPct(item.baseline_rata_rata)})
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block w-4 border-t-2 border-dashed border-slate-500" />
          nol (0,00%)
        </span>
      </div>

      <div className="mt-3">
        <ReliabilityBadge keandalan={item.keandalan} showReasons />
      </div>

      <p className="mt-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
        {catatan}
      </p>
    </Card>
  );
}
