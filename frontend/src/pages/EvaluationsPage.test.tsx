import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";

const EVAL_12_MONTHS = {
  run_id: 3,
  latih_awal: 9,
  iterasi_utama: 3,
  iterasi_ketahanan: 3,
  periode_awal: "2023-01-01",
  periode_akhir: "2023-12-01",
  jumlah_bulan: 12,
  jumlah_observasi: 96,
  jumlah_flag: 0,
  aktual_nol_dikeluarkan: 0,
  model_mae_terendah: "Naive",
  rata_rata: [
    { model: "ARIMA-BIC", mae: 1.5, mae_ketahanan: 1.5 },
    { model: "ARIMA-AIC", mae: 1.6, mae_ketahanan: 1.6 },
    { model: "Rata-rata latih", mae: 1.4, mae_ketahanan: 1.4 },
    { model: "Nol", mae: 1.3, mae_ketahanan: 1.3 },
    { model: "Naive", mae: 1.1, mae_ketahanan: 1.1 },
  ],
  baris: [
    { commodity_id: 1, komoditas: "Beras", model: "ARIMA-BIC", mae: 1.5, mape: 22.0, kategori_mape: "Layak", mae_ketahanan: 1.5, mape_ketahanan: 22.0 },
    { commodity_id: 1, komoditas: "Beras", model: "ARIMA-AIC", mae: 1.6, mape: 23.0, kategori_mape: "Layak", mae_ketahanan: 1.6, mape_ketahanan: 23.0 },
    { commodity_id: 1, komoditas: "Beras", model: "Rata-rata latih", mae: 1.4, mape: 21.0, kategori_mape: "Layak", mae_ketahanan: 1.4, mape_ketahanan: 21.0 },
    { commodity_id: 1, komoditas: "Beras", model: "Nol", mae: 1.3, mape: 20.0, kategori_mape: "Layak", mae_ketahanan: 1.3, mape_ketahanan: 20.0 },
    { commodity_id: 1, komoditas: "Beras", model: "Naive", mae: 1.1, mape: 18.0, kategori_mape: "Baik", mae_ketahanan: 1.1, mape_ketahanan: 18.0 },
  ],
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("EvaluationsPage & regresi bug UI", () => {
  it("memakai latih_awal dinamis (9 bulan pada data 2023), menampilkan kolom Naive, dan menampilkan error bila unduh CSV gagal", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url === "/api/evaluations?run_id=3") {
          return new Response(JSON.stringify(EVAL_12_MONTHS), { status: 200 });
        }
        if (url === "/api/export/csv?jenis=evaluasi&run_id=3") {
          return new Response(JSON.stringify({ detail: "Berkas evaluasi gagal dibuat." }), { status: 500 });
        }
        return new Response("{}", { status: 404 });
      }),
    );

    render(
      <MemoryRouter initialEntries={["/evaluasi?run_id=3"]}>
        <App />
      </MemoryRouter>,
    );

    // Bug 1: Expanding window memakai latih_awal = 9 (Jan 23 - Sep 23, uji Okt 23), bukan 34 bulan
    const bar1 = await screen.findByText("9 Bln (Jan 23–Sep 23)");
    expect(bar1).toBeInTheDocument();
    expect(Number.parseFloat((bar1 as HTMLElement).style.width)).toBeLessThanOrEqual(86);
    expect(screen.getByText("Okt 23")).toBeInTheDocument();

    // Bug 5: Kolom Naive tampil di tabel rincian
    expect(screen.getByRole("columnheader", { name: "Naive" })).toBeInTheDocument();
    expect(screen.getByText("1,10")).toBeInTheDocument();

    // Bug 6: Gagal unduh CSV menampilkan alert di layar
    await userEvent.click(screen.getByRole("button", { name: /Unduh Hasil Analisis \(CSV\)/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Berkas evaluasi gagal dibuat.");
  });

  it("menampilkan ringkasan klaster Menengah pada K=3 di halaman Ringkasan", async () => {
    const clustersK3 = {
      run_id: 4,
      k_terbaik: 3,
      metrik: [{ k: 3, silhouette: 0.55, sse: 4.2, dbi: 0.5, ukuran: [1, 2, 5], peringatan: [] }],
      anggota: [
        { commodity_id: 5, komoditas: "Cabai Rawit", klaster: 0, label: "Volatil Tinggi", silhouette: 0.6, pengamatan_khusus: false, fitur: { std: 20 }, pc1: 2, pc2: 0 },
        { commodity_id: 2, komoditas: "Bawang Merah", klaster: 1, label: "Menengah 1", silhouette: 0.5, pengamatan_khusus: false, fitur: { std: 8 }, pc1: 0.5, pc2: 0.2 },
        { commodity_id: 1, komoditas: "Beras", klaster: 2, label: "Stabil", silhouette: 0.7, pengamatan_khusus: false, fitur: { std: 1.2 }, pc1: -1, pc2: -0.1 },
      ],
      rata_std: {},
      pca_variance: [0.8, 0.15],
      peringatan: [],
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url === "/api/clusters") return new Response(JSON.stringify(clustersK3), { status: 200 });
        if (url === "/api/observations") return new Response("[]", { status: 200 });
        return new Response("{}", { status: 404 });
      }),
    );

    render(
      <MemoryRouter initialEntries={["/"]}>
        <App />
      </MemoryRouter>,
    );

    expect(await screen.findByText("1 Volatil Tinggi · 1 Menengah · 1 Stabil")).toBeInTheDocument();
    expect(screen.getByText("Pantau Berkala Klaster Menengah")).toBeInTheDocument();
  });
});
