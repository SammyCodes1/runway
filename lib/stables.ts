// Circle's published Solana USDC mint:
// https://developers.circle.com/stablecoins/usdc-contract-addresses
// Tether's Solana contract recorded by CoinGecko for coin id "tether":
// https://api.coingecko.com/api/v3/coins/tether platforms.solana
export const STABLE_MINTS = {
  USDC: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  USDT: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
} as const;

const stableMintSet = new Set<string>(Object.values(STABLE_MINTS));

export function isStableMint(mint: string): boolean {
  return stableMintSet.has(mint);
}
