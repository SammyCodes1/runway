import {
  compareDecimal,
  divideRound,
  multiplyDecimal,
  subtractDecimal,
  sumDecimals,
} from "@/lib/decimal";
import { evaluatePolicy, type Policy, type PolicyHolding } from "@/lib/policy";
import { STABLE_MINTS } from "@/lib/stables";

export const BUY_USDC_MINT = STABLE_MINTS.USDC;

export type RebalanceHolding = {
  mint: string;
  symbol: string | null;
  valueUsd: string | null;
  priceUsd: string | null;
  amount: string | null;
  topPoolLiquidityUsd: string | null;
};

export type PlanStep = {
  sellMint: string;
  sellSymbol: string | null;
  sellValueUsd: string;
  sellAmount: string | null;
  buyMint: string;
  buySymbol: "USDC";
  expectedOutUsd: string;
  priceImpactPct: string | null;
  cappedByLiquidity: boolean;
  estimated: true;
  reason: string;
};

export type WeightRow = {
  mint: string;
  symbol: string | null;
  valueUsd: string;
  weightPct: string | null;
};

export type RebalancePlan = {
  steps: PlanStep[];
  before: Snapshot;
  after: Snapshot;
  unmet: string[];
  note: string;
};

type Snapshot = {
  stableUsd: string;
  runwayLabel: string;
  weights: WeightRow[];
};

type BookRow = {
  mint: string;
  symbol: string | null;
  valueUsd: string;
  originalValueUsd: string;
  priceUsd: string | null;
  amount: string | null;
  liquidityUsd: string | null;
  soldUsd: string;
};

const ESTIMATE_NOTE =
  "No Jupiter quote in this slice. The sell cap is top-pool reserve_in_usd times the max price impact percent. Expected USDC out equals the sell value. Both are estimates.";

function minDecimal(left: string, right: string): string {
  const order = compareDecimal(left, right);
  if (order === null || order === -1) {
    return left;
  }
  return right;
}

function positive(value: string | null): boolean {
  return value !== null && compareDecimal(value, "0") === 1;
}

function impactCap(liquidityUsd: string | null, maxImpactPct: string): string | null {
  if (liquidityUsd === null) {
    return null;
  }
  const product = multiplyDecimal(liquidityUsd, maxImpactPct);
  if (product === null) {
    return null;
  }
  return divideRound(product, "100", 8);
}

function impactPct(sellUsd: string, liquidityUsd: string | null): string | null {
  if (liquidityUsd === null) {
    return null;
  }
  const product = multiplyDecimal(sellUsd, "100");
  if (product === null) {
    return null;
  }
  return divideRound(product, liquidityUsd, 2);
}

function tokenAmount(row: BookRow, sellUsd: string): string | null {
  if (row.amount === null || row.priceUsd === null || !positive(row.originalValueUsd)) {
    return null;
  }
  const numerator = multiplyDecimal(row.amount, sellUsd);
  if (numerator === null) {
    return null;
  }
  return divideRound(numerator, row.originalValueUsd, 8);
}

function stableValue(rows: BookRow[], policy: Policy): string {
  const values = rows
    .filter((row) => policy.stableMints.includes(row.mint))
    .map((row) => row.valueUsd);
  return sumDecimals(values) ?? "0";
}

function snapshot(rows: BookRow[], total: string, policy: Policy): Snapshot {
  const holdings: PolicyHolding[] = rows.map((row) => ({
    mint: row.mint,
    symbol: row.symbol,
    valueUsd: row.valueUsd,
    topPoolLiquidityUsd: row.liquidityUsd,
  }));
  const evaluation = evaluatePolicy(holdings, total, policy);
  const weights = rows
    .filter((row) => positive(row.valueUsd))
    .map((row) => {
      const product = multiplyDecimal(row.valueUsd, "100");
      return {
        mint: row.mint,
        symbol: row.symbol,
        valueUsd: row.valueUsd,
        weightPct:
          product === null || total === "0" ? null : divideRound(product, total, 2),
      };
    })
    .sort((left, right) => {
      const order = compareDecimal(right.valueUsd, left.valueUsd);
      return order ?? 0;
    });
  return {
    stableUsd: stableValue(rows, policy),
    runwayLabel: evaluation.runwayLabel,
    weights,
  };
}

function ensureUsdc(rows: BookRow[]): BookRow[] {
  if (rows.some((row) => row.mint === BUY_USDC_MINT)) {
    return rows;
  }
  return [
    ...rows,
    {
      mint: BUY_USDC_MINT,
      symbol: "USDC",
      valueUsd: "0",
      originalValueUsd: "0",
      priceUsd: null,
      amount: null,
      liquidityUsd: null,
      soldUsd: "0",
    },
  ];
}

function addUsd(row: BookRow, amount: string): void {
  row.valueUsd = sumDecimals([row.valueUsd, amount]) ?? row.valueUsd;
}

function subtractUsd(row: BookRow, amount: string): void {
  row.valueUsd = subtractDecimal(row.valueUsd, amount) ?? row.valueUsd;
}

