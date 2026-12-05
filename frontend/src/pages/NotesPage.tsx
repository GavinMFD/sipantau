import { useEffect, useState, type FormEvent } from "react";
import { api } from "../api/client";
import { useAuth } from "../components/useAuth";
import type { Commodity, FieldNote } from "../types";

export function NotesPage() {
  const { user } = useAuth();
  const canWrite = user?.role === "admin" || user?.role === "analis";

  const [commodities, setCommodities] = useState<Commodity[]>([]);
  const [filterCommodity, setFilterCommodity] = useState<string>("");
  const [notes, setNotes] = useState<FieldNote[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const [commodityId, setCommodityId] = useState<string>("");
  const [tanggal, setTanggal] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [catatan, setCatatan] = useState("");
  const [saving, setSaving] = useState(false);

  const [editId, setEditId] = useState<number | null>(null);
  const [editText, setEditText] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    const qs = filterCommodity ? `?commodity_id=${filterCommodity}` : "";
    Promise.all([api<Commodity[]>("/commodities"), api<FieldNote[]>(`/notes${qs}`)])
      .then(([coms, list]) => {
        if (!active) return;
        setCommodities(coms);
        setCommodityId((prev) => prev || (coms[0] ? String(coms[0].id) : ""));
        setNotes(list);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Gagal memuat catatan lapangan.");
      });
    return () => {
      active = false;
    };
  }, [filterCommodity, refreshKey]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!commodityId || !catatan.trim()) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await api<FieldNote>("/notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          commodity_id: Number(commodityId),
          tanggal,
          catatan: catatan.trim(),
        }),
      });
      setCatatan("");
      setNotice("Catatan lapangan berhasil disimpan.");
      setRefreshKey((k) => k + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan catatan.");
    } finally {
      setSaving(false);
    }
  }

  async function onSaveEdit(noteId: number) {
    if (!editText.trim()) return;
    setError(null);
    setNotice(null);
    try {
      await api<FieldNote>(`/notes/${noteId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ catatan: editText.trim() }),
      });
      setEditId(null);
      setEditText("");
      setNotice("Catatan berhasil diperbarui.");
      setRefreshKey((k) => k + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memperbarui catatan.");
    }
  }

  async function onDelete(noteId: number) {
    setError(null);
    setNotice(null);
    try {
      await api<void>(`/notes/${noteId}`, { method: "DELETE" });
      setConfirmDeleteId(null);
      setNotice("Catatan berhasil dihapus.");
      setRefreshKey((k) => k + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menghapus catatan.");
    }
  }

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Catatan Lapangan TPID</h1>
        <p className="text-sm text-slate-600">
          Konteks kualitatif pasar (pasokan, cuaca, distribusi) sebagai pendamping angka statistik.
        </p>
      </div>

      {error && (
        <p role="alert" className="rounded bg-red-50 p-3 text-sm text-red-700">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="rounded bg-emerald-50 p-3 text-sm text-emerald-800">
          {notice}
        </p>
      )}

      {canWrite && (
        <form onSubmit={onSubmit} className="space-y-3 rounded-lg bg-white p-4 shadow-sm">
          <h2 className="font-medium">Tambah Catatan Lapangan</h2>
          <div className="grid gap-3 md:grid-cols-2">
            <label className="text-sm">
              Komoditas
              <select
                value={commodityId}
                onChange={(e) => setCommodityId(e.target.value)}
                className="mt-1 w-full rounded border px-2 py-1.5"
                required
              >
                {commodities.map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.nama}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              Tanggal
              <input
                type="date"
                value={tanggal}
                onChange={(e) => setTanggal(e.target.value)}
                className="mt-1 w-full rounded border px-2 py-1.5"
                required
              />
            </label>
          </div>
          <label className="block text-sm">
            Catatan
            <textarea
              rows={3}
              value={catatan}
              onChange={(e) => setCatatan(e.target.value)}
              placeholder="Mis. pasokan cabai dari Kabupaten Sigi berkurang akibat hujan lebat…"
              className="mt-1 w-full rounded border p-2 text-sm"
              required
            />
          </label>
          <button
            type="submit"
            disabled={saving}
            className="rounded bg-emerald-700 px-4 py-1.5 text-sm text-white hover:bg-emerald-600 disabled:opacity-50"
          >
            {saving ? "Menyimpan…" : "Simpan catatan"}
          </button>
        </form>
      )}

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-medium">Daftar Catatan ({notes.length})</h2>
          <label className="flex items-center gap-2 text-sm">
            Filter komoditas:
            <select
              value={filterCommodity}
              onChange={(e) => setFilterCommodity(e.target.value)}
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

        {notes.length === 0 ? (
          <p className="rounded bg-white p-4 text-sm text-slate-500 shadow-sm">
            Belum ada catatan lapangan.
          </p>
        ) : (
          <ul className="space-y-2">
            {notes.map((n) => {
              const canManage = user && (user.role === "admin" || user.id === n.user_id);
              return (
                <li key={n.id} className="rounded-lg bg-white p-4 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                    <span className="font-semibold text-emerald-800">{n.komoditas}</span>
                    <div className="flex flex-wrap items-center gap-3">
                      <span>
                        {n.tanggal} · {n.penulis}
                      </span>
                      {canManage && editId !== n.id && confirmDeleteId !== n.id && (
                        <span className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setEditId(n.id);
                              setEditText(n.catatan);
                            }}
                            className="text-emerald-700 underline"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(n.id)}
                            className="text-red-700 underline"
                          >
                            Hapus
                          </button>
                        </span>
                      )}
                      {confirmDeleteId === n.id && (
                        <span className="flex items-center gap-1.5 text-red-800">
                          <span>Hapus catatan ini?</span>
                          <button
                            type="button"
                            onClick={() => void onDelete(n.id)}
                            className="rounded bg-red-600 px-2 py-0.5 text-white hover:bg-red-700"
                          >
                            Ya, hapus
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded border border-slate-300 bg-white px-2 py-0.5 text-slate-700"
                          >
                            Batal
                          </button>
                        </span>
                      )}
                    </div>
                  </div>
                  {editId === n.id ? (
                    <div className="mt-2 space-y-2">
                      <textarea
                        aria-label="Edit isi catatan"
                        rows={2}
                        value={editText}
                        onChange={(e) => setEditText(e.target.value)}
                        className="w-full rounded border p-2 text-sm"
                      />
                      <div className="flex gap-2 text-xs">
                        <button
                          type="button"
                          onClick={() => void onSaveEdit(n.id)}
                          className="rounded bg-emerald-700 px-3 py-1 text-white"
                        >
                          Simpan perubahan
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditId(null);
                            setEditText("");
                          }}
                          className="rounded border px-3 py-1"
                        >
                          Batal
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className="mt-1 text-sm text-slate-800">{n.catatan}</p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
