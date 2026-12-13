import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";

const DONE_RUN = {
  id: 1,
  tanggal: "2026-07-31T10:00:00Z",
  periode_data: "2023-01 s.d. 2026-07 (43 bulan)",
  versi: "1.0",
  status: "selesai",
  parameter: { versi_pustaka: { statsmodels: "0.15.0" } },
  ringkasan: null,
  pesan_error: null,
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("HistoryPage", () => {
  it("menjalankan ulang analisis, melihat tombol ekspor, dan status diperbarui lewat polling", async () => {
    let pollCount = 0;
    const queued = { ...DONE_RUN, id: 2, status: "antre" };
    const finished = { ...DONE_RUN, id: 2, status: "selesai" };

    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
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
        <App />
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
    expect(screen.getByRole("button", { name: "PDF" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "CSV Proyeksi" })).toBeInTheDocument();
  });
});
