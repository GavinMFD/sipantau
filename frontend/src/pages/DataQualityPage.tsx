import { useEffect, useState, type FormEvent } from "react";
import { ApiError, api } from "../api/client";
import { useAuth } from "../components/useAuth";
import type {
  Commodity,
  DataQualityResponse,
  Observation,
  StatusKonfirmasi,
  UploadResult,
} from "../types";

const JENIS_LABEL: Record<string, string> = {
  diskontinuitas_tahun_dasar: "Diskontinuitas tahun dasar",
  selisih_mtm_ihk: "Selisih MtM vs IHK",
};

const STATUS_LABEL: Record<StatusKonfirmasi, string> = {
  belum: "Belum dikonfirmasi",
  dikonfirmasi: "Dikonfirmasi BPS",
  dibantah: "Dibantah / koreksi",
};

function fmtBulan(iso: string | null): string {
  return iso ? iso.slice(0, 7) : "—";
}

function fmtNum(v: number | null): string {
  return v === null ? "—" : v.toFixed(2).replace(".", ",");
}

export function DataQualityPage() {
  const { user } = useAuth();
  const canEdit = user?.role === "admin" || user?.role === "analis";

  const [commodities, setCommodities] = useState<Commodity[]>([]);
  const [selectedCommodity, setSelectedCommodity] = useState<string>("");
  const [dq, setDq] = useState<DataQualityResponse | null>(null);
  const [observations, setObservations] = useState<Observation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadResult, setUploadResult] = useState<UploadResult | null>(null);
  const [uploadErrors, setUploadErrors] = useState<string[]>([]);
  const [uploadMessage, setUploadMessage] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;
    const qs = selectedCommodity ? `?commodity_id=${selectedCommodity}` : "";
    Promise.all([
      api<Commodity[]>("/commodities"),
      api<DataQualityResponse>("/data-quality"),
      api<Observation[]>(`/observations${qs}`),
    ])
      .then(([coms, quality, obs]) => {
        if (!active) return;
        setCommodities(coms);
        setDq(quality);
        setObservations(obs);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Gagal memuat data.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedCommodity, refreshKey]);

  async function onUpload(e: FormEvent) {
    e.preventDefault();
    if (!file) return;
    setUploading(true);
    setUploadResult(null);
    setUploadErrors([]);
    setUploadMessage(null);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await api<UploadResult>("/data/upload", { method: "POST", body: form });
      setUploadResult(res);
      setFile(null);
      setRefreshKey((k) => k + 1);
    } catch (err) {
      if (err instanceof ApiError) {
        setUploadMessage(err.message);
        setUploadErrors(err.errors);
      } else {
        setUploadMessage("Unggah gagal.");
      }
    } finally {
      setUploading(false);
    }
  }

  async function onStatusChange(flagId: number, status: StatusKonfirmasi) {
    try {
      const updated = await api<DataQualityResponse["flags"][number]>(`/data-quality/${flagId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status_konfirmasi_bps: status }),
      });
      setDq((prev) =>
        prev
          ? { ...prev, flags: prev.flags.map((f) => (f.id === flagId ? updated : f)) }
          : prev,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memperbarui status flag.");
    }
  }

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Data & Kualitas Data</h1>
        <p className="text-sm text-slate-600">
          Analisis menggunakan kolom MtM publikasi BPS apa adanya. Baris yang ditandai tidak dihapus
          atau diubah secara otomatis.
        </p>
      </div>

      {error && (
        <p role="alert" className="rounded bg-red-50 p-3 text-sm text-red-700">
          {error}
        </p>
      )}

      {canEdit && (
        <form onSubmit={onUpload} className="space-y-3 rounded-lg bg-white p-4 shadow-sm">
          <h2 className="font-medium">Unggah Data BPS (CSV / Excel)</h2>
          <p className="text-xs text-slate-600">
            Kolom wajib: <code>bulan, komoditas, ihk, mtm</code> (opsional:{" "}
            <code>ytd, yoy, andil</code>).
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <input
              type="file"
              aria-label="Pilih berkas CSV atau Excel"
              accept=".csv,.xlsx,.xls"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              className="text-sm"
            />
            <button
              type="submit"
              disabled={!file || uploading}
              className="rounded bg-emerald-700 px-4 py-1.5 text-sm text-white hover:bg-emerald-600 disabled:opacity-50"
            >
              {uploading ? "Mengunggah…" : "Unggah"}
            </button>
          </div>
          {uploadResult && (
            <p role="status" className="rounded bg-emerald-50 p-2 text-sm text-emerald-800">
              Berhasil memproses {uploadResult.jumlah_baris} baris ({uploadResult.ditambah} baru,{" "}
              {uploadResult.diperbarui} diperbarui, {uploadResult.tidak_berubah} tetap). Flag
              terdeteksi: {uploadResult.jumlah_flag}.
            </p>
          )}
          {uploadMessage && (
            <div role="alert" className="rounded bg-red-50 p-3 text-sm text-red-800">
              <p className="font-medium">{uploadMessage}</p>
              {uploadErrors.length > 0 && (
                <ul className="mt-1 list-disc pl-5">
                  {uploadErrors.map((msg) => (
                    <li key={msg}>{msg}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </form>
      )}

      {dq && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <div className="rounded bg-white p-3 shadow-sm">
            <p className="text-xs text-slate-500">Periode data</p>
            <p className="text-lg font-semibold">
              {fmtBulan(dq.ringkasan.periode_awal)} – {fmtBulan(dq.ringkasan.periode_akhir)}
            </p>
          </div>
          <div className="rounded bg-white p-3 shadow-sm">
            <p className="text-xs text-slate-500">Jumlah bulan</p>
            <p className="text-lg font-semibold">{dq.ringkasan.jumlah_bulan}</p>
          </div>
          <div className="rounded bg-white p-3 shadow-sm">
            <p className="text-xs text-slate-500">Total observasi</p>
            <p className="text-lg font-semibold">{dq.ringkasan.jumlah_observasi}</p>
          </div>
          <div className="rounded bg-white p-3 shadow-sm">
            <p className="text-xs text-slate-500">Flag kualitas data</p>
            <p className="text-lg font-semibold text-amber-700">{dq.ringkasan.jumlah_flag}</p>
          </div>
        </div>
      )}

      {dq && dq.ringkasan.peringatan.length > 0 && (
        <div className="rounded border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <p className="font-medium">Catatan kelengkapan panel</p>
          <ul className="mt-1 list-disc pl-5">
            {dq.ringkasan.peringatan.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="space-y-2">
        <h2 className="text-lg font-medium">Flag Kualitas Data ({dq?.flags.length ?? 0})</h2>
        <div className="overflow-x-auto rounded-lg bg-white shadow-sm">
          <table className="w-full text-left text-sm">
            <thead className="border-b bg-slate-100 text-xs uppercase text-slate-600">
              <tr>
                <th className="px-3 py-2">Bulan</th>
                <th className="px-3 py-2">Komoditas</th>
                <th className="px-3 py-2">Jenis</th>
                <th className="px-3 py-2">Keterangan</th>
                <th className="px-3 py-2">Konfirmasi BPS</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {dq && dq.flags.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-3 py-4 text-center text-slate-500">
                    Tidak ada flag kualitas data.
                  </td>
                </tr>
              )}
              {dq?.flags.map((f) => (
                <tr key={f.id}>
                  <td className="whitespace-nowrap px-3 py-2">{fmtBulan(f.bulan)}</td>
                  <td className="whitespace-nowrap px-3 py-2 font-medium">{f.komoditas}</td>
                  <td className="whitespace-nowrap px-3 py-2">
                    <span className="rounded bg-amber-100 px-2 py-0.5 text-xs text-amber-900">
                      {JENIS_LABEL[f.jenis] ?? f.jenis}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-slate-700">{f.keterangan}</td>
                  <td className="whitespace-nowrap px-3 py-2">
                    {canEdit ? (
                      <select
                        aria-label={`Status konfirmasi ${f.komoditas} ${fmtBulan(f.bulan)}`}
                        value={f.status_konfirmasi_bps}
                        onChange={(e) =>
                          void onStatusChange(f.id, e.target.value as StatusKonfirmasi)
                        }
                        className="rounded border px-2 py-1 text-xs"
                      >
                        {(Object.keys(STATUS_LABEL) as StatusKonfirmasi[]).map((k) => (
                          <option key={k} value={k}>
                            {STATUS_LABEL[k]}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span>{STATUS_LABEL[f.status_konfirmasi_bps]}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-medium">Tabel Observasi ({observations.length})</h2>
          <label className="flex items-center gap-2 text-sm">
            Filter komoditas:
            <select
              value={selectedCommodity}
              onChange={(e) => setSelectedCommodity(e.target.value)}
              className="rounded border bg-white px-2 py-1 text-sm"
            >
              <option value="">Semua komoditas</option>
              {commodities.map((c) => (
                <option key={c.id} value={String(c.id)}>
                  {c.nama}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="max-h-96 overflow-auto rounded-lg bg-white shadow-sm">
          <table className="w-full text-left text-sm">
            <thead className="sticky top-0 border-b bg-slate-100 text-xs uppercase text-slate-600">
              <tr>
                <th className="px-3 py-2">Bulan</th>
                <th className="px-3 py-2">Komoditas</th>
                <th className="px-3 py-2 text-right">IHK</th>
                <th className="px-3 py-2 text-right">MtM (%)</th>
                <th className="px-3 py-2 text-right">YtD (%)</th>
                <th className="px-3 py-2 text-right">YoY (%)</th>
                <th className="px-3 py-2 text-right">Andil</th>
                <th className="px-3 py-2">Flag</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {!loading && observations.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-3 py-4 text-center text-slate-500">
                    Belum ada data observasi.
                  </td>
                </tr>
              )}
              {observations.map((o) => (
                <tr key={o.id} className={o.jumlah_flag > 0 ? "bg-amber-50/60" : ""}>
                  <td className="whitespace-nowrap px-3 py-1.5">{fmtBulan(o.bulan)}</td>
                  <td className="whitespace-nowrap px-3 py-1.5">{o.komoditas}</td>
                  <td className="px-3 py-1.5 text-right">{fmtNum(o.ihk)}</td>
                  <td className="px-3 py-1.5 text-right font-medium">{fmtNum(o.mtm)}</td>
                  <td className="px-3 py-1.5 text-right">{fmtNum(o.ytd)}</td>
                  <td className="px-3 py-1.5 text-right">{fmtNum(o.yoy)}</td>
                  <td className="px-3 py-1.5 text-right">{fmtNum(o.andil)}</td>
                  <td className="px-3 py-1.5 text-xs">
                    {o.jumlah_flag > 0 ? (
                      <span className="rounded bg-amber-200 px-1.5 py-0.5 text-amber-900">
                        Ditandai
                      </span>
                    ) : (
                      "—"
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
