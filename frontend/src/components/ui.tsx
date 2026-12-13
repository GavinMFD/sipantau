import type { ReactNode } from "react";
import { isModerate, isVolatile } from "./format";

/** Komponen UI bersama mengikuti design system PanganPalu Monitor. */

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-[1.65rem] font-bold leading-tight tracking-tight text-slate-800">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-3">{actions}</div>}
    </div>
  );
}

export function Card({
  title,
  subtitle,
  right,
  children,
  className = "",
}: {
  title?: ReactNode;
  subtitle?: ReactNode;
  right?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <section className={`rounded-xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] ${className}`}>
      {(title || right) && (
        <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
          <div>
            {title && <h2 className="text-[0.95rem] font-semibold text-slate-800">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
          </div>
          {right}
        </div>
      )}
      {children}
    </section>
  );
}

type Tone = "volatile" | "stable" | "warning" | "success" | "neutral" | "danger";

const TONE: Record<Tone, { box: string; dot: string }> = {
  volatile: { box: "bg-[#FFEDE9] text-[#B4371A]", dot: "bg-[#E5532D]" },
  stable: { box: "bg-[#E3F3FF] text-[#2F6F8F]", dot: "bg-[#2F6F8F]" },
  warning: { box: "bg-[#FDEFC3] text-[#92400E]", dot: "bg-[#D97706]" },
  success: { box: "bg-[#CCFBF1] text-[#0B5F59]", dot: "bg-[#0F766E]" },
  neutral: { box: "bg-slate-100 text-slate-600", dot: "bg-slate-400" },
  danger: { box: "bg-[#FFEDE9] text-[#BA1A1A]", dot: "bg-[#BA1A1A]" },
};

export function Badge({
  tone = "neutral",
  dot = false,
  children,
}: {
  tone?: Tone;
  dot?: boolean;
  children: ReactNode;
}) {
  const t = TONE[tone];
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${t.box}`}
    >
      {dot && <span className={`h-1.5 w-1.5 rounded-full ${t.dot}`} />}
      {children}
    </span>
  );
}

export function ClusterBadge({ label }: { label: string }) {
  const tone: Tone = isVolatile(label) ? "volatile" : isModerate(label) ? "warning" : "stable";
  return (
    <Badge tone={tone} dot>
      {label}
    </Badge>
  );
}

const ALERT: Record<"warning" | "info" | "volatile" | "stable", string> = {
  warning: "border-[#F0CD78] bg-[#FFF6D6] text-[#7C3A08]",
  info: "border-slate-200 bg-slate-50 text-slate-700",
  volatile: "border-[#FFC2B2] bg-[#FFEDE9] text-[#7F2A12]",
  stable: "border-[#BFE0F7] bg-[#E3F3FF] text-[#245873]",
};

export function Alert({
  tone = "warning",
  children,
  role,
}: {
  tone?: "warning" | "info" | "volatile" | "stable";
  children: ReactNode;
  role?: string;
}) {
  return (
    <div
      role={role}
      className={`flex items-start gap-3 rounded-xl border px-4 py-3 text-sm ${ALERT[tone]}`}
    >
      <svg
        className="mt-0.5 shrink-0"
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {tone === "warning" || tone === "volatile" ? (
          <>
            <path d="M12 3l10 18H2z" />
            <path d="M12 10v5M12 18v.01" />
          </>
        ) : (
          <>
            <circle cx="12" cy="12" r="9" />
            <path d="M12 11v5M12 8v.01" />
          </>
        )}
      </svg>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

export function KpiCard({
  label,
  value,
  sub,
  badge,
  valueBadge,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  badge?: ReactNode;
  valueBadge?: ReactNode;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-medium text-slate-500">{label}</p>
        {badge}
      </div>
      <div className="mt-2 flex flex-wrap items-baseline gap-2.5">
        <p className="text-[1.55rem] font-bold leading-none tracking-tight text-slate-900">{value}</p>
        {valueBadge}
      </div>
      {sub && <p className="mt-2.5 text-xs text-slate-500">{sub}</p>}
    </div>
  );
}

export function Loading({ children }: { children: ReactNode }) {
  return <p className="text-sm text-slate-500">{children}</p>;
}

export function ErrorNote({ title, message }: { title: string; message: string }) {
  return (
    <section className="space-y-4">
      <PageHeader title={title} />
      <Alert role="alert">{message}</Alert>
    </section>
  );
}

export function Chevron({ open }: { open: boolean }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`shrink-0 text-slate-500 transition-transform ${open ? "rotate-180" : ""}`}
      aria-hidden="true"
    >
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}
