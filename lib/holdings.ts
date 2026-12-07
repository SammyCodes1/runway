import "server-only";

import { io } from "next/cache";

import {
  getOnchainTokenPrices,
  getSolPriceUsd,
  getTopPool,
  getWalletBalances,
  type WalletHoldingRow,
} from "@/lib/coingecko";
import { multiplyDecimal, percentOf, rawToDecimal, sumDecimals } from "@/lib/decimal";
import { readRpcBalances, readSolanaAddress, TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID } from "@/lib/solana";
import { isStableMint } from "@/lib/stables";

export type SourceDetail = {
  label: string;
  value: string;
};

export type HoldingView = {
  mint: string;
  symbol: string | null;
  name: string | null;
  amount: string | null;
  decimals: number | null;
  priceUsd: string | null;
  valueUsd: string | null;
  isStable: boolean;
  allocationPct: string | null;
  topPoolLiquidityUsd: string | null;
  topPoolAddress: string | null;
  topPoolName: string | null;
  liquidityReason: string;
  sources: SourceDetail[];
};

export type HoldingsResult =
  | {
      ok: true;
      address: string;
      balanceSource: "coingecko-wallet" | "solana-rpc";
      fallbackReason: string | null;
      totalValueUsd: string | null;
      totalValueNote: string | null;
      totalHoldings: number | null;
      incomplete: boolean;
      incompleteReason: string | null;
      stableValueUsd: string | null;
      stableSharePct: string | null;
      stableNote: string | null;
      unpricedCount: number;
      holdings: HoldingView[];
      runwayMessage: "Set a monthly burn";
      usesOnchainCoinGecko: boolean;
      summarySources: SourceDetail[];
    }
  | {
      ok: false;
      reason: string;
    };

const LIQUIDITY_REASON =
  "Top-pool liquidity is not loaded yet. A reserve across all pools is a different figure and is listed in the source when CoinGecko returned it.";

function walletAmount(row: WalletHoldingRow): string | null {
  if (row.balance !== null && row.balance !== "") {
    return row.balance;
  }
  return rawToDecimal(row.balanceRaw, row.decimals);
}

function isZeroBalance(row: WalletHoldingRow): boolean {
  return row.balance === "0" || (row.balance === null && row.balanceRaw === "0");
}

