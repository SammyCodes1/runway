import { describe, expect, it } from "vitest";

import { uiToRaw } from "@/lib/decimal";
import { halfRaw, impactWithinCap, jupiterMint } from "@/lib/jupiter-math";

describe("Jupiter price impact", () => {
  it("treats priceImpact as percentage points", () => {
    expect(impactWithinCap(-0.1, "1")).toBe(true);
    expect(impactWithinCap(-1.5, "1")).toBe(false);
    expect(impactWithinCap(1, "1")).toBe(true);
  });

  it("halves a raw amount until it would hit zero", () => {
    expect(halfRaw("1000")).toBe("500");
    expect(halfRaw("1")).toBe(null);
  });

  it("maps CoinGecko native SOL onto Jupiter's documented SOL mint", () => {
    expect(jupiterMint("11111111111111111111111111111111")).toBe(
      "So11111111111111111111111111111111111111112",
    );
    expect(jupiterMint("native")).toBe("So11111111111111111111111111111111111111112");
  });

  it("converts a token amount into raw units", () => {
    expect(uiToRaw("1.5", 6)).toBe("1500000");
    expect(uiToRaw("0.9595211", 6)).toBe("959521");
  });
});
