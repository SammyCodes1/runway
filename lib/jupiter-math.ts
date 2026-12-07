// Jupiter's /order examples use this mint for SOL.
export const JUPITER_SOL_MINT = "So11111111111111111111111111111111111111112";
const COINGECKO_NATIVE_SOL = "11111111111111111111111111111111";

export function jupiterMint(mint: string): string {
  if (mint === "native" || mint === COINGECKO_NATIVE_SOL) {
    return JUPITER_SOL_MINT;
  }
  return mint;
}

// priceImpact is percentage points. -0.1 means -0.1%.
export function impactWithinCap(priceImpact: number, maxPriceImpactPct: string): boolean | null {
  const max = Number(maxPriceImpactPct);
  if (!Number.isFinite(priceImpact) || !Number.isFinite(max)) {
    return null;
  }
  return Math.abs(priceImpact) <= max;
}

export function halfRaw(amount: string): string | null {
  if (!/^\d+$/.test(amount)) {
    return null;
  }
  const next = BigInt(amount) / BigInt(2);
  if (next <= BigInt(0)) {
    return null;
  }
  return next.toString();
}