function fromWallet(
  address: string,
  wallet: Extract<Awaited<ReturnType<typeof getWalletBalances>>, { ok: true }>,
): HoldingsResult {
  const visible = wallet.holdings.filter((row) => !isZeroBalance(row));
  const hiddenZeros = wallet.holdings.length - visible.length;
  const holdings: HoldingView[] = visible.map((row) => {
    const amount = walletAmount(row);
    const allocationPct =
      row.valueUsd !== null && wallet.totalValueUsd !== "0"
        ? percentOf(row.valueUsd, wallet.totalValueUsd)
        : null;
    const sources: SourceDetail[] = [
      { label: "Endpoint", value: "GET /onchain/wallets/{address}/balances" },
      { label: "networks", value: "solana" },
      { label: "token address", value: row.address },
      { label: "token_type", value: row.tokenType },
      { label: "balance", value: row.balance ?? "null" },
      { label: "balance_raw", value: row.balanceRaw },
      { label: "decimals", value: String(row.decimals) },
      { label: "price_usd", value: row.priceUsd ?? "null" },
      { label: "value_usd", value: row.valueUsd ?? "null" },
      {
        label: "allocation",
        value:
          allocationPct === null
            ? "Not calculated"
            : `${allocationPct}% of total_value_usd, rounded to 2 decimal places`,
      },
      { label: "fetched at", value: wallet.fetchedAt },
      { label: "cache", value: wallet.cache },
    ];
    if (row.totalReserveUsd !== null) {
      sources.push({
        label: "total_reserve_in_usd",
        value: `${row.totalReserveUsd} (all pools, not the top pool)`,
      });
    }
    return {
      mint: row.address,
      symbol: row.symbol.trim() === "" ? null : row.symbol,
      name: row.name.trim() === "" ? null : row.name,
      amount,
      decimals: row.decimals,
      priceUsd: row.priceUsd,
      valueUsd: row.valueUsd,
      isStable: isStableMint(row.address),
      allocationPct,
      topPoolLiquidityUsd: null,
      topPoolAddress: null,
      topPoolName: null,
      liquidityReason: LIQUIDITY_REASON,
      sources,
    };
  });

  const stableValues = holdings
    .filter((row) => row.isStable && row.valueUsd !== null)
    .map((row) => row.valueUsd as string);
  const unpricedStables = holdings.filter(
    (row) => row.isStable && row.valueUsd === null,
  ).length;
  const stableValueUsd = stableValues.length > 0 ? sumDecimals(stableValues) : "0";
  let stableNote: string | null = null;
  let stableSharePct: string | null = null;
  if (unpricedStables > 0) {
    stableNote = `${unpricedStables} stablecoin holding${unpricedStables === 1 ? "" : "s"} ha${unpricedStables === 1 ? "s" : "ve"} no USD value, so the stablecoin share is not shown.`;
  } else if (wallet.incomplete) {
    stableNote =
      "Not every holding was loaded, so the stablecoin share is not shown.";
  } else if (stableValueUsd !== null && wallet.totalValueUsd !== "0") {
    stableSharePct = percentOf(stableValueUsd, wallet.totalValueUsd);
  }

  const unpricedCount = holdings.filter((row) => row.valueUsd === null).length;

  return {
    ok: true,
    address,
    balanceSource: "coingecko-wallet",
    fallbackReason: null,
    totalValueUsd: wallet.totalValueUsd,
    totalValueNote: [
      "This is CoinGecko's total_value_usd for networks=solana. It is not a sum computed in the app.",
      hiddenZeros > 0 ? "Zero balances are hidden." : null,
    ]
      .filter((line) => line !== null)
      .join(" "),
    totalHoldings: wallet.totalHoldings,
    incomplete: wallet.incomplete,
    incompleteReason: wallet.incompleteReason,
    stableValueUsd,
    stableSharePct,
    stableNote,
    unpricedCount,
    holdings,
    runwayMessage: "Set a monthly burn",
    usesOnchainCoinGecko: true,
    summarySources: [
      { label: "Endpoint", value: "GET /onchain/wallets/{address}/balances" },
      { label: "networks", value: "solana" },
      { label: "per_page", value: "100" },
      { label: "sort", value: "value_usd_desc" },
      { label: "pages fetched", value: String(wallet.pagesFetched) },
      { label: "total_value_usd", value: wallet.totalValueUsd },
      { label: "total_holdings", value: String(wallet.totalHoldings) },
      {
        label: "network last_updated_at",
        value: wallet.networkUpdatedAt ?? "Not available",
      },
      { label: "fetched at", value: wallet.fetchedAt },
      { label: "cache", value: wallet.cache },
    ],
  };
}

