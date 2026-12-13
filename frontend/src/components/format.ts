export const COLORS = {
  primary: "#0F766E",
  primaryContainer: "#CCFBF1",
  volatile: "#E5532D",
  volatileContainer: "#FFEDE9",
  stable: "#2F6F8F",
  stableContainer: "#E3F3FF",
  baseline: "#64748B",
  warning: "#D97706",
  outline: "#CBD5E1",
};

const BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

/** "2026-08-01" -> "Agu 2026" (atau "Agu" bila withYear=false). */
export function monthLabel(iso: string | null | undefined, withYear = true): string {
  if (!iso) return "—";
  const [y, m] = iso.slice(0, 7).split("-");
  const name = BULAN[Number(m) - 1] ?? m;
  return withYear ? `${name} ${y}` : name;
}

/** "2026-08-01" -> "Agu 26" */
export function monthShort(iso: string): string {
  const [y, m] = iso.slice(0, 7).split("-");
  return `${BULAN[Number(m) - 1] ?? m} ${y.slice(2)}`;
}

export function fmtNum(v: number | null | undefined, digits = 2): string {
  return v === null || v === undefined || Number.isNaN(v) ? "—" : v.toFixed(digits).replace(".", ",");
}

export function fmtSigned(v: number | null | undefined, digits = 2): string {
  if (v === null || v === undefined || Number.isNaN(v)) return "—";
  return `${v >= 0 ? "+" : "-"}${Math.abs(v).toFixed(digits).replace(".", ",")}`;
}

export function isVolatile(label: string): boolean {
  return label === "Volatil Tinggi";
}

export function isModerate(label: string): boolean {
  return label.startsWith("Menengah");
}

export function clusterRank(label: string): number {
  if (isVolatile(label)) return 0;
  if (isModerate(label)) return 1;
  return 2;
}

export function clusterColor(label: string): string {
  if (isVolatile(label)) return COLORS.volatile;
  if (isModerate(label)) return COLORS.warning;
  return COLORS.stable;
}

export const DATA_CHANGED_EVENT = "sipantau:data-changed";

export function notifyDataChanged(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(DATA_CHANGED_EVENT));
  }
}

