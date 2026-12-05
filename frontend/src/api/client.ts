/** Klien HTTP tipis ke backend FastAPI (/api diproksikan Vite saat dev). */

const TOKEN_KEY = "sipantau_token";

// shortcut: token di localStorage rentan XSS; pindah ke cookie httpOnly bila dipasang di jaringan publik.
export const tokenStore = {
  get: (): string | null => localStorage.getItem(TOKEN_KEY),
  set: (t: string): void => localStorage.setItem(TOKEN_KEY, t),
  clear: (): void => localStorage.removeItem(TOKEN_KEY),
};

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public errors: string[] = [],
  ) {
    super(message);
  }
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = tokenStore.get();
  const headers = new Headers(init.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const res = await fetch(`/api${path}`, { ...init, headers });
  if (res.status === 401) tokenStore.clear();
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const d = body.detail;
    if (typeof d === "string") throw new ApiError(res.status, d);
    if (d && typeof d === "object" && typeof d.pesan === "string") {
      const errs = Array.isArray(d.kesalahan) ? d.kesalahan.map(String) : [];
      throw new ApiError(res.status, d.pesan, errs);
    }
    throw new ApiError(res.status, `Permintaan gagal (${res.status}).`);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

export async function login(username: string, password: string): Promise<void> {
  const { access_token } = await api<{ access_token: string }>("/auth/login", {
    method: "POST",
    body: new URLSearchParams({ username, password }),
  });
  tokenStore.set(access_token);
}

/** Unduh berkas biner (CSV/PDF) dengan header Bearer token. */
export async function downloadFile(path: string, fallbackName: string): Promise<void> {
  const token = tokenStore.get();
  const headers = new Headers();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const res = await fetch(`/api${path}`, { headers });
  if (res.status === 401) tokenStore.clear();
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const msg = typeof body.detail === "string" ? body.detail : `Unduh gagal (${res.status}).`;
    throw new ApiError(res.status, msg);
  }
  const blob = await res.blob();
  const cd = res.headers.get("Content-Disposition") ?? "";
  const match = cd.match(/filename="([^"]+)"/);
  const filename = match?.[1] ?? fallbackName;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
