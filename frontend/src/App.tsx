import { Navigate, Route, Routes } from "react-router-dom";
import { Layout } from "./components/Layout";
import { ClustersPage } from "./pages/ClustersPage";
import { DataQualityPage } from "./pages/DataQualityPage";
import { EvaluationsPage } from "./pages/EvaluationsPage";
import { ForecastsPage } from "./pages/ForecastsPage";
import { HistoryPage } from "./pages/HistoryPage";
import { HomePage } from "./pages/HomePage";
import { LimitationsPage } from "./pages/LimitationsPage";
import { NotesPage } from "./pages/NotesPage";
import { PublicPage } from "./pages/PublicPage";

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<HomePage />} />
        <Route path="/panel" element={<Navigate to="/" replace />} />
        <Route path="/peta" element={<PublicPage />} />
        <Route path="/klaster" element={<ClustersPage />} />
        <Route path="/proyeksi" element={<ForecastsPage />} />
        <Route path="/evaluasi" element={<EvaluationsPage />} />
        <Route path="/data" element={<DataQualityPage />} />
        <Route path="/catatan" element={<NotesPage />} />
        <Route path="/keterbatasan" element={<LimitationsPage />} />
        <Route path="/keterbatasan-publik" element={<Navigate to="/keterbatasan" replace />} />
        <Route path="/riwayat" element={<HistoryPage />} />
      </Route>
    </Routes>
  );
}
