import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import type { Role } from "../types";
import { useAuth } from "./useAuth";

/** Penjaga rute di sisi UI. Penegakan hak akses sebenarnya tetap di backend. */
export function RequireAuth({ roles, children }: { roles?: Role[]; children: ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <p className="p-6">Memuat…</p>;
  if (!user) return <Navigate to="/masuk" replace state={{ from: location.pathname }} />;
  if (roles && !roles.includes(user.role)) {
    return (
      <p role="alert" className="p-6 text-red-700">
        Anda tidak memiliki hak akses ke halaman ini.
      </p>
    );
  }
  return <>{children}</>;
}