async function fromRpc(address: string, fallbackReason: string): Promise<HoldingsResult> {
  const [rpc, solPrice] = await Promise.all([
    readRpcBalances(address),
    getSolPriceUsd(),
  ]);
  const mints = rpc.tokens.map((token) => token.mint);
  const tokenPrices = await getOnchainTokenPrices(mints);
  const fetchedAt = rpc.nativeLamports === null && rpc.tokens.length === 0
    ? new Date().toISOString()
    : tokenPrices.fetchedAt;

  const holdings: HoldingView[] = [];

  if (rpc.nativeAmount !== null && rpc.nativeAmount !== "0") {
    const priceUsd = solPrice.ok ? JSON.stringify(solPrice.priceUsd) : null;
    const valueUsd =
      priceUsd === null ? null : multiplyDecimal(rpc.nativeAmount, priceUsd);
    holdings.push({
      mint: "native",
      symbol: "SOL",
      name: "Solana",
      amount: rpc.nativeAmount,
      decimals: 9,
      priceUsd,
      valueUsd,
      isStable: false,
      allocationPct: null,
      topPoolLiquidityUsd: null,
      topPoolAddress: null,
      topPoolName: null,
      liquidityReason: LIQUIDITY_REASON,
      sources: [
        { label: "Balance endpoint", value: "Solana RPC getBalance" },
        { label: "RPC host", value: rpc.host },
        { label: "commitment", value: "confirmed" },
        { label: "lamports", value: rpc.nativeLamports ?? "Not available" },
        {
          label: "amount",
          value: `${rpc.nativeAmount} SOL, from lamports / ${LAMPORTS_NOTE}`,
        },
        {
          label: "Price endpoint",
          value: solPrice.ok
            ? "GET /simple/price ids=solana vs_currencies=usd"
            : solPrice.reason,
        },
        { label: "price_usd", value: priceUsd ?? "Not available" },
        {
          label: "value_usd",
          value:
            valueUsd === null
              ? "Not calculated"
              : `${valueUsd}, amount multiplied by the SOL price`,
        },
      ],
    });
  }

  for (const token of rpc.tokens) {
    const priceUsd = tokenPrices.prices[token.mint] ?? null;
    const valueUsd =
      priceUsd === null ? null : multiplyDecimal(token.amount, priceUsd);
    holdings.push({
      mint: token.mint,
      symbol: null,
      name: null,
      amount: token.amount,
      decimals: token.decimals,
      priceUsd,
      valueUsd,
      isStable: isStableMint(token.mint),
      allocationPct: null,
      topPoolLiquidityUsd: null,
      topPoolAddress: null,
      topPoolName: null,
      liquidityReason: LIQUIDITY_REASON,
      sources: [
        { label: "Balance endpoint", value: "Solana RPC getParsedTokenAccountsByOwner" },
        { label: "RPC host", value: rpc.host },
        { label: "commitment", value: "confirmed" },
        { label: "program", value: token.programId },
        { label: "mint", value: token.mint },
        { label: "amount raw", value: token.amountRaw },
        { label: "decimals", value: String(token.decimals) },
        { label: "amount", value: token.amount },
        {
          label: "Price endpoint",
          value: "GET /onchain/simple/networks/solana/token_price/{addresses}",
        },
        { label: "price_usd", value: priceUsd ?? "Not in the price response" },
        {
          label: "value_usd",
          value:
            valueUsd === null
              ? "Not calculated"
              : `${valueUsd}, amount multiplied by price_usd`,
        },
        { label: "price fetched at", value: tokenPrices.fetchedAt },
        { label: "price cache", value: tokenPrices.cache },
      ],
    });
  }

  const priced = holdings
    .map((row) => row.valueUsd)
    .filter((value): value is string => value !== null);
  const totalValueUsd = priced.length > 0 ? sumDecimals(priced) : null;
  const unpricedCount = holdings.filter((row) => row.valueUsd === null).length;
  const incomplete = rpc.notes.length > 0 || rpc.nativeReason !== null;
  const withAllocation = holdings.map((row) => {
    if (row.valueUsd === null || totalValueUsd === null || totalValueUsd === "0") {
      return row;
    }
    const allocationPct = percentOf(row.valueUsd, totalValueUsd);
    return {
      ...row,
      allocationPct,
      sources: [
        ...row.sources,
        {
          label: "allocation",
          value:
            allocationPct === null
              ? "Not calculated"
              : `${allocationPct}% of the sum of priced holdings, rounded to 2 decimal places`,
        },
      ],
    };
  });

  const stableValues = withAllocation
    .filter((row) => row.isStable && row.valueUsd !== null)
    .map((row) => row.valueUsd as string);
  const stableValueUsd = stableValues.length > 0 ? sumDecimals(stableValues) : "0";
  const unpricedStables = withAllocation.filter(
    (row) => row.isStable && row.valueUsd === null,
  ).length;
  let stableNote: string | null = null;
  let stableSharePct: string | null = null;
  if (unpricedStables > 0 || incomplete) {
    stableNote = incomplete
      ? "A balance read failed, so the stablecoin share is not shown."
      : `${unpricedStables} stablecoin holding${unpricedStables === 1 ? "" : "s"} ha${unpricedStables === 1 ? "s" : "ve"} no USD price, so the stablecoin share is not shown.`;
  } else if (stableValueUsd !== null && totalValueUsd !== null && totalValueUsd !== "0") {
    stableSharePct = percentOf(stableValueUsd, totalValueUsd);
  }

  const notes = [...rpc.notes];
  if (rpc.nativeReason) {
    notes.push(`Native SOL is not available. ${rpc.nativeReason}`);
  }
  if (rpc.unreadableAccounts > 0) {
    notes.push(
      `${rpc.unreadableAccounts} token account${rpc.unreadableAccounts === 1 ? "" : "s"} could not be read.`,
    );
  }
  if (tokenPrices.reason) {
    notes.push(tokenPrices.reason);
  }
  if (unpricedCount > 0) {
    notes.push(
      `${unpricedCount} token${unpricedCount === 1 ? "" : "s"} ha${unpricedCount === 1 ? "s" : "ve"} no USD price and ${unpricedCount === 1 ? "is" : "are"} excluded from the total.`,
    );
  }

  return {
    ok: true,
    address,
    balanceSource: "solana-rpc",
    fallbackReason,
    totalValueUsd,
    totalValueNote:
      "This total is the sum of amount × price for holdings that have both. It is not a figure returned by one endpoint.",
    totalHoldings: withAllocation.length,
    incomplete: notes.length > 0,
    incompleteReason: notes.length > 0 ? notes.join(" ") : null,
    stableValueUsd,
    stableSharePct,
    stableNote,
    unpricedCount,
    holdings: withAllocation,
    runwayMessage: "Set a monthly burn",
    usesOnchainCoinGecko: mints.length > 0,
    summarySources: [
      { label: "Balance endpoint", value: "Solana RPC getBalance and getParsedTokenAccountsByOwner" },
      { label: "RPC host", value: rpc.host },
      { label: "SPL Token program", value: TOKEN_PROGRAM_ID },
      { label: "Token-2022 program", value: TOKEN_2022_PROGRAM_ID },
      { label: "SOL price", value: "GET /simple/price ids=solana vs_currencies=usd" },
      {
        label: "Token prices",
        value: "GET /onchain/simple/networks/solana/token_price/{addresses}",
      },
      { label: "Why this path", value: fallbackReason },
      { label: "fetched at", value: fetchedAt },
    ],
  };
}

