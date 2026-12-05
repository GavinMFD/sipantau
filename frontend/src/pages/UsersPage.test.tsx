import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { tokenStore } from "../api/client";
import { AuthProvider } from "../components/AuthContext";

afterEach(() => {
  vi.unstubAllGlobals();
  tokenStore.clear();
});

describe("UsersPage", () => {
  it("non-admin ditolak di halaman pengguna dan menu disembunyikan", async () => {
    tokenStore.set("t");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({ id: 2, username: "a", full_name: "", role: "analis", is_active: true, created_at: "" }),
          { status: 200 },
        ),
      ),
    );
    render(
      <MemoryRouter initialEntries={["/pengguna"]}>
        <AuthProvider>
          <App />
        </AuthProvider>
      </MemoryRouter>,
    );
    expect(await screen.findByRole("alert")).toHaveTextContent("tidak memiliki hak akses");
    expect(screen.queryByRole("link", { name: "Pengguna" })).not.toBeInTheDocument();
  });

  it("admin melihat daftar pengguna dan dapat menambah pengguna baru", async () => {
    tokenStore.set("t");
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/auth/me") {
        return new Response(
          JSON.stringify({ id: 1, username: "admin", full_name: "Admin", role: "admin", is_active: true, created_at: "" }),
          { status: 200 },
        );
      }
      if (url === "/api/users" && init?.method === "POST") {
        return new Response(
          JSON.stringify({ id: 2, username: "viewer1", full_name: "Budi", role: "viewer", is_active: true, created_at: "" }),
          { status: 201 },
        );
      }
      if (url === "/api/users/2" && init?.method === "PATCH") {
        return new Response(
          JSON.stringify({ id: 2, username: "viewer1", full_name: "Budi", role: "viewer", is_active: false, created_at: "" }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify([
          { id: 1, username: "admin", full_name: "Admin", role: "admin", is_active: true, created_at: "" },
          { id: 2, username: "viewer1", full_name: "Budi", role: "viewer", is_active: true, created_at: "" },
        ]),
        { status: 200 },
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <MemoryRouter initialEntries={["/pengguna"]}>
        <AuthProvider>
          <App />
        </AuthProvider>
      </MemoryRouter>,
    );
    expect(await screen.findByRole("link", { name: "Pengguna" })).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Nama pengguna"), "viewer2");
    await userEvent.type(screen.getByLabelText("Kata sandi (min. 8 karakter)"), "katasandi1");
    await userEvent.click(screen.getByRole("button", { name: "Tambah pengguna" }));
    expect(fetchMock).toHaveBeenCalledWith("/api/users", expect.objectContaining({ method: "POST" }));

    await userEvent.click(await screen.findByRole("button", { name: "Nonaktifkan" }));
    await userEvent.click(screen.getByRole("button", { name: "Ya, nonaktifkan" }));
    expect(fetchMock).toHaveBeenCalledWith("/api/users/2", expect.objectContaining({ method: "PATCH" }));
  });
});
