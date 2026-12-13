/** Klien HTTP tipis ke backend FastAPI (/api diproksikan Vite saat dev). */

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
  const res = await fetch(`/api${path}`, init);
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

/** Unduh berkas biner (CSV/PDF). */
export async function downloadFile(path: string, fallbackName: string): Promise<void> {
  const res = await fetch(`/api${path}`);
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
