import { useCallback, useEffect, useState, type ReactNode } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { api } from "../api/client";
import type { ClustersResponse, DataQualityResponse } from "../types";
import { DATA_CHANGED_EVENT, monthLabel } from "./format";

const icon = (d: ReactNode, size = 18) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {d}
  </svg>
);

const ICONS = {
  logo: icon(<path d="M4 20V10M10 20V4M16 20v-8M22 20H2" />),
  home: icon(<><rect x="3" y="3" width="7" height="9" rx="1" /><rect x="14" y="3" width="7" height="5" rx="1" /><rect x="14" y="12" width="7" height="9" rx="1" /><rect x="3" y="16" width="7" height="5" rx="1" /></>),
  cluster: icon(<><circle cx="6" cy="7" r="2.5" /><circle cx="17" cy="6" r="2.5" /><circle cx="12" cy="17" r="2.5" /></>),
  forecast: icon(<path d="M3 17l6-6 4 4 8-9M15 6h6v6" />),
  eval: icon(<><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M8 8h8M8 12h8M8 16h4" /></>),
  map: icon(<><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" /></>),
  data: icon(<><ellipse cx="12" cy="6" rx="8" ry="3" /><path d="M4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6" /></>),
  note: icon(<><path d="M5 4h11l3 3v13H5z" /><path d="M9 11h6M9 15h6" /></>),
  limit: icon(<><path d="M12 3l10 18H2z" /><path d="M12 10v5M12 18v.01" /></>),
  history: icon(<><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5M12 7v5l3 2" /></>),
  calendar: icon(<><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></>, 15),
};

interface NavItem {
  to: string;
  label: string;
  title: string;
  icon: ReactNode;
  badge?: number;
}

export function Layout() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [volatileCount, setVolatileCount] = useState(0);
  const [period, setPeriod] = useState<{ awal: string | null; akhir: string | null }>({
    awal: null,
    akhir: null,
  });
  const { pathname } = useLocation();

  const fetchMeta = useCallback((isActive: () => boolean) => {
    api<ClustersResponse>("/clusters")
      .then((c) => {
        if (isActive()) {
          setVolatileCount(
            Array.isArray(c?.anggota)
              ? c.anggota.filter((a) => a.label === "Volatil Tinggi").length
              : 0,
          );
        }
      })
      .catch(() => {
        if (isActive()) setVolatileCount(0);
      });
    api<DataQualityResponse>("/data-quality")
      .then((d) => {
        if (isActive() && d?.ringkasan) {
          setPeriod({ awal: d.ringkasan.periode_awal, akhir: d.ringkasan.periode_akhir });
        }
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    let active = true;
    const check = () => active;
    fetchMeta(check);
    const onChanged = () => fetchMeta(check);
    window.addEventListener(DATA_CHANGED_EVENT, onChanged);
    return () => {
      active = false;
      window.removeEventListener(DATA_CHANGED_EVENT, onChanged);
    };
  }, [fetchMeta]);

  const mainItems: NavItem[] = [
    { to: "/", label: "Ringkasan", title: "Ringkasan Kerentanan Inflasi", icon: ICONS.home },
    { to: "/peta", label: "Peta Pemantauan", title: "Peta Pemantauan Inflasi Pangan", icon: ICONS.map },
    { to: "/klaster", label: "Klasterisasi", title: "Klasterisasi K-Means", icon: ICONS.cluster, badge: volatileCount },
    { to: "/proyeksi", label: "Peramalan", title: "Peramalan ARIMA", icon: ICONS.forecast },
    { to: "/evaluasi", label: "Evaluasi & Metodologi", title: "Evaluasi & Metodologi", icon: ICONS.eval },
  ];
  const otherItems: NavItem[] = [
    { to: "/data", label: "Data & Kualitas Data", title: "Data & Kualitas Data", icon: ICONS.data },
    { to: "/catatan", label: "Catatan Lapangan", title: "Catatan Lapangan TPID", icon: ICONS.note },
    { to: "/keterbatasan", label: "Keterbatasan", title: "Catatan Keterbatasan", icon: ICONS.limit },
    { to: "/riwayat", label: "Riwayat Analisis", title: "Riwayat Analisis", icon: ICONS.history },
  ];
  const all = [...mainItems, ...otherItems];

  const current = all.find((n) => (n.to === "/" ? pathname === "/" : pathname.startsWith(n.to)));
  const periodText =
    period.awal && period.akhir ? `${monthLabel(period.awal)} – ${monthLabel(period.akhir)}` : "Periode data";

  const renderItem = (n: NavItem) => (
    <NavLink
      key={n.to}
      to={n.to}
      end={n.to === "/"}
      onClick={() => setMenuOpen(false)}
      className={({ isActive }) =>
        `flex items-center gap-3 rounded-lg px-3 py-2.5 text-[13px] transition-colors ${
          isActive
            ? "bg-[#CCFBF1] font-semibold text-[#0F766E]"
            : "font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-800"
        }`
      }
    >
      {n.icon}
      <span className="flex-1">{n.label}</span>
      {n.badge ? (
        <span className="rounded-full bg-[#FFEDE9] px-1.5 py-0.5 text-[10px] font-bold leading-none text-[#BA1A1A]">
          {n.badge}
        </span>
      ) : null}
    </NavLink>
  );

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 border-b border-slate-200 px-5 py-4">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#0F766E] text-white">
          {ICONS.logo}
        </div>
        <div className="leading-tight">
          <p className="text-sm font-bold text-slate-900">PanganPalu</p>
          <p className="text-[11px] text-slate-500">TPID Kota Palu</p>
        </div>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Navigasi utama">
        {mainItems.map(renderItem)}
        <p className="px-3 pb-1 pt-5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          Lainnya
        </p>
        {otherItems.map(renderItem)}
      </nav>

      <div className="border-t border-slate-200 px-5 py-4 text-[11px] text-slate-500">
        <p className="font-semibold text-slate-800">Pemkot Palu · BPS Kota Palu</p>
        <p className="mt-0.5">Pembaruan data: {monthLabel(period.akhir)}</p>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F7F8FA]">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 border-r border-slate-200 bg-white lg:block">
        {sidebar}
      </aside>

      {menuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            type="button"
            aria-label="Tutup menu"
            className="absolute inset-0 bg-slate-900/40"
            onClick={() => setMenuOpen(false)}
          />
          <aside className="absolute inset-y-0 left-0 w-64 bg-white shadow-xl">{sidebar}</aside>
        </div>
      )}

      <div className="flex min-h-screen flex-col lg:pl-60">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 sm:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="Menu navigasi"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((o) => !o)}
              className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm font-medium text-slate-700 lg:hidden"
            >
              ☰
            </button>
            <p className="text-[15px] font-semibold text-slate-900">{current?.title ?? "PanganPalu Monitor"}</p>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 sm:flex">
              {ICONS.calendar}
              <span>{periodText}</span>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1180px] flex-1 px-4 py-8 sm:px-8">
          <Outlet />
        </main>

        <footer className="flex flex-wrap justify-between gap-2 border-t border-slate-200 bg-white px-4 py-4 text-xs text-slate-500 sm:px-8">
          <span>
            Sumber: BPS Kota Palu, {monthLabel(period.awal)}–{monthLabel(period.akhir)}. Hasil analisis bersifat
            statis.
          </span>
          <span className="font-medium text-[#0F766E]">PanganPalu Monitor · TPID Kota Palu</span>
        </footer>
      </div>
    </div>
  );
}
