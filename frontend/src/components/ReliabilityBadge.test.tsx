import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ReliabilityBadge } from "./ReliabilityBadge";

describe("ReliabilityBadge", () => {
  it("menampilkan lencana Keandalan rendah beserta alasan", () => {
    const { container } = render(
      <ReliabilityBadge
        keandalan={{
          rendah: true,
          alasan: ["Interval kepercayaan 95% mencakup nol."],
        }}
        showReasons
      />,
    );
    expect(screen.getByRole("status")).toHaveTextContent("Keandalan rendah");
    expect(screen.getByText("Interval kepercayaan 95% mencakup nol.")).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/akurat/i);
  });

  it("tidak pernah melabeli peramalan sebagai akurat meskipun tidak rendah", () => {
    const { container } = render(
      <ReliabilityBadge keandalan={{ rendah: false, alasan: [] }} showReasons />,
    );
    expect(screen.queryByText("Keandalan rendah")).not.toBeInTheDocument();
    expect(container.textContent).not.toMatch(/akurat/i);
  });
});
