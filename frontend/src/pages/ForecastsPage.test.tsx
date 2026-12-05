import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { tokenStore } from "../api/client";
import { AuthProvider } from "../components/AuthContext";
import { STANDARD_FORECAST_NOTE } from "../components/ReliabilityBadge";

const FORECASTS = {
  run_id: 1,
  catatan: STANDARD_FORECAST_NOTE,
  items: [
    {
      commodity_id: 1,
      komoditas: "Beras",
      orde: "(2,0,2)",
      titik: [
        { bulan: "2026-08-01", nilai: 0.45, ci_low: -4.45, ci_high: 5.35 },
        { bulan: "2026-09-01", nilai: 1.09, ci_low: -4.1, ci_high: 6.28 },
      ],
      baseline_rata_rata: 0.72,
      baseline_nol: 0.0,
      mae_model: 1.81,
      mae_rata_rata: 1.5,
      mae_nol: 1.4,
      keandalan: {
        rendah: true,
        alasan: [
          "Interval kepercayaan 95% mencakup nol.",
          "MAE model (1.81) tidak lebih baik dari prediksi nol (1.40).",
        ],
      },
      diagnostik: { ljung_p: 0.98, jarque_bera_p: 0.012, ma_batas_keterbalikan: false },
    },
  ],
};

afterEach(() => {
  vi.unstubAllGlobals();
  tokenStore.clear();
});

describe("ForecastsPage & ForecastChart", () => {
  it("menampilkan grafik, lencana, baseline, teks standar, dan tidak mengandung kata akurat", async () => {
    tokenStore.set("t");
    const routes: Record<string, unknown> = {
      "/api/auth/me": { id: 1, username: "v", full_name: "", role: "viewer", is_active: true, created_at: "" },
      "/api/forecasts": FORECASTS,
      "/api/observations?commodity_id=1": [
        { id: 1, komoditas: "Beras", bulan: "2026-06-01", ihk: 105, mtm: 0.5, ytd: 1, yoy: 2, andil: 0.01, jumlah_flag: 0 },
        { id: 2, komoditas: "Beras", bulan: "2026-07-01", ihk: 106, mtm: 0.95, ytd: 2, yoy: 3, andil: 0.02, jumlah_flag: 0 },
      ],
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => new Response(JSON.stringify(routes[url] ?? {}), { status: 200 })),
    );

    const { container } = render(
      <MemoryRouter initialEntries={["/proyeksi"]}>
        <AuthProvider>
          <App />
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByText(/Beras — ARIMA\(2,0,2\)/)).toBeInTheDocument();
    expect(screen.getByLabelText("Grafik proyeksi Beras")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Keandalan rendah");
    expect(screen.getByText(/rata-rata historis/i)).toBeInTheDocument();
    expect(screen.getByText(/nol \(0,00%\)/i)).toBeInTheDocument();
    expect(screen.getByText(STANDARD_FORECAST_NOTE)).toBeInTheDocument();
    expect(screen.getByText(/residual menyimpang dari distribusi normal/i)).toBeInTheDocument();

    // Prinsip produk wajib: tidak boleh ada klaim "akurat" pada peramalan.
    expect(container.textContent).not.toMatch(/akurat/i);
  });
});
