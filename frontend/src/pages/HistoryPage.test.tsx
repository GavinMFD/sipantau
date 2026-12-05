import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { tokenStore } from "../api/client";
import { AuthProvider } from "../components/AuthContext";

const DONE_RUN = {
  id: 1,
  tanggal: "2026-07-31T10:00:00Z",
  periode_data: "2023-01 s.d. 2026-07 (43 bulan)",
  versi: "1.0",
  status: "selesai",
  parameter: { versi_pustaka: { statsmodels: "0.15.0" } },
  ringkasan: null,
  pesan_error: null,
  user_id: 1,
};

afterEach(() => {
  vi.unstubAllGlobals();
  tokenStore.clear();
});

describe("HistoryPage", () => {
  it("viewer tidak melihat tombol jalankan ulang tetapi tetap melihat tombol ekspor", async () => {
    tokenStore.set("t");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url === "/api/auth/me") {
          return new Response(
            JSON.stringify({ id: 2, username: "v", full_name: "", role: "viewer", is_active: true, created_at: "" }),
            { status: 200 },
          );
        }
        return new Response(JSON.stringify([DONE_RUN]), { status: 200 });
      }),
    );

    render(
      <MemoryRouter initialEntries={["/riwayat"]}>
        <AuthProvider>
          <App />
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByText("#1")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Jalankan ulang analisis" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "PDF" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "CSV Proyeksi" })).toBeInTheDocument();
  });

  it("analis menjalankan ulang analisis dan status diperbarui lewat polling", async () => {
    tokenStore.set("t");
    let pollCount = 0;
    const queued = { ...DONE_RUN, id: 2, status: "antre" };
    const finished = { ...DONE_RUN, id: 2, status: "selesai" };

    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url === "/api/auth/me") {
          return new Response(
            JSON.stringify({ id: 1, username: "a", full_name: "", role: "analis", is_active: true, created_at: "" }),
            { status: 200 },
          );
        }
        if (url === "/api/runs" && init?.method === "POST") {
          return new Response(JSON.stringify(queued), { status: 202 });
        }
        if (url === "/api/runs") {
          pollCount += 1;
          return new Response(JSON.stringify(pollCount >= 2 ? [finished] : []), { status: 200 });
        }
        return new Response("{}", { status: 404 });
      }),
    );

    render(
      <MemoryRouter initialEntries={["/riwayat"]}>
        <AuthProvider>
          <App />
        </AuthProvider>
      </MemoryRouter>,
    );

    const btn = await screen.findByRole("button", { name: "Jalankan ulang analisis" });
    await userEvent.click(btn);
    expect(await screen.findByText("antre")).toBeInTheDocument();

    // Tunggu polling (~2 detik) memperbarui status menjadi selesai.
    await waitFor(
      () => {
        expect(screen.getByText("selesai")).toBeInTheDocument();
      },
      { timeout: 4000 },
    );
  });
});
