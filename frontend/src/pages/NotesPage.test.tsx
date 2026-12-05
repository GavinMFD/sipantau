import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { tokenStore } from "../api/client";
import { AuthProvider } from "../components/AuthContext";

function stub(role: "viewer" | "analis") {
  const routes: Record<string, { status: number; body: unknown }> = {
    "/api/auth/me": { status: 200, body: { id: 1, username: "u", full_name: "U", role, is_active: true, created_at: "" } },
    "/api/commodities": { status: 200, body: [{ id: 5, kode: "CABAI_RAWIT", nama: "Cabai Rawit" }] },
    "/api/notes": {
      status: 200,
      body: [
        { id: 1, commodity_id: 5, komoditas: "Cabai Rawit", tanggal: "2026-07-10", catatan: "Pasokan turun.", user_id: 1, penulis: "Analis", created_at: "" },
      ],
    },
  };
  const fn = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === "/api/notes" && init?.method === "POST") {
      return new Response(
        JSON.stringify({ id: 2, commodity_id: 5, komoditas: "Cabai Rawit", tanggal: "2026-07-20", catatan: "Hujan lebat.", user_id: 1, penulis: "U", created_at: "" }),
        { status: 201 },
      );
    }
    if (url === "/api/notes/1" && init?.method === "PUT") {
      return new Response(
        JSON.stringify({ id: 1, commodity_id: 5, komoditas: "Cabai Rawit", tanggal: "2026-07-10", catatan: "Pasokan pulih.", user_id: 1, penulis: "Analis", created_at: "" }),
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
  tokenStore.clear();
});

describe("NotesPage", () => {
  it("viewer melihat catatan tetapi tidak melihat form tambah catatan", async () => {
    tokenStore.set("t");
    stub("viewer");
    render(
      <MemoryRouter initialEntries={["/catatan"]}>
        <AuthProvider>
          <App />
        </AuthProvider>
      </MemoryRouter>,
    );
    expect(await screen.findByText("Pasokan turun.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Simpan catatan" })).not.toBeInTheDocument();
  });

  it("analis dapat menambahkan catatan lapangan", async () => {
    tokenStore.set("t");
    const fetchMock = stub("analis");
    render(
      <MemoryRouter initialEntries={["/catatan"]}>
        <AuthProvider>
          <App />
        </AuthProvider>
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
