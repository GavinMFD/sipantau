import { useState } from "react";
import mapData from "../data/sulteng_paths.json";

interface Region {
  code: string;
  name: string;
  isPalu: boolean;
  cx: number;
  cy: number;
  d: string;
}

const REGIONS = mapData.regions as Region[];
const PALU = REGIONS.find((r) => r.isPalu)!;

function mtmColor(mtm: number | null): string {
  if (mtm === null) return "#94a3b8";
  if (mtm < 0) return "#15803d"; // deflasi
  if (mtm <= 1) return "#84cc16"; // 0% s.d. 1%
  if (mtm <= 5) return "#eab308"; // >1% s.d. 5%
  if (mtm <= 10) return "#f97316"; // >5% s.d. 10%
  return "#dc2626"; // >10%
}

const LEGEND = [
  { color: "#15803d", label: "< 0%" },
  { color: "#84cc16", label: "0% s.d. 1%" },
  { color: "#eab308", label: "> 1% s.d. 5%" },
  { color: "#f97316", label: "> 5% s.d. 10%" },
  { color: "#dc2626", label: "> 10%" },
  { color: "#cbd5e1", label: "Belum tersedia" },
];

/**
 * Peta batas administratif 13 Kabupaten/Kota Provinsi Sulawesi Tengah (dari GeoJSON BPS/DAGRI 72).
 * Hanya Kota Palu (72.71) yang diwarnai sesuai laju MtM; 12 kabupaten lain abu-abu netral karena
 * cakupan data BPS saat ini hanya Kota Palu.
 */
