import { useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { useAuth } from "./useAuth";

const ROLE_LABEL = { admin: "Admin", analis: "Analis", viewer: "Viewer" } as const;

export function Layout() {
  const { user, logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);

  const navItems: [string, string][] = [
    ["/", "Beranda Publik"],
    ["/panel", "Beranda TPID"],
    ["/klaster", "Klasterisasi"],
    ["/proyeksi", "Proyeksi"],
    ["/evaluasi", "Evaluasi Model"],
    ["/data", "Data & Kualitas Data"],
    ["/catatan", "Catatan Lapangan"],
    ["/keterbatasan", "Catatan Keterbatasan"],
    ["/riwayat", "Riwayat Analisis"],
    ...(user?.role === "admin" ? ([["/pengguna", "Pengguna"]] as [string, string][]) : []),
  ];

  return (
    <div className="min-h-screen">
      <header className="bg-emerald-800 text-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
          <div>
            <p className="text-lg font-semibold leading-tight">SIPANTAU-Palu</p>
            <p className="text-xs text-emerald-100">
              Pemantauan Kerentanan dan Proyeksi Harga Pangan Kota Palu
            </p>
          </div>

          <div className="flex items-center gap-2">
            {user && (
              <div className="hidden items-center gap-3 text-sm md:flex">
                <span>
                  {user.full_name || user.username} ({ROLE_LABEL[user.role]})
                </span>
                <button
                  type="button"
                  onClick={logout}
                  className="rounded bg-emerald-700 px-3 py-1 hover:bg-emerald-600"
                >
                  Keluar
                </button>
              </div>
            )}
            <button
              type="button"
              aria-label="Menu navigasi"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((o) => !o)}
              className="rounded border border-emerald-600 bg-emerald-700 px-2.5 py-1.5 text-xs font-medium md:hidden"
            >
              {menuOpen ? "Tutup ✕" : "Menu ☰"}
            </button>
          </div>
        </div>

        {/* Navigasi desktop */}
        <nav className="mx-auto hidden max-w-6xl flex-wrap gap-x-4 gap-y-1 px-4 pb-2.5 text-sm md:flex">
          {navItems.map(([to, label]) => (
            <NavLink
              key={to}
              to={to}
              end={to === "/" || to === "/panel"}
              className={({ isActive }) =>
                isActive ? "font-semibold underline underline-offset-4" : "text-emerald-100 hover:text-white"
              }
            >
              {label}
            </NavLink>
          ))}
        </nav>

        {/* Navigasi lipat untuk layar HP */}
        {menuOpen && (
          <nav className="border-t border-emerald-700 px-4 py-3 text-sm md:hidden">
            <ul className="space-y-2">
              {navItems.map(([to, label]) => (
                <li key={to}>
                  <NavLink
                    to={to}
                    end={to === "/" || to === "/panel"}
                    onClick={() => setMenuOpen(false)}
                    className={({ isActive }) =>
                      `block rounded px-2 py-1 ${
                        isActive ? "bg-emerald-900 font-semibold" : "text-emerald-100 hover:bg-emerald-700"
                      }`
                    }
                  >
                    {label}
                  </NavLink>
                </li>
              ))}
            </ul>
            {user && (
              <div className="mt-3 flex items-center justify-between border-t border-emerald-700 pt-3 text-xs">
                <span>
                  {user.full_name || user.username} ({ROLE_LABEL[user.role]})
                </span>
                <button
                  type="button"
                  onClick={logout}
                  className="rounded bg-emerald-700 px-3 py-1 font-medium hover:bg-emerald-600"
                >
                  Keluar
                </button>
              </div>
            )}
          </nav>
        )}
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">
        <Outlet />
      </main>
    </div>
  );
}
