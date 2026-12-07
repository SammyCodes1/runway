import {
  compareDecimal,
  divideRound,
  multiplyDecimal,
  subtractDecimal,
  sumDecimals,
} from "@/lib/decimal";

export type PolicyHolding = {
  mint: string;
  symbol: string | null;
  valueUsd: string | null;
  topPoolLiquidityUsd: string | null;
};

export type Policy = {
  minRunwayMonths: string;
  monthlyBurnUsd: string;
  maxSingleAssetPct: string;
  minLiquidityUsd: string;
  maxPriceImpactPct: string;
  stableMints: string[];
};

export type BreachSource = {
  label: string;
  value: string;
};

export type Breach = {
  kind: "runway" | "concentration" | "illiquid";
  token: string | null;
  current: string;
  limit: string;
  message: string;
  sources: BreachSource[];
};

export type PolicyResult = {
  runwayLabel: string;
  runwayNote: string | null;
  breaches: Breach[];
  unchecked: string[];
};

const NUMBER = /^(?:\d+)(?:\.\d+)?$/;

function tokenLabel(holding: PolicyHolding): string {
  if (holding.symbol && holding.symbol.trim() !== "") {
    return holding.symbol;
  }
  return holding.mint;
}

function isStable(holding: PolicyHolding, policy: Policy): boolean {
  return policy.stableMints.includes(holding.mint);
}

function positiveValue(value: string | null): boolean {
  return value !== null && compareDecimal(value, "0") === 1;
}

export function evaluatePolicy(
  holdings: PolicyHolding[],
  totalValueUsd: string | null,
  policy: Policy,
): PolicyResult {
  const breaches: Breach[] = [];
  const unchecked: string[] = [];

  const burn = policy.monthlyBurnUsd.trim();
  const minMonths = policy.minRunwayMonths.trim();
  const maxPct = policy.maxSingleAssetPct.trim();
  const minLiquidity = policy.minLiquidityUsd.trim();

  const stables = holdings.filter((holding) => isStable(holding, policy));
  const unpricedStables = stables.filter((holding) => holding.valueUsd === null);
  const pricedStableValues = stables
    .map((holding) => holding.valueUsd)
    .filter((value): value is string => value !== null);
  const stableValueUsd =
    unpricedStables.length === 0 ? sumDecimals(pricedStableValues) : null;

  let runwayLabel = "Not available";
  let runwayNote: string | null = null;

  if (burn === "" || burn === "0") {
    runwayLabel = "Set a monthly burn";
    runwayNote = "Runway months are stablecoin value divided by monthly burn.";
  } else if (!NUMBER.test(burn) || !NUMBER.test(minMonths)) {
    runwayNote = "Minimum runway and monthly burn must be numbers that are zero or greater.";
  } else if (unpricedStables.length > 0 || stableValueUsd === null) {
    runwayNote =
      "At least one stablecoin has no USD value, so runway is not calculated.";
  } else {
    const months = divideRound(stableValueUsd, burn, 2);
    const required = multiplyDecimal(minMonths, burn);
    const shortfall =
      required === null ? null : subtractDecimal(required, stableValueUsd);
    if (months === null || required === null || shortfall === null) {
      runwayNote = "Runway could not be calculated from these figures.";
    } else {
      runwayLabel = `${months} months`;
      const short = compareDecimal(shortfall, "0");
      if (short === 1) {
        breaches.push({
          kind: "runway",
          token: null,
          current: months,
          limit: minMonths,
          message: `Runway is ${months} months, below your ${minMonths}-month minimum. You would need ${shortfall} USD more in stablecoins.`,
          sources: [
            { label: "Stablecoin value USD", value: stableValueUsd },
            { label: "Monthly burn USD", value: burn },
            { label: "Months shown", value: `${months}, rounded half up to 2 decimal places` },
            { label: "Minimum months", value: minMonths },
            { label: "Stablecoins required USD", value: required },
            { label: "Shortfall USD", value: shortfall },
          ],
        });
      }
    }
  }

  if (totalValueUsd === null) {
    unchecked.push(
      "Concentration is not available because the treasury total is not available.",
    );
  } else if (!NUMBER.test(maxPct)) {
    unchecked.push("Maximum single-asset weight must be a number from 0 to 100.");
  } else if (compareDecimal(maxPct, "0") === -1 || compareDecimal(maxPct, "100") === 1) {
    unchecked.push("Maximum single-asset weight must be a number from 0 to 100.");
  } else if (totalValueUsd !== "0") {
    const unpriced = holdings.filter(
      (holding) => !isStable(holding, policy) && holding.valueUsd === null,
    );
    if (unpriced.length > 0) {
      unchecked.push(
        `${unpriced.length} holding${unpriced.length === 1 ? "" : "s"} ha${unpriced.length === 1 ? "s" : "ve"} no USD value, so ${unpriced.length === 1 ? "it is" : "they are"} left out of the concentration check.`,
      );
    }
    for (const holding of holdings) {
      if (isStable(holding, policy) || holding.valueUsd === null) {
        continue;
      }
      const weight = divideRound(
        multiplyDecimal(holding.valueUsd, "100") ?? "",
        totalValueUsd,
        2,
      );
      const overweight = compareDecimal(
        multiplyDecimal(holding.valueUsd, "100") ?? "",
        multiplyDecimal(totalValueUsd, maxPct) ?? "",
      );
      if (weight === null || overweight === null) {
        continue;
      }
      if (overweight === 1) {
        const label = tokenLabel(holding);
        breaches.push({
          kind: "concentration",
          token: label,
          current: weight,
          limit: maxPct,
          message: `${label} is ${weight}% of the treasury, above your ${maxPct}% maximum for a single asset.`,
          sources: [
            { label: "Token", value: holding.mint },
            { label: "Value USD", value: holding.valueUsd },
            { label: "Treasury total USD", value: totalValueUsd },
            { label: "Weight", value: `${weight}%, rounded half up to 2 decimal places` },
            { label: "Maximum percent", value: maxPct },
            { label: "Stablecoins", value: "Excluded from this rule" },
          ],
        });
      }
    }
  }

  if (!NUMBER.test(minLiquidity)) {
    unchecked.push("Minimum liquidity must be a number that is zero or greater.");
  } else {
    const missingLiquidity = holdings.filter(
      (holding) => holding.topPoolLiquidityUsd === null,
    );
    if (missingLiquidity.length > 0) {
      unchecked.push(
        "Top-pool liquidity is not loaded, so the minimum-liquidity rule was not applied to holdings without that figure.",
      );
    }
    for (const holding of holdings) {
      if (holding.topPoolLiquidityUsd === null || !positiveValue(holding.valueUsd)) {
        continue;
      }
      const below = compareDecimal(holding.topPoolLiquidityUsd, minLiquidity);
      if (below === -1) {
        const label = tokenLabel(holding);
        breaches.push({
          kind: "illiquid",
          token: label,
          current: holding.topPoolLiquidityUsd,
          limit: minLiquidity,
          message: `${label} has ${holding.topPoolLiquidityUsd} USD in its top pool, below your ${minLiquidity} USD minimum.`,
          sources: [
            { label: "Token", value: holding.mint },
            { label: "Top pool liquidity USD", value: holding.topPoolLiquidityUsd },
            { label: "Minimum liquidity USD", value: minLiquidity },
          ],
        });
      }
    }
  }

  return { runwayLabel, runwayNote, breaches, unchecked };
}
