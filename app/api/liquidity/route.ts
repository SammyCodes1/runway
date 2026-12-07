import { getHoldings } from "@/lib/holdings";

export async function GET(request: Request) {
  const address = new URL(request.url).searchParams.get("address") ?? "";
  const result = await getHoldings(address);
  if (!result.ok) {
    return Response.json(result);
  }

  return Response.json({
    ok: true,
    address: result.address,
    tokens: result.holdings
      .filter((holding) => holding.valueUsd !== null)
      .map((holding) => ({
        mint: holding.mint,
        symbol: holding.symbol,
        topPoolLiquidityUsd: holding.topPoolLiquidityUsd,
        topPoolAddress: holding.topPoolAddress,
        topPoolName: holding.topPoolName,
        reason: holding.topPoolLiquidityUsd === null ? holding.liquidityReason : null,
      })),
  });
}
