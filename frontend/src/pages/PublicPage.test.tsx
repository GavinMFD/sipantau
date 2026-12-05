import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { tokenStore } from "../api/client";
import { AuthProvider } from "../components/AuthContext";
import { STANDARD_FORECAST_NOTE } from "../components/ReliabilityBadge";

const OVERVIEW = {
  run_id: 1,
  periode_data: "2023-01 s.d. 2026-07 (43 bulan)",
  catatan: STANDARD_FORECAST_NOTE,
  jumlah_flag: 10,
  komoditas: [
    { id: 1, kode: "BERAS", nama: "Beras" },
    { id: 5, kode: "CABAI_RAWIT", nama: "Cabai Rawit" },
  ],
  observasi: [
    { commodity_id: 1, komoditas: "Beras", bulan: "2026-06-01", ihk: 105.0, mtm: 0.5 },
    { commodity_id: 1, komoditas: "Beras", bulan: "2026-07-01", ihk: 106.0, mtm: 0.95 },
    { commodity_id: 5, komoditas: "Cabai Rawit", bulan: "2026-07-01", ihk: 120.0, mtm: 12.4 },
  ],
  klaster: [
    { commodity_id: 1, komoditas: "Beras", label: "Stabil", pengamatan_khusus: false, std: 1.5 },
    { commodity_id: 5, komoditas: "Cabai Rawit", label: "Volatil Tinggi", pengamatan_khusus: false, std: 25.0 },
  ],
  proyeksi: [
    {
      commodity_id: 1,
      komoditas: "Beras",
      orde: "(2,0,2)",
      titik: [{ bulan: "2026-08-01", nilai: 0.45, ci_low: -4.45, ci_high: 5.35 }],
      baseline_rata_rata: 0.72,
      baseline_nol: 0,
      mae_model: 1.81,
      mae_rata_rata: 1.5,
      mae_nol: 1.4,
      keandalan: { rendah: true, alasan: ["Interval kepercayaan 95% mencakup nol."] },
      diagnostik: {},
    },
  ],
};

afterEach(() => {
  vi.unstubAllGlobals();
  tokenStore.clear();
});

describe("PublicPage", () => {
  it("tampil publik tanpa login, menampilkan peta Sulawesi Tengah sorotan Kota Palu, dan bebas kata akurat", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify(OVERVIEW), { status: 200 })),
    );

    const { container } = render(
      <MemoryRouter initialEntries={["/"]}>
        <AuthProvider>
          <App />
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole("img", { name: /Peta Provinsi Sulawesi Tengah dengan sorotan Kota Palu/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Masuk" })).toBeInTheDocument();
    expect(screen.getByText("Kota Palu (7271)")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Keandalan rendah");
    expect(container.textContent).toContain(STANDARD_FORECAST_NOTE);
    expect(container.textContent).not.toMatch(/akurat/i);
  });
});
