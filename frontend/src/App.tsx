import { Route, Routes } from "react-router-dom";
import { Layout } from "./components/Layout";
import { RequireAuth } from "./components/RequireAuth";
import { ClustersPage } from "./pages/ClustersPage";
import { DataQualityPage } from "./pages/DataQualityPage";
import { EvaluationsPage } from "./pages/EvaluationsPage";
import { ForecastsPage } from "./pages/ForecastsPage";
import { HistoryPage } from "./pages/HistoryPage";
import { HomePage } from "./pages/HomePage";
import { LimitationsPage, PublicLimitationsPage } from "./pages/LimitationsPage";
import { LoginPage } from "./pages/LoginPage";
import { NotesPage } from "./pages/NotesPage";
import { PublicPage } from "./pages/PublicPage";
import { UsersPage } from "./pages/UsersPage";

export function App() {
  return (
    <Routes>
      <Route path="/" element={<PublicPage />} />
      <Route path="/keterbatasan-publik" element={<PublicLimitationsPage />} />
      <Route path="/masuk" element={<LoginPage />} />
      <Route
        element={
          <RequireAuth>
            <Layout />
          </RequireAuth>
        }
      >
        <Route path="/panel" element={<HomePage />} />
        <Route path="/klaster" element={<ClustersPage />} />
        <Route path="/proyeksi" element={<ForecastsPage />} />
        <Route path="/evaluasi" element={<EvaluationsPage />} />
        <Route path="/data" element={<DataQualityPage />} />
        <Route path="/catatan" element={<NotesPage />} />
        <Route path="/keterbatasan" element={<LimitationsPage />} />
        <Route path="/riwayat" element={<HistoryPage />} />
        <Route
          path="/pengguna"
          element={
            <RequireAuth roles={["admin"]}>
              <UsersPage />
            </RequireAuth>
          }
        />
      </Route>
    </Routes>
  );
}
