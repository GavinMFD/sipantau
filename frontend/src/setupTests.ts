import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

afterEach(cleanup); // tanpa `globals: true`, RTL tidak membersihkan DOM otomatis

// Recharts ResponsiveContainer memakai ResizeObserver yang tidak ada di jsdom.
if (typeof globalThis.ResizeObserver === "undefined") {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}
