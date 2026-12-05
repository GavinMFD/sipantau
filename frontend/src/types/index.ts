export type Role = "admin" | "analis" | "viewer";

export interface User {
  id: number;
  username: string;
  full_name: string;
  role: Role;
  is_active: boolean;
  created_at: string;
}

export interface Commodity {
  id: number;
  kode: string;
  nama: string;
}

export type StatusKonfirmasi = "belum" | "dikonfirmasi" | "dibantah";

export interface UploadResult {
  jumlah_baris: number;
  ditambah: number;
  diperbarui: number;
  tidak_berubah: number;
  jumlah_flag: number;
  peringatan: string[];
}

export interface Observation {
  id: number;
  komoditas: string;
  bulan: string;
  ihk: number;
  mtm: number;
  ytd: number | null;
  yoy: number | null;
  andil: number | null;
  jumlah_flag: number;
}

export interface QualityFlag {
  id: number;
  komoditas: string;
  bulan: string;
  ihk: number;
  mtm: number;
  jenis: string;
  keterangan: string;
  status_konfirmasi_bps: StatusKonfirmasi;
}

export interface DataQualitySummary {
  periode_awal: string | null;
  periode_akhir: string | null;
  jumlah_bulan: number;
  jumlah_observasi: number;
  jumlah_flag: number;
  peringatan: string[];
}

export interface DataQualityResponse {
  ringkasan: DataQualitySummary;
  flags: QualityFlag[];
}

export interface AnalysisRun {
  id: number;
  tanggal: string;
  periode_data: string;
  versi: string;
  status: string;
  parameter: Record<string, unknown>;
  ringkasan: Record<string, unknown> | null;
  pesan_error: string | null;
  user_id: number | null;
}

export interface KMetric {
  k: number;
  silhouette: number;
  sse: number;
  dbi: number;
  ukuran: number[];
  peringatan: string[];
}

export interface ClusterMember {
  commodity_id: number;
  komoditas: string;
  klaster: number;
  label: string;
  silhouette: number | null;
  pengamatan_khusus: boolean;
  fitur: Record<string, number>;
  pc1: number | null;
  pc2: number | null;
}

export interface ClustersResponse {
  run_id: number;
  k_terbaik: number;
  metrik: KMetric[];
  anggota: ClusterMember[];
  rata_std: Record<string, number>;
  pca_variance: number[];
  peringatan: string[];
}

export interface ForecastPoint {
  bulan: string;
  nilai: number;
  ci_low: number;
  ci_high: number;
}

export interface Keandalan {
  rendah: boolean;
  alasan: string[];
}

export interface ForecastItem {
  commodity_id: number;
  komoditas: string;
  orde: string;
  titik: ForecastPoint[];
  baseline_rata_rata: number;
  baseline_nol: number;
  mae_model: number | null;
  mae_rata_rata: number | null;
  mae_nol: number | null;
  keandalan: Keandalan;
  diagnostik: Record<string, unknown>;
}

export interface ForecastsResponse {
  run_id: number;
  catatan: string;
  items: ForecastItem[];
}

export interface EvalRow {
  commodity_id: number;
  komoditas: string;
  model: string;
  mae: number | null;
  mape: number | null;
  kategori_mape: string | null;
  mae_ketahanan: number | null;
  mape_ketahanan: number | null;
}

export interface ModelAverage {
  model: string;
  mae: number | null;
  mae_ketahanan: number | null;
}

export interface EvaluationsResponse {
  run_id: number;
  iterasi_utama: number;
  iterasi_ketahanan: number;
  baris: EvalRow[];
  rata_rata: ModelAverage[];
  model_mae_terendah: string | null;
  aktual_nol_dikeluarkan: number;
}

export interface FieldNote {
  id: number;
  commodity_id: number;
  komoditas: string;
  tanggal: string;
  catatan: string;
  user_id: number;
  penulis: string;
  created_at: string;
}

export interface PublicObservation {
  commodity_id: number;
  komoditas: string;
  bulan: string;
  ihk: number;
  mtm: number;
}

export interface PublicCluster {
  commodity_id: number;
  komoditas: string;
  label: string;
  pengamatan_khusus: boolean;
  std: number | null;
}

export interface PublicOverview {
  run_id: number | null;
  periode_data: string | null;
  catatan: string;
  jumlah_flag: number;
  komoditas: Commodity[];
  observasi: PublicObservation[];
  klaster: PublicCluster[];
  proyeksi: ForecastItem[];
}
