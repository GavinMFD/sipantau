import type { Keandalan } from "../types";

export const STANDARD_FORECAST_NOTE =
  "Proyeksi hanya indikasi arah, bukan angka pasti untuk menetapkan target atau pemicu intervensi.";

/** Lencana status keandalan proyeksi. Keputusan selalu berasal dari backend. */
export function ReliabilityBadge({
  keandalan,
  showReasons = false,
}: {
  keandalan: Keandalan;
  showReasons?: boolean;
}) {
  if (!keandalan.rendah) {
    return (
      <span className="inline-block rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
        Memenuhi syarat dasar
      </span>
    );
  }
  return (
    <div className="inline-flex flex-col gap-1">
      <span
        role="status"
        className="inline-block w-fit rounded border border-amber-300 bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900"
      >
        Keandalan rendah
      </span>
      {showReasons && keandalan.alasan.length > 0 && (
        <ul className="list-disc pl-4 text-xs text-amber-900">
          {keandalan.alasan.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
