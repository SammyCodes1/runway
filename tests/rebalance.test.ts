import { describe, expect, it } from "vitest";

import { planRebalance, type RebalanceHolding } from "@/lib/rebalance";
import type { Policy } from "@/lib/policy";

const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const SOL = "So11111111111111111111111111111111111111112";
const OTHER = "otherMint";

function policy(overrides: Partial<Policy> = {}): Policy {
  return {
    minRunwayMonths: "6",
    monthlyBurnUsd: "0",
    maxSingleAssetPct: "40",
    minLiquidityUsd: "50000",
    maxPriceImpactPct: "1",
    stableMints: [USDC],
    ...overrides,
  };
}

function row(overrides: Partial<RebalanceHolding> = {}): RebalanceHolding {
  return {
    mint: SOL,
    symbol: "SOL",
    valueUsd: "70",
    priceUsd: "10",
    amount: "7",
    topPoolLiquidityUsd: "100000",
    ...overrides,
  };
}

describe("planRebalance", () => {
  it("sells the value above the single-asset limit when the pool can take it", () => {
    // 70 - 40% of 100 = 30. Cap is 1% of 100000 = 1000, so the full 30 is sold.
    const plan = planRebalance(
      [row(), row({ mint: USDC, symbol: "USDC", valueUsd: "30", amount: "30", priceUsd: "1" })],
      "100",
      policy(),
    );
    expect(plan.steps).toHaveLength(1);
    expect(plan.steps[0]).toMatchObject({
      sellMint: SOL,
      sellValueUsd: "30",
      sellAmount: "3",
      buyMint: USDC,
      expectedOutUsd: "30",
      cappedByLiquidity: false,
      priceImpactPct: "0.03",
    });
    expect(plan.after.weights.find((item) => item.mint === SOL)?.weightPct).toBe("40");
    expect(plan.unmet).toHaveLength(0);
  });

  it("stops at the reserve cap and says the limit is not fully met", () => {
    // Excess is 30. Cap is 1% of 1000 = 10. After the sell, SOL is 60% of 100.
    const plan = planRebalance(
      [row({ topPoolLiquidityUsd: "1000" }), row({ mint: USDC, symbol: "USDC", valueUsd: "30", amount: "30", priceUsd: "1" })],
      "100",
      policy(),
    );
    expect(plan.steps[0]).toMatchObject({
      sellValueUsd: "10",
      sellAmount: "1",
      cappedByLiquidity: true,
      priceImpactPct: "1",
    });
    expect(plan.after.weights.find((item) => item.mint === SOL)?.valueUsd).toBe("60");
    expect(plan.unmet.some((note) => note.includes("60%"))).toBe(true);
  });

  it("raises a runway shortfall from the largest non-stablecoin first", () => {
    // Required stablecoins are 6 * 10 = 60. OTHER is smaller than SOL, so SOL is sold.
    const plan = planRebalance(
      [
        row({ valueUsd: "80", amount: "8", topPoolLiquidityUsd: "1000000" }),
        row({ mint: OTHER, symbol: "OTHER", valueUsd: "20", amount: "20", priceUsd: "1", topPoolLiquidityUsd: "1000000" }),
      ],
      "100",
      policy({ monthlyBurnUsd: "10", maxSingleAssetPct: "100" }),
    );
    expect(plan.steps.map((step) => step.sellMint)).toEqual([SOL]);
    expect(plan.steps[0]?.sellValueUsd).toBe("60");
    expect(plan.after.stableUsd).toBe("60");
    expect(plan.after.runwayLabel).toBe("6 months");
  });

  it("does not draft a runway sell when burn is zero", () => {
    const plan = planRebalance(
      [row({ valueUsd: "10", amount: "1", topPoolLiquidityUsd: "100000" })],
      "10",
      policy({ maxSingleAssetPct: "100" }),
    );
    expect(plan.steps).toHaveLength(0);
    expect(plan.before.runwayLabel).toBe("Set a monthly burn");
  });

  it("rounds a partial cap to the reserve percent", () => {
    // Keep 25% of 30 = 7.5. Excess = 2.5. Cap is 1% of 3 = 0.03.
    const plan = planRebalance(
      [row({ valueUsd: "10", amount: "10", priceUsd: "1", topPoolLiquidityUsd: "3" })],
      "30",
      policy({ maxSingleAssetPct: "25" }),
    );
    expect(plan.steps[0]?.sellValueUsd).toBe("0.03");
    expect(plan.steps[0]?.cappedByLiquidity).toBe(true);
    expect(plan.steps[0]?.priceImpactPct).toBe("1");
  });
});
