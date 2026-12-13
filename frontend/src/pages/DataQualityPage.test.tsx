import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";

const FLAG = {
  id: 7,
  komoditas: "Tomat",
  bulan: "2025-03-01",
  ihk: 89.54,
  mtm: 0,
  jenis: "selisih_mtm_ihk",
  keterangan: "MtM BPS tidak sesuai perubahan IHK.",
  status_konfirmasi_bps: "belum",
};

const DQ = {
  ringkasan: {
    periode_awal: "2023-01-01",
    periode_akhir: "2026-07-01",
    jumlah_bulan: 43,
    jumlah_observasi: 344,
    jumlah_flag: 1,
    peringatan: [],
  },
  flags: [FLAG],
};

function stubApi(overrides: Record<string, { status: number; body: unknown }> = {}) {
  const routes: Record<string, { status: number; body: unknown }> = {
    "/api/commodities": { status: 200, body: [{ id: 1, kode: "TOMAT", nama: "Tomat" }] },
    "/api/data-quality": { status: 200, body: DQ },
    "/api/observations": {
      status: 200,
      body: [{ id: 1, komoditas: "Tomat", bulan: "2025-03-01", ihk: 89.54, mtm: 0, ytd: null, yoy: null, andil: null, jumlah_flag: 1 }],
    },
    ...overrides,
  };
  const fn = vi.fn(async (url: string) => {
    const r = routes[url] ?? { status: 404, body: {} };
    return new Response(JSON.stringify(r.body), { status: r.status });
  });
  vi.stubGlobal("fetch", fn);
  return fn;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("DataQualityPage", () => {
  it("dapat mengubah status konfirmasi BPS dan melihat pesan error unggah terstruktur tanpa login", async () => {
    const fetchMock = stubApi({
      "/api/data-quality/7": { status: 200, body: { ...FLAG, status_konfirmasi_bps: "dikonfirmasi" } },
      "/api/data/upload": {
        status: 422,
        body: { detail: { pesan: "Data ditolak; tidak ada yang disimpan.", kesalahan: ["Kolom wajib tidak ditemukan: mtm."] } },
      },
    });
    render(
      <MemoryRouter initialEntries={["/data"]}>
        <App />
      </MemoryRouter>,
    );

    const select = await screen.findByLabelText("Status konfirmasi Tomat 2025-03");
    await userEvent.selectOptions(select, "dikonfirmasi");
    expect(select).toHaveValue("dikonfirmasi");
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/data-quality/7",
      expect.objectContaining({ method: "PATCH" }),
    );

    const input = screen.getByLabelText("Pilih berkas CSV atau Excel");
    await userEvent.upload(input, new File(["a,b\n1,2"], "rusak.csv", { type: "text/csv" }));
    await userEvent.click(screen.getByRole("button", { name: "Unggah" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Kolom wajib tidak ditemukan: mtm.");
  });

  it("opsi ganti seluruh data mengirim parameter replace=true", async () => {
    const fetchMock = stubApi({
      "/api/data/upload?replace=true": {
        status: 200,
        body: {
          jumlah_baris: 96,
          ditambah: 96,
          diperbarui: 0,
          tidak_berubah: 0,
          jumlah_flag: 0,
          peringatan: [],
        },
      },
    });
    render(
      <MemoryRouter initialEntries={["/data"]}>
        <App />
      </MemoryRouter>,
    );

    const checkbox = await screen.findByRole("checkbox");
    await userEvent.click(checkbox);
    const input = screen.getByLabelText("Pilih berkas CSV atau Excel");
    await userEvent.upload(input, new File(["a,b\n1,2"], "2023.csv", { type: "text/csv" }));
    await userEvent.click(screen.getByRole("button", { name: "Unggah" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Data lama diganti.");
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/data/upload?replace=true",
      expect.objectContaining({ method: "POST" }),
    );
  });
});