const LAMPORTS_NOTE = "1000000000";

export async function getHoldings(input: string): Promise<HoldingsResult> {
  await io();
  const address = readSolanaAddress(input.trim());
  if (!address) {
    return { ok: false, reason: "That is not a Solana address." };
  }

  const wallet = await getWalletBalances(address);
  const loaded = wallet.ok
    ? fromWallet(address, wallet)
    : await fromRpc(
        address,
        wallet.status === 401 || wallet.status === 403
          ? `CoinGecko wallet balances are not available on this key (${wallet.reason}). Balances were read from Solana RPC instead.`
          : `CoinGecko wallet balances could not be used (${wallet.reason}). Balances were read from Solana RPC instead.`,
      );
  if (!loaded.ok) {
    return loaded;
  }

  const priced = [
    ...new Set(
      loaded.holdings
        .filter((holding) => holding.valueUsd !== null)
        .map((holding) => holding.mint),
    ),
  ];
  const pools = new Map<string, Awaited<ReturnType<typeof getTopPool>>>();
  for (const mint of priced) {
    pools.set(mint, await getTopPool(mint));
  }

  return {
    ...loaded,
    holdings: loaded.holdings.map((holding) => {
      const pool = pools.get(holding.mint);
      if (!pool) {
        return holding;
      }
      if (!pool.pool) {
        return {
          ...holding,
          liquidityReason: pool.reason ?? "Top-pool liquidity is not available.",
        };
      }
      return {
        ...holding,
        topPoolLiquidityUsd: pool.pool.reserveUsd,
        topPoolAddress: pool.pool.poolAddress,
        topPoolName: pool.pool.poolName,
        liquidityReason:
          pool.pool.reserveUsd === null
            ? "The top pool did not include reserve_in_usd."
            : `Top pool reserve_in_usd from GET /onchain/networks/solana/tokens/${holding.mint}/pools.`,
        sources: [
          ...holding.sources,
          { label: "Pool endpoint", value: "GET /onchain/networks/solana/tokens/{address}/pools" },
          { label: "Pool address", value: pool.pool.poolAddress },
          { label: "Pool name", value: pool.pool.poolName ?? "Not available" },
          { label: "reserve_in_usd", value: pool.pool.reserveUsd ?? "null" },
          { label: "Pool fetched at", value: pool.pool.fetchedAt },
        ],
      };
    }),
  };
}