export function SultengMap({
  komoditas,
  bulan,
  mtm,
  ihk,
  klaster,
}: {
  komoditas: string;
  bulan: string;
  mtm: number | null;
  ihk: number | null;
  klaster: string | null;
}) {
  const [zoom, setZoom] = useState(1);
  const [hovered, setHovered] = useState<Region | null>(null);
  const fillPalu = mtmColor(mtm);
  const fmtMtm = mtm === null ? "—" : `${mtm > 0 ? "+" : ""}${mtm.toFixed(2).replace(".", ",")}%`;
  const fmtIhk = ihk === null ? "—" : ihk.toFixed(2).replace(".", ",");

  return (
    <div className="relative overflow-hidden rounded-lg border border-slate-200 bg-sky-50/40">
      {/* Kartu info: di layar HP (< sm) diletakkan di atas peta agar tidak menutupi wilayah */}
      <div className="border-b border-slate-200 bg-white/95 px-3 py-2 text-xs sm:absolute sm:left-3 sm:top-3 sm:z-10 sm:max-w-[230px] sm:rounded-md sm:border sm:shadow-sm">
        {hovered && !hovered.isPalu ? (
          <>
            <p className="font-semibold text-slate-900">{hovered.name}</p>
            <p className="mt-0.5 text-slate-500">
              Data belum tersedia (cakupan saat ini: Kota Palu).
            </p>
          </>
        ) : (
          <>
            <p className="font-semibold text-slate-900">Kota Palu (7271)</p>
            <p className="text-slate-600">
              {komoditas || "—"} · {bulan || "—"}
            </p>
            <p className="mt-1 flex flex-wrap items-center gap-1.5">
              <span>MtM:</span>
              <span className="inline-flex items-center gap-1 font-semibold text-slate-900">
                <span
                  className="inline-block h-2.5 w-2.5 rounded-full border border-slate-500/40"
                  style={{ backgroundColor: fillPalu }}
                />
                {fmtMtm}
              </span>
              <span>· IHK:</span>
              <span className="font-medium text-slate-800">{fmtIhk}</span>
            </p>
            {klaster && <p className="text-slate-600">Klaster: {klaster}</p>}
          </>
        )}
      </div>

      <div className="relative flex h-64 items-center justify-center p-2 sm:h-80">
        {/* Kontrol zoom ala SP2KP */}
        <div className="absolute right-3 top-3 z-10 flex flex-col overflow-hidden rounded border border-slate-300 bg-white shadow-sm">
          <button
            type="button"
            aria-label="Perbesar peta"
            onClick={() => setZoom((z) => Math.min(2.2, Number((z + 0.25).toFixed(2))))}
            className="border-b border-slate-200 px-2.5 py-1 text-sm font-bold text-slate-700 hover:bg-slate-100"
          >
            +
          </button>
          <button
            type="button"
            aria-label="Perkecil peta"
            onClick={() => setZoom((z) => Math.max(1, Number((z - 0.25).toFixed(2))))}
            className="px-2.5 py-1 text-sm font-bold text-slate-700 hover:bg-slate-100"
          >
            −
          </button>
        </div>

        <svg
          viewBox={mapData.viewBox}
          role="img"
          aria-label="Peta Provinsi Sulawesi Tengah dengan sorotan Kota Palu"
          className="h-full w-full transition-transform duration-200"
          style={{
            transform: `scale(${zoom})`,
            transformOrigin: `${(PALU.cx / 640) * 100}% ${(PALU.cy / 420) * 100}%`,
          }}
        >
          {/* 12 Kabupaten Sulawesi Tengah (non-Palu) */}
          {REGIONS.filter((r) => !r.isPalu).map((r) => {
            const isHover = hovered?.code === r.code;
            return (
              <path
                key={r.code}
                d={r.d}
                fill={isHover ? "#cbd5e1" : "#e2e8f0"}
                stroke={isHover ? "#475569" : "#94a3b8"}
                strokeWidth={isHover ? 1.3 : 0.8}
                strokeLinejoin="round"
                className="cursor-pointer transition-colors"
                onMouseEnter={() => setHovered(r)}
                onMouseLeave={() => setHovered(null)}
              >
                <title>{`${r.name} — data belum tersedia (cakupan: Kota Palu)`}</title>
              </path>
            );
          })}

          {/* Poligon administratif asli Kota Palu (72.71) + penanda sorotan */}
          <g
            className="cursor-pointer"
            onMouseEnter={() => setHovered(PALU)}
            onMouseLeave={() => setHovered(null)}
          >
            <circle cx={PALU.cx} cy={PALU.cy} r={18} fill={fillPalu} fillOpacity={0.22} />
            <path
              d={PALU.d}
              fill={fillPalu}
              stroke="#0f172a"
              strokeWidth={1.6}
              strokeLinejoin="round"
            >
              <title>{`Kota Palu: ${komoditas} (${bulan}) MtM ${fmtMtm}, IHK ${fmtIhk}`}</title>
            </path>
            <circle cx={PALU.cx} cy={PALU.cy} r={4.5} fill={fillPalu} stroke="#ffffff" strokeWidth={1.5} />
            <line
              x1={PALU.cx - 8}
              y1={PALU.cy}
              x2={PALU.cx - 56}
              y2={PALU.cy}
              stroke="#0f172a"
              strokeWidth={1.2}
            />
            <rect x={PALU.cx - 126} y={PALU.cy - 11} width={72} height={22} rx={4} fill="#0f172a" />
            <text
              x={PALU.cx - 90}
              y={PALU.cy + 4}
              textAnchor="middle"
              fill="#ffffff"
              fontSize="10.5"
              fontWeight="600"
              fontFamily="sans-serif"
            >
              Kota Palu
            </text>
          </g>
        </svg>
      </div>

      {/* Legenda perubahan MtM ala SP2KP */}
      <div className="border-t border-slate-200 bg-white/95 px-3 py-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-700">
          <span className="font-semibold">Laju MtM (%):</span>
          {LEGEND.map((item) => (
            <span key={item.label} className="inline-flex items-center gap-1">
              <span
                className="inline-block h-2.5 w-2.5 rounded-xs border border-slate-400"
                style={{ backgroundColor: item.color }}
              />
              {item.label}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