export function planRebalance(
  holdings: RebalanceHolding[],
  totalValueUsd: string | null,
  policy: Policy,
): RebalancePlan {
  const unmet: string[] = [];
  if (totalValueUsd === null || totalValueUsd === "0") {
    return {
      steps: [],
      before: { stableUsd: "0", runwayLabel: "Not available", weights: [] },
      after: { stableUsd: "0", runwayLabel: "Not available", weights: [] },
      unmet: ["A rebalance needs a treasury total above 0."],
      note: ESTIMATE_NOTE,
    };
  }

  let rows: BookRow[] = holdings
    .filter((holding) => holding.valueUsd !== null)
    .map((holding) => ({
      mint: holding.mint,
      symbol: holding.symbol,
      valueUsd: holding.valueUsd as string,
      originalValueUsd: holding.valueUsd as string,
      priceUsd: holding.priceUsd,
      amount: holding.amount,
      liquidityUsd: holding.topPoolLiquidityUsd,
      soldUsd: "0",
    }));
  rows = ensureUsdc(rows);
  const before = snapshot(rows, totalValueUsd, policy);
  const steps: PlanStep[] = [];

  const sell = (row: BookRow, desired: string, reason: string) => {
    if (!positive(desired)) {
      return;
    }
    const cap = impactCap(row.liquidityUsd, policy.maxPriceImpactPct);
    if (cap === null) {
      unmet.push(
        `${row.symbol ?? row.mint} has no top-pool reserve, so no estimated sell was drafted.`,
      );
      return;
    }
    const already = row.soldUsd;
    const room = subtractDecimal(cap, already);
    if (room === null || !positive(room)) {
      unmet.push(
        `${row.symbol ?? row.mint} is already at the estimated ${policy.maxPriceImpactPct}% reserve cap.`,
      );
      return;
    }
    const available = positive(row.valueUsd) ? row.valueUsd : "0";
    const sized = minDecimal(desired, minDecimal(available, room));
    if (!positive(sized)) {
      return;
    }
    const capped = compareDecimal(sized, desired) === -1;
    const usdc = rows.find((item) => item.mint === BUY_USDC_MINT);
    if (!usdc) {
      return;
    }
    subtractUsd(row, sized);
    addUsd(usdc, sized);
    row.soldUsd = sumDecimals([row.soldUsd, sized]) ?? sized;
    steps.push({
      sellMint: row.mint,
      sellSymbol: row.symbol,
      sellValueUsd: sized,
      sellAmount: tokenAmount(row, sized),
      buyMint: BUY_USDC_MINT,
      buySymbol: "USDC",
      expectedOutUsd: sized,
      priceImpactPct: impactPct(sized, row.liquidityUsd),
      cappedByLiquidity: capped,
      estimated: true,
      reason,
    });
  };

  for (const row of [...rows]) {
    if (policy.stableMints.includes(row.mint) || !positive(row.valueUsd)) {
      continue;
    }
    const keep = divideRound(
      multiplyDecimal(totalValueUsd, policy.maxSingleAssetPct) ?? "",
      "100",
      8,
    );
    const excess = keep === null ? null : subtractDecimal(row.valueUsd, keep);
    if (!positive(excess)) {
      continue;
    }
    sell(
      row,
      excess as string,
      `${row.symbol ?? row.mint} is above the ${policy.maxSingleAssetPct}% single-asset limit.`,
    );
  }

  const burn = policy.monthlyBurnUsd.trim();
  if (burn !== "" && burn !== "0") {
    const required = multiplyDecimal(policy.minRunwayMonths, burn);
    let guard = 0;
    while (required !== null && guard < rows.length + 1) {
      guard += 1;
      const shortfall = subtractDecimal(required, stableValue(rows, policy));
      if (!positive(shortfall)) {
        break;
      }
      const seller = rows
        .filter((row) => !policy.stableMints.includes(row.mint) && positive(row.valueUsd))
        .sort((left, right) => compareDecimal(right.valueUsd, left.valueUsd) ?? 0)[0];
      if (!seller) {
        unmet.push(`Runway still needs ${shortfall} USD and no non-stablecoin value is left to sell.`);
        break;
      }
      const beforeSteps = steps.length;
      sell(
        seller,
        shortfall as string,
        `Raise stablecoins toward ${policy.minRunwayMonths} months of runway.`,
      );
      if (steps.length === beforeSteps) {
        unmet.push(
          `Runway still needs ${shortfall} USD. The next largest holding could not be sold within the estimated reserve cap.`,
        );
        break;
      }
    }
  }

  for (const row of rows) {
    if (!positive(row.valueUsd) || row.liquidityUsd === null) {
      continue;
    }
    if (compareDecimal(row.liquidityUsd, policy.minLiquidityUsd) !== -1) {
      continue;
    }
    const beforeSteps = steps.length;
    sell(
      row,
      row.valueUsd,
      `${row.symbol ?? row.mint} is below the ${policy.minLiquidityUsd} USD liquidity minimum.`,
    );
    if (steps.length === beforeSteps && positive(row.valueUsd)) {
      unmet.push(
        `${row.symbol ?? row.mint} is still below the liquidity minimum and the estimated reserve cap allows no further sell.`,
      );
    }
  }

  const after = snapshot(rows, totalValueUsd, policy);
  const remaining = evaluatePolicy(
    rows.map((row) => ({
      mint: row.mint,
      symbol: row.symbol,
      valueUsd: positive(row.valueUsd) ? row.valueUsd : "0",
      topPoolLiquidityUsd: row.liquidityUsd,
    })),
    totalValueUsd,
    policy,
  );
  for (const breach of remaining.breaches) {
    unmet.push(breach.message);
  }

  return { steps, before, after, unmet, note: ESTIMATE_NOTE };
}
