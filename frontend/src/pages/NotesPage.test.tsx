import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";

function stub() {
  const routes: Record<string, { status: number; body: unknown }> = {
    "/api/commodities": { status: 200, body: [{ id: 5, kode: "CABAI_RAWIT", nama: "Cabai Rawit" }] },
    "/api/notes": {
      status: 200,
      body: [
        { id: 1, commodity_id: 5, komoditas: "Cabai Rawit", tanggal: "2026-07-10", catatan: "Pasokan turun.", penulis: "TPID Kota Palu", created_at: "" },
      ],
    },
  };
  const fn = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === "/api/notes" && init?.method === "POST") {
      return new Response(
        JSON.stringify({ id: 2, commodity_id: 5, komoditas: "Cabai Rawit", tanggal: "2026-07-20", catatan: "Hujan lebat.", penulis: "TPID Kota Palu", created_at: "" }),
        { status: 201 },
      );
    }
    if (url === "/api/notes/1" && init?.method === "PUT") {
      return new Response(
        JSON.stringify({ id: 1, commodity_id: 5, komoditas: "Cabai Rawit", tanggal: "2026-07-10", catatan: "Pasokan pulih.", penulis: "TPID Kota Palu", created_at: "" }),
        { status: 200 },
      );
    }
    if (url === "/api/notes/1" && init?.method === "DELETE") {
      return new Response(null, { status: 204 });
    }
    const r = routes[url] ?? { status: 404, body: {} };
    return new Response(JSON.stringify(r.body), { status: r.status });
  });
  vi.stubGlobal("fetch", fn);
  return fn;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("NotesPage", () => {
  it("dapat menambahkan, mengedit, dan menghapus catatan lapangan tanpa login", async () => {
    const fetchMock = stub();
    render(
      <MemoryRouter initialEntries={["/catatan"]}>
        <App />
      </MemoryRouter>,
    );
    const textarea = await screen.findByLabelText("Catatan");
    await userEvent.type(textarea, "Hujan lebat.");
    await userEvent.click(screen.getByRole("button", { name: "Simpan catatan" }));
    expect(fetchMock).toHaveBeenCalledWith("/api/notes", expect.objectContaining({ method: "POST" }));

    await userEvent.click(await screen.findByRole("button", { name: "Edit" }));
    const editArea = screen.getByLabelText("Edit isi catatan");
    await userEvent.clear(editArea);
    await userEvent.type(editArea, "Pasokan pulih.");
    await userEvent.click(screen.getByRole("button", { name: "Simpan perubahan" }));
    expect(fetchMock).toHaveBeenCalledWith("/api/notes/1", expect.objectContaining({ method: "PUT" }));

    await userEvent.click(await screen.findByRole("button", { name: "Hapus" }));
    await userEvent.click(screen.getByRole("button", { name: "Ya, hapus" }));
    expect(fetchMock).toHaveBeenCalledWith("/api/notes/1", expect.objectContaining({ method: "DELETE" }));
  });
});
