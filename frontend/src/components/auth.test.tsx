import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { tokenStore } from "../api/client";
import { AuthProvider } from "./AuthContext";
import { RequireAuth } from "./RequireAuth";

function mockFetch(routes: Record<string, { status: number; body: unknown }>) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const r = routes[url] ?? { status: 404, body: {} };
      return new Response(JSON.stringify(r.body), { status: r.status });
    }),
  );
}

const viewer = { id: 1, username: "v", full_name: "", role: "viewer", is_active: true, created_at: "" };

afterEach(() => {
  vi.unstubAllGlobals();
  tokenStore.clear();
});

describe("RequireAuth", () => {
  it("mengarahkan tamu ke halaman masuk", () => {
    render(
      <MemoryRouter initialEntries={["/panel"]}>
        <AuthProvider>
          <App />
        </AuthProvider>
      </MemoryRouter>,
    );
    expect(screen.getByRole("heading", { name: /Masuk ke SIPANTAU-Palu/ })).toBeInTheDocument();
  });

  it("menolak peran yang tidak diizinkan", async () => {
    tokenStore.set("t");
    mockFetch({ "/api/auth/me": { status: 200, body: viewer } });
    render(
      <MemoryRouter>
        <AuthProvider>
          <RequireAuth roles={["admin"]}>
            <p>rahasia admin</p>
          </RequireAuth>
        </AuthProvider>
      </MemoryRouter>,
    );
    expect(await screen.findByRole("alert")).toHaveTextContent("tidak memiliki hak akses");
    expect(screen.queryByText("rahasia admin")).not.toBeInTheDocument();
  });
});

describe("LoginPage", () => {
  it("menampilkan pesan galat dari server", async () => {
    mockFetch({ "/api/auth/login": { status: 401, body: { detail: "Nama pengguna atau kata sandi salah." } } });
    render(
      <MemoryRouter initialEntries={["/masuk"]}>
        <AuthProvider>
          <App />
        </AuthProvider>
      </MemoryRouter>,
    );
    await userEvent.type(screen.getByLabelText("Nama pengguna"), "x");
    await userEvent.type(screen.getByLabelText("Kata sandi"), "y");
    await userEvent.click(screen.getByRole("button", { name: "Masuk" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("kata sandi salah");
  });
});
