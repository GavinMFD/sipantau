import { NavLink, Outlet } from "react-router-dom";
import { useAuth } from "./useAuth";

const ROLE_LABEL = { admin: "Admin", analis: "Analis", viewer: "Viewer" } as const;

export function Layout() {
  const { user, logout } = useAuth();
  return (
    <div className="min-h-screen">
      <header className="bg-emerald-800 text-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <div>
            <p className="text-lg font-semibold">SIPANTAU-Palu</p>
            <p className="text-xs text-emerald-100">
              Pemantauan Kerentanan dan Proyeksi Harga Pangan Kota Palu
            </p>
          </div>
          {user && (
            <div className="flex items-center gap-3 text-sm">
              <span>
                {user.full_name || user.username} ({ROLE_LABEL[user.role]})
              </span>
              <button onClick={logout} className="rounded bg-emerald-700 px-3 py-1 hover:bg-emerald-600">
                Keluar
              </button>
            </div>
          )}
        </div>
        <nav className="mx-auto flex max-w-6xl flex-wrap gap-x-4 gap-y-1 px-4 pb-2 text-sm">
          {[
            ["/", "Beranda Publik"],
            ["/panel", "Beranda TPID"],
            ["/klaster", "Klasterisasi"],
            ["/proyeksi", "Proyeksi"],
            ["/evaluasi", "Evaluasi Model"],
            ["/data", "Data & Kualitas Data"],
            ["/catatan", "Catatan Lapangan"],
            ["/keterbatasan", "Catatan Keterbatasan"],
            ["/riwayat", "Riwayat Analisis"],
            ...(user?.role === "admin" ? [["/pengguna", "Pengguna"]] : []),
          ].map(([to, label]) => (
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
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">
        <Outlet />
      </main>
    </div>
  );
}
