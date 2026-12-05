import { useEffect, useState, type FormEvent } from "react";
import { api } from "../api/client";
import { useAuth } from "../components/useAuth";
import type { Role, User } from "../types";

const ROLE_LABEL: Record<Role, string> = { admin: "Admin", analis: "Analis", viewer: "Viewer" };

export function UsersPage() {
  const { user: me } = useAuth();
  const [users, setUsers] = useState<User[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const [username, setUsername] = useState("");
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<Role>("analis");
  const [saving, setSaving] = useState(false);

  const [resetId, setResetId] = useState<number | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [confirmDeactivateId, setConfirmDeactivateId] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    api<User[]>("/users")
      .then((list) => {
        if (!active) return;
        setUsers(list);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Gagal memuat daftar pengguna.");
      });
    return () => {
      active = false;
    };
  }, [refreshKey]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await api<User>("/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: username.trim(),
          full_name: fullName.trim(),
          password,
          role,
        }),
      });
      setUsername("");
      setFullName("");
      setPassword("");
      setNotice("Pengguna baru berhasil ditambahkan.");
      setRefreshKey((k) => k + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menambahkan pengguna.");
    } finally {
      setSaving(false);
    }
  }

  async function patchUser(uid: number, body: Record<string, unknown>, msg: string) {
    setError(null);
    setNotice(null);
    try {
      await api<User>(`/users/${uid}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      setResetId(null);
      setNewPassword("");
      setConfirmDeactivateId(null);
      setNotice(msg);
      setRefreshKey((k) => k + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memperbarui pengguna.");
    }
  }

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Kelola Pengguna</h1>
        <p className="text-sm text-slate-600">
          Khusus Admin. Tambah akun, ubah peran, aktifkan/nonaktifkan akun, atau reset kata sandi.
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

      <form onSubmit={onSubmit} className="space-y-3 rounded-lg bg-white p-4 shadow-sm">
        <h2 className="font-medium">Tambah Pengguna Baru</h2>
        <div className="grid gap-3 md:grid-cols-2">
          <label className="text-sm">
            Nama pengguna
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              minLength={3}
              maxLength={50}
              pattern="[a-zA-Z0-9_.\-]+"
              className="mt-1 w-full rounded border px-2 py-1.5"
              required
            />
          </label>
          <label className="text-sm">
            Nama lengkap
            <input
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              maxLength={100}
              className="mt-1 w-full rounded border px-2 py-1.5"
            />
          </label>
          <label className="text-sm">
            Kata sandi (min. 8 karakter)
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength={8}
              maxLength={72}
              className="mt-1 w-full rounded border px-2 py-1.5"
              required
            />
          </label>
          <label className="text-sm">
            Peran
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as Role)}
              className="mt-1 w-full rounded border bg-white px-2 py-1.5"
            >
              <option value="viewer">Viewer (lihat & ekspor)</option>
              <option value="analis">Analis (unggah, analisis, catatan)</option>
              <option value="admin">Admin (akses penuh)</option>
            </select>
          </label>
        </div>
        <button
          type="submit"
          disabled={saving}
          className="rounded bg-emerald-700 px-4 py-1.5 text-sm text-white hover:bg-emerald-600 disabled:opacity-50"
        >
          {saving ? "Menyimpan…" : "Tambah pengguna"}
        </button>
      </form>

      <div className="overflow-x-auto rounded-lg bg-white shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="border-b bg-slate-100 text-xs uppercase text-slate-600">
            <tr>
              <th className="px-3 py-2">Nama pengguna</th>
              <th className="px-3 py-2">Nama lengkap</th>
              <th className="px-3 py-2">Peran</th>
              <th className="px-3 py-2">Status</th>
              <th className="px-3 py-2">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {users.map((u) => {
              const isSelf = me?.id === u.id;
              return (
                <tr key={u.id}>
                  <td className="px-3 py-2 font-medium">{u.username}</td>
                  <td className="px-3 py-2">{u.full_name || "—"}</td>
                  <td className="px-3 py-2">
                    {isSelf ? (
                      ROLE_LABEL[u.role]
                    ) : (
                      <select
                        aria-label={`Peran ${u.username}`}
                        value={u.role}
                        onChange={(e) =>
                          void patchUser(
                            u.id,
                            { role: e.target.value },
                            `Peran ${u.username} diperbarui.`,
                          )
                        }
                        className="rounded border bg-white px-2 py-1 text-xs"
                      >
                        <option value="viewer">Viewer</option>
                        <option value="analis">Analis</option>
                        <option value="admin">Admin</option>
                      </select>
                    )}
                  </td>
                  <td className="px-3 py-2 text-xs">
                    <span
                      className={`rounded px-2 py-0.5 font-medium ${
                        u.is_active
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-slate-200 text-slate-700"
                      }`}
                    >
                      {u.is_active ? "Aktif" : "Nonaktif"}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      {!isSelf && u.is_active && confirmDeactivateId !== u.id && (
                        <button
                          type="button"
                          onClick={() => setConfirmDeactivateId(u.id)}
                          className="rounded border px-2 py-0.5 text-slate-700 hover:bg-slate-100"
                        >
                          Nonaktifkan
                        </button>
                      )}
                      {!isSelf && u.is_active && confirmDeactivateId === u.id && (
                        <span className="flex items-center gap-1 text-red-800">
                          <span>Nonaktifkan?</span>
                          <button
                            type="button"
                            onClick={() =>
                              void patchUser(
                                u.id,
                                { is_active: false },
                                `Akun ${u.username} dinonaktifkan.`,
                              )
                            }
                            className="rounded bg-red-600 px-2 py-0.5 text-white"
                          >
                            Ya, nonaktifkan
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeactivateId(null)}
                            className="rounded border px-2 py-0.5 text-slate-700"
                          >
                            Batal
                          </button>
                        </span>
                      )}
                      {!isSelf && !u.is_active && (
                        <button
                          type="button"
                          onClick={() =>
                            void patchUser(
                              u.id,
                              { is_active: true },
                              `Akun ${u.username} diaktifkan kembali.`,
                            )
                          }
                          className="rounded border px-2 py-0.5 text-emerald-700 hover:bg-emerald-50"
                        >
                          Aktifkan
                        </button>
                      )}
                      {resetId === u.id ? (
                        <span className="flex items-center gap-1">
                          <input
                            type="password"
                            aria-label={`Sandi baru ${u.username}`}
                            placeholder="Sandi baru (min. 8)"
                            value={newPassword}
                            onChange={(e) => setNewPassword(e.target.value)}
                            className="w-36 rounded border px-2 py-0.5"
                          />
                          <button
                            type="button"
                            disabled={newPassword.length < 8}
                            onClick={() =>
                              void patchUser(
                                u.id,
                                { password: newPassword },
                                `Kata sandi ${u.username} berhasil direset.`,
                              )
                            }
                            className="rounded bg-emerald-700 px-2 py-0.5 text-white disabled:opacity-50"
                          >
                            Simpan
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setResetId(null);
                              setNewPassword("");
                            }}
                            className="rounded border px-2 py-0.5"
                          >
                            Batal
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setResetId(u.id);
                            setNewPassword("");
                          }}
                          className="rounded border px-2 py-0.5 text-slate-700 hover:bg-slate-100"
                        >
                          Reset sandi
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
