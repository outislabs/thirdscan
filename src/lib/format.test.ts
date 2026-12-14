import { describe, expect, it } from "vitest";
import { formatPrice, sameLabel, splitFigure, updatedLabel } from "./format";

describe("formatPrice", () => {
  it("uses subscript zeros from three leading zeros", () => {
    expect(formatPrice(0.0004967)).toBe("$0.0₃4967");
    expect(formatPrice(0.00000001234)).toBe("$0.0₇1234");
    expect(formatPrice(0.000012)).toBe("$0.0₄1200");
  });

  it("keeps ordinary precision above that", () => {
    expect(formatPrice(0.004967)).toBe("$0.004967");
    expect(formatPrice(0.01007)).toBe("$0.01007");
    expect(formatPrice(1.234)).toBe("$1.234");
    expect(formatPrice(1234.5)).toBe("$1,234.50");
    expect(formatPrice(0)).toBe("$0");
    expect(formatPrice(null)).toBe("—");
  });
});

describe("sameLabel", () => {
  it("treats case, a leading $ and spacing as the same", () => {
    expect(sameLabel("BONK", "Bonk")).toBe(true);
    expect(sameLabel("$WIF", "wif")).toBe(true);
    expect(sameLabel("Pippin", "pippin")).toBe(true);
    expect(sameLabel("Jupiter", "JUP")).toBe(false);
  });
});

describe("updatedLabel", () => {
  const now = Date.parse("2026-12-07T12:00:00Z");

  it("says just now for fresh or slightly future timestamps", () => {
    expect(updatedLabel("2026-12-07T12:00:05Z", now)).toBe("Updated just now");
    expect(updatedLabel("2026-12-07T11:59:30Z", now)).toBe("Updated just now");
  });

  it("gives the age otherwise", () => {
    expect(updatedLabel("2026-12-07T11:55:00Z", now)).toBe("Updated 5m ago");
    expect(updatedLabel("2026-12-07T09:00:00Z", now)).toBe("Updated 3h ago");
    expect(updatedLabel(null, now)).toBe("Updated recently");
  });
});

describe("splitFigure", () => {
  it("separates the words before the first number", () => {
    expect(splitFigure("Memes -4.3 pts")).toEqual({ subject: "Memes", figure: "-4.3 pts" });
    expect(splitFigure("BRUME 63/100")).toEqual({ subject: "BRUME", figure: "63/100" });
    expect(splitFigure("$145M")).toEqual({ subject: "", figure: "$145M" });
    expect(splitFigure("No data")).toEqual({ subject: "", figure: "No data" });
  });
});
