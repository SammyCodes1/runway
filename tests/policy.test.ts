import { describe, expect, it } from "vitest";

import { evaluatePolicy, type Policy, type PolicyHolding } from "@/lib/policy";

const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const USDT = "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB";
const SOL = "native";

function policy(overrides: Partial<Policy> = {}): Policy {
  return {
    minRunwayMonths: "6",
    monthlyBurnUsd: "1000",
    maxSingleAssetPct: "40",
    minLiquidityUsd: "50000",
    maxPriceImpactPct: "1",
    stableMints: [USDC, USDT],
    ...overrides,
  };
}

function holding(overrides: Partial<PolicyHolding> = {}): PolicyHolding {
  return {
    mint: SOL,
    symbol: "SOL",
    valueUsd: "100",
    topPoolLiquidityUsd: null,
    ...overrides,
  };
}

describe("evaluatePolicy", () => {
  it("treats an empty wallet with a burn as zero months of runway", () => {
    const result = evaluatePolicy([], "0", policy());
    expect(result.runwayLabel).toBe("0 months");
    expect(result.breaches).toHaveLength(1);
    expect(result.breaches[0]?.kind).toBe("runway");
    expect(result.breaches[0]?.message).toContain("0 months");
    expect(result.breaches[0]?.message).toContain("6000 USD");
  });

  it("does not flag concentration when every priced holding is a stablecoin", () => {
    const result = evaluatePolicy(
      [
        holding({ mint: USDC, symbol: "USDC", valueUsd: "12000" }),
        holding({ mint: USDT, symbol: "USDT", valueUsd: "3000" }),
      ],
      "15000",
      policy({ monthlyBurnUsd: "1000" }),
    );
    expect(result.runwayLabel).toBe("15 months");
    expect(result.breaches).toHaveLength(0);
  });

  it("flags a treasury that is one non-stable asset", () => {
    const result = evaluatePolicy(
      [holding({ valueUsd: "100", topPoolLiquidityUsd: "1000000" })],
      "100",
      policy({ monthlyBurnUsd: "0" }),
    );
    expect(result.breaches.map((breach) => breach.kind)).toEqual(["concentration"]);
    expect(result.breaches[0]?.current).toBe("100");
    expect(result.breaches[0]?.limit).toBe("40");
    expect(result.breaches[0]?.message).toContain("SOL is 100%");
  });

  it("does not invent a runway breach when burn is zero", () => {
    const result = evaluatePolicy(
      [holding({ mint: USDC, symbol: "USDC", valueUsd: "5000" })],
      "5000",
      policy({ monthlyBurnUsd: "0" }),
    );
    expect(result.runwayLabel).toBe("Set a monthly burn");
    expect(result.breaches).toHaveLength(0);
  });

  it("flags an illiquid token and skips a token whose liquidity is missing", () => {
    const result = evaluatePolicy(
      [
        holding({
          mint: "thin",
          symbol: "THIN",
          valueUsd: "10",
          topPoolLiquidityUsd: "1000",
        }),
        holding({
          mint: USDC,
          symbol: "USDC",
          valueUsd: "100000",
          topPoolLiquidityUsd: null,
        }),
      ],
      "100010",
      policy({ monthlyBurnUsd: "1000", maxSingleAssetPct: "40" }),
    );
    const illiquid = result.breaches.filter((breach) => breach.kind === "illiquid");
    expect(illiquid).toHaveLength(1);
    expect(illiquid[0]?.token).toBe("THIN");
    expect(illiquid[0]?.current).toBe("1000");
    expect(illiquid[0]?.limit).toBe("50000");
    expect(result.unchecked.some((note) => note.includes("not loaded"))).toBe(true);
  });

  it("rounds runway months half up and keeps the shortfall exact", () => {
    const result = evaluatePolicy(
      [holding({ mint: USDC, symbol: "USDC", valueUsd: "100" })],
      "100",
      policy({ monthlyBurnUsd: "30", minRunwayMonths: "6" }),
    );
    expect(result.runwayLabel).toBe("3.33 months");
    expect(result.breaches[0]?.message).toContain("3.33 months");
    expect(result.breaches[0]?.message).toContain("80 USD");
    expect(result.breaches[0]?.sources.find((source) => source.label === "Shortfall USD")?.value).toBe(
      "80",
    );
  });

  it("does not flag a non-stable asset that sits exactly on the maximum weight", () => {
    const result = evaluatePolicy(
      [
        holding({ valueUsd: "40" }),
        holding({ mint: USDC, symbol: "USDC", valueUsd: "60" }),
      ],
      "100",
      policy({ monthlyBurnUsd: "0" }),
    );
    expect(result.breaches.filter((breach) => breach.kind === "concentration")).toHaveLength(0);
  });
});
