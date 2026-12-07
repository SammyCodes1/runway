import "server-only";

import { getHoldings } from "@/lib/holdings";
import { evaluatePolicy, type PolicyHolding, type PolicyResult } from "@/lib/policy";
import { STABLE_MINTS } from "@/lib/stables";
import { z } from "zod";

export const checkBodySchema = z.object({
  address: z.string().trim().min(1),
  minRunwayMonths: z.string().trim().default("6"),
  monthlyBurnUsd: z.string().trim().default("0"),
  maxSingleAssetPct: z.string().trim().default("40"),
  minLiquidityUsd: z.string().trim().default("50000"),
  maxPriceImpactPct: z.string().trim().default("1"),
  stableMints: z.array(z.string().trim().min(1)).optional(),
});

export type CheckInput = z.infer<typeof checkBodySchema>;

export type CheckSuccess = {
  ok: true;
  address: string;
  totalValueUsd: string | null;
} & PolicyResult;

export type CheckFailure = {
  ok: false;
  reason: string;
};

export function resolvedStableMints(input: CheckInput): string[] {
  return input.stableMints ?? [STABLE_MINTS.USDC, STABLE_MINTS.USDT];
}

export async function runPolicyCheck(input: CheckInput): Promise<CheckSuccess | CheckFailure> {
  const holdingsResult = await getHoldings(input.address);
  if (!holdingsResult.ok) {
    return holdingsResult;
  }

  const holdings: PolicyHolding[] = holdingsResult.holdings.map((holding) => ({
    mint: holding.mint,
    symbol: holding.symbol,
    valueUsd: holding.valueUsd,
    topPoolLiquidityUsd: holding.topPoolLiquidityUsd,
  }));
  const evaluation = evaluatePolicy(holdings, holdingsResult.totalValueUsd, {
    minRunwayMonths: input.minRunwayMonths,
    monthlyBurnUsd: input.monthlyBurnUsd,
    maxSingleAssetPct: input.maxSingleAssetPct,
    minLiquidityUsd: input.minLiquidityUsd,
    maxPriceImpactPct: input.maxPriceImpactPct,
    stableMints: resolvedStableMints(input),
  });

  return {
    ok: true,
    address: holdingsResult.address,
    totalValueUsd: holdingsResult.totalValueUsd,
    ...evaluation,
  };
}
