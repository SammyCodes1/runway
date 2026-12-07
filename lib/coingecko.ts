import "server-only";

import { io } from "next/cache";
import { z } from "zod";

const BASE_URL = "https://pro-api.coingecko.com/api/v3";
const SOL_COIN_ID = "solana";
const CACHE_TTL_MS = 45_000;
const MAX_ATTEMPTS = 3;
const RETRY_STATUSES = new Set([429, 500, 502, 503, 504]);

const SOL_PRICE_PARAMS = {
  ids: SOL_COIN_ID,
  vs_currencies: "usd",
  include_last_updated_at: "true",
} as const;

export const COINGECKO_ATTRIBUTION = {
  text: "Data provided by CoinGecko",
  href: "https://www.coingecko.com/en/api",
} as const;

const simplePriceSchema = z.record(
  z.string(),
  z.object({
    usd: z.number(),
    last_updated_at: z.number().nullable().optional(),
  }),
);

export type PriceSource = {
  provider: "CoinGecko";
  endpoint: "GET /simple/price";
  baseUrl: typeof BASE_URL;
  params: {
    ids: typeof SOL_COIN_ID;
    vs_currencies: "usd";
    include_last_updated_at: "true";
  };
  fetchedAt: string;
  cache: "hit" | "miss";
};

export type SolPriceResult =
  | {
      ok: true;
      coinId: typeof SOL_COIN_ID;
      symbol: "SOL";
      priceUsd: number;
      lastUpdatedAt: number | null;
      source: PriceSource;
      attribution: typeof COINGECKO_ATTRIBUTION;
    }
  | {
      ok: false;
      coinId: typeof SOL_COIN_ID;
      symbol: "SOL";
      priceUsd: null;
      reason: string;
      source: null;
    };

type CachedPrice = {
  priceUsd: number;
  lastUpdatedAt: number | null;
  fetchedAt: string;
};

const priceCache = new Map<string, { expiresAt: number; value: CachedPrice }>();

class CoinGeckoRequestError extends Error {
  readonly status: number | null;

  constructor(message: string, status: number | null = null) {
    super(message);
    this.name = "CoinGeckoRequestError";
    this.status = status;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function cacheKey(): string {
  return `GET /simple/price?${new URLSearchParams(SOL_PRICE_PARAMS).toString()}`;
}

function sourceFor(value: CachedPrice, cache: "hit" | "miss"): PriceSource {
  return {
    provider: "CoinGecko",
    endpoint: "GET /simple/price",
    baseUrl: BASE_URL,
    params: { ...SOL_PRICE_PARAMS },
    fetchedAt: value.fetchedAt,
    cache,
  };
}

function unavailable(reason: string): SolPriceResult {
  return {
    ok: false,
    coinId: SOL_COIN_ID,
    symbol: "SOL",
    priceUsd: null,
    reason,
    source: null,
  };
}

async function coingeckoGet(
  path: string,
  params: Record<string, string>,
): Promise<unknown> {
  const apiKey = process.env.COINGECKO_API_KEY?.trim();
  if (!apiKey) {
    throw new CoinGeckoRequestError(
      "COINGECKO_API_KEY is not set. Add it to .env.local and restart the dev server.",
    );
  }

  const url = new URL(`${BASE_URL}${path}`);
  for (const [name, value] of Object.entries(params)) {
    url.searchParams.set(name, value);
  }

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    let response: Response;
    try {
      response = await fetch(url, {
        method: "GET",
        headers: {
          accept: "application/json",
          "x-cg-pro-api-key": apiKey,
        },
        cache: "no-store",
        signal: AbortSignal.timeout(15_000),
      });
    } catch (error) {
      const timedOut = error instanceof Error && error.name === "TimeoutError";
      throw new CoinGeckoRequestError(
        timedOut
          ? "CoinGecko did not respond within 15 seconds."
          : "Could not reach CoinGecko.",
      );
    }

    if (RETRY_STATUSES.has(response.status) && attempt < MAX_ATTEMPTS - 1) {
      await sleep(500 * 2 ** attempt);
      continue;
    }

    if (!response.ok) {
      const retried = RETRY_STATUSES.has(response.status);
      throw new CoinGeckoRequestError(
        retried
          ? `CoinGecko returned HTTP ${response.status} after ${MAX_ATTEMPTS} attempts.`
          : `CoinGecko returned HTTP ${response.status}.`,
        response.status,
      );
    }

    try {
      return await response.json();
    } catch {
      throw new CoinGeckoRequestError("CoinGecko response was not JSON.");
    }
  }

  throw new CoinGeckoRequestError(
    `CoinGecko returned HTTP 429 after ${MAX_ATTEMPTS} attempts.`,
  );
}

export async function getSolPriceUsd(): Promise<SolPriceResult> {
  // Cache Components rejects Date.now() during prerender unless request IO is awaited first.
  await io();
  const key = cacheKey();
  const now = Date.now();
  const cached = priceCache.get(key);
  if (cached && cached.expiresAt > now) {
    return {
      ok: true,
      coinId: SOL_COIN_ID,
      symbol: "SOL",
      priceUsd: cached.value.priceUsd,
      lastUpdatedAt: cached.value.lastUpdatedAt,
      source: sourceFor(cached.value, "hit"),
      attribution: COINGECKO_ATTRIBUTION,
    };
  }

  try {
    const json = await coingeckoGet("/simple/price", { ...SOL_PRICE_PARAMS });
    const parsed = simplePriceSchema.safeParse(json);
    if (!parsed.success) {
      return unavailable(
        "CoinGecko response did not match the expected price shape.",
      );
    }

    const entry = parsed.data[SOL_COIN_ID];
    if (!entry || !Number.isFinite(entry.usd)) {
      return unavailable(
        "CoinGecko response did not include a USD price for id solana.",
      );
    }

    const value: CachedPrice = {
      priceUsd: entry.usd,
      lastUpdatedAt: entry.last_updated_at ?? null,
      fetchedAt: new Date().toISOString(),
    };
    priceCache.set(key, { expiresAt: now + CACHE_TTL_MS, value });

    return {
      ok: true,
      coinId: SOL_COIN_ID,
      symbol: "SOL",
      priceUsd: value.priceUsd,
      lastUpdatedAt: value.lastUpdatedAt,
      source: sourceFor(value, "miss"),
      attribution: COINGECKO_ATTRIBUTION,
    };
  } catch (error) {
    if (error instanceof CoinGeckoRequestError) {
      return unavailable(error.message);
    }
    return unavailable("Could not read the SOL price from CoinGecko.");
  }
}

export const GECKOTERMINAL_ATTRIBUTION = {
  text: "On-chain data provided by GeckoTerminal",
  href: "https://www.geckoterminal.com",
} as const;

const WALLET_PER_PAGE = 100;
const WALLET_MAX_PAGES = 5;
const TOKEN_PRICE_BATCH = 100;

const decimalField = z.string();

const walletBalanceSchema = z.object({
  network: z.string(),
  address: z.string(),
  token_type: z.string(),
  // The published schema says string. A live Solana response returned null for some tokens.
  name: z.string().nullable(),
  symbol: z.string().nullable(),
  decimals: z.number(),
  coingecko_coin_id: z.string().nullable(),
  balance_raw: z.string(),
  balance: z.string().nullable(),
  price_usd: decimalField.nullable(),
  value_usd: decimalField.nullable(),
  h24_price_change_percentage: z.string().nullable(),
  total_reserve_in_usd: decimalField.nullable(),
});

const walletBalancesSchema = z.object({
  data: z.object({
    id: z.string(),
    type: z.string(),
    attributes: z.object({
      wallet_address: z.string(),
      total_value_usd: decimalField,
      total_holdings: z.number().int(),
      networks: z.array(
        z.object({
          network: z.string(),
          value_usd: decimalField,
          holdings: z.number().int(),
          last_updated_at: z.string(),
        }),
      ),
      balances: z.array(walletBalanceSchema),
    }),
  }),
});

const onchainPriceSchema = z.object({
  data: z.object({
    id: z.string(),
    type: z.string(),
    attributes: z.object({
      token_prices: z.record(z.string(), z.string()),
    }),
  }),
});

export type WalletHoldingRow = {
  network: string;
  address: string;
  tokenType: string;
  name: string;
  symbol: string;
  decimals: number;
  balance: string | null;
  balanceRaw: string;
  priceUsd: string | null;
  valueUsd: string | null;
  totalReserveUsd: string | null;
};

export type WalletBalancesResult =
  | {
      ok: true;
      totalValueUsd: string;
      totalHoldings: number;
      networkUpdatedAt: string | null;
      incomplete: boolean;
      incompleteReason: string | null;
      holdings: WalletHoldingRow[];
      fetchedAt: string;
      cache: "hit" | "miss";
      pagesFetched: number;
    }
  | {
      ok: false;
      status: number | null;
      reason: string;
    };

type CachedWallet = Extract<WalletBalancesResult, { ok: true }>;

const walletCache = new Map<string, { expiresAt: number; value: CachedWallet }>();

function mapWalletRow(
  row: z.infer<typeof walletBalanceSchema>,
): WalletHoldingRow {
  return {
    network: row.network,
    address: row.address,
    tokenType: row.token_type,
    name: row.name ?? "",
    symbol: row.symbol ?? "",
    decimals: row.decimals,
    balance: row.balance,
    balanceRaw: row.balance_raw,
    priceUsd: row.price_usd,
    valueUsd: row.value_usd,
    totalReserveUsd: row.total_reserve_in_usd,
  };
}

export async function getWalletBalances(
  address: string,
): Promise<WalletBalancesResult> {
  await io();
  const cacheId = `GET /onchain/wallets/${address}/balances?networks=solana&per_page=${WALLET_PER_PAGE}&sort=value_usd_desc`;
  const now = Date.now();
  const cached = walletCache.get(cacheId);
  if (cached && cached.expiresAt > now) {
    return { ...cached.value, cache: "hit" };
  }

  const rows: WalletHoldingRow[] = [];
  let first: z.infer<typeof walletBalancesSchema> | null = null;
  let pagesFetched = 0;
  let incomplete = false;
  let incompleteReason: string | null = null;

  try {
    for (let page = 1; page <= WALLET_MAX_PAGES; page += 1) {
      const json = await coingeckoGet(
        `/onchain/wallets/${encodeURIComponent(address)}/balances`,
        {
          networks: "solana",
          page: String(page),
          per_page: String(WALLET_PER_PAGE),
          sort: "value_usd_desc",
        },
      );
      const parsed = walletBalancesSchema.safeParse(json);
      if (!parsed.success) {
        if (!first) {
          const fields = parsed.error.issues
            .slice(0, 5)
            .map((issue) => `${issue.path.join(".")} ${issue.code}`)
            .join("; ");
          return {
            ok: false,
            status: null,
            reason: `CoinGecko wallet response did not match the expected shape (${fields}).`,
          };
        }
        incomplete = true;
        incompleteReason = "A later holdings page did not match the expected shape.";
        break;
      }

      first = first ?? parsed.data;
      pagesFetched += 1;
      rows.push(...parsed.data.data.attributes.balances.map(mapWalletRow));
      const total = first.data.attributes.total_holdings;
      const pageCount = parsed.data.data.attributes.balances.length;
      if (rows.length >= total || pageCount < WALLET_PER_PAGE) {
        break;
      }
      if (page === WALLET_MAX_PAGES) {
        incomplete = true;
        incompleteReason = `CoinGecko reports ${total} holdings. This check loaded the first ${rows.length}, sorted by USD value.`;
      }
    }
  } catch (error) {
    if (!first) {
      if (error instanceof CoinGeckoRequestError) {
        return { ok: false, status: error.status, reason: error.message };
      }
      return {
        ok: false,
        status: null,
        reason: "Could not read CoinGecko wallet balances.",
      };
    }
    incomplete = true;
    incompleteReason =
      error instanceof CoinGeckoRequestError
        ? error.message
        : "A later holdings page could not be loaded.";
  }

  if (!first) {
    return {
      ok: false,
      status: null,
      reason: "CoinGecko returned no wallet balance page.",
    };
  }

  const solanaNetwork = first.data.attributes.networks.find(
    (network) => network.network === "solana",
  );
  const value: CachedWallet = {
    ok: true,
    totalValueUsd: first.data.attributes.total_value_usd,
    totalHoldings: first.data.attributes.total_holdings,
    networkUpdatedAt: solanaNetwork?.last_updated_at ?? null,
    incomplete,
    incompleteReason,
    holdings: rows.filter((row) => row.network === "solana"),
    fetchedAt: new Date().toISOString(),
    cache: "miss",
    pagesFetched,
  };
  walletCache.set(cacheId, { expiresAt: now + CACHE_TTL_MS, value });
  return value;
}

export type OnchainPricesResult = {
  prices: Record<string, string>;
  fetchedAt: string;
  cache: "hit" | "miss";
  reason: string | null;
};

const onchainPriceCache = new Map<
  string,
  { expiresAt: number; value: OnchainPricesResult }
>();

export async function getOnchainTokenPrices(
  mints: string[],
): Promise<OnchainPricesResult> {
  await io();
  const unique = [...new Set(mints)];
  if (unique.length === 0) {
    return {
      prices: {},
      fetchedAt: new Date().toISOString(),
      cache: "miss",
      reason: null,
    };
  }

  const cacheId = `GET /onchain/simple/networks/solana/token_price/${unique.join(",")}`;
  const now = Date.now();
  const cached = onchainPriceCache.get(cacheId);
  if (cached && cached.expiresAt > now) {
    return { ...cached.value, cache: "hit" };
  }

  const prices: Record<string, string> = {};
  let reason: string | null = null;

  for (let index = 0; index < unique.length; index += TOKEN_PRICE_BATCH) {
    const batch = unique.slice(index, index + TOKEN_PRICE_BATCH);
    try {
      const json = await coingeckoGet(
        `/onchain/simple/networks/solana/token_price/${batch.join(",")}`,
        {},
      );
      const parsed = onchainPriceSchema.safeParse(json);
      if (!parsed.success) {
        reason = "CoinGecko token price response did not match the expected shape.";
        continue;
      }
      Object.assign(prices, parsed.data.data.attributes.token_prices);
    } catch (error) {
      reason =
        error instanceof CoinGeckoRequestError
          ? error.message
          : "Could not read CoinGecko token prices.";
    }
  }

  const value: OnchainPricesResult = {
    prices,
    fetchedAt: new Date().toISOString(),
    cache: "miss",
    reason,
  };
  if (reason === null) {
    onchainPriceCache.set(cacheId, { expiresAt: now + CACHE_TTL_MS, value });
  }
  return value;
}

const topPoolsSchema = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      type: z.string(),
      attributes: z.object({
        address: z.string(),
        name: z.string().nullable().optional(),
        reserve_in_usd: z.string().nullable(),
      }),
    }),
  ),
});

export type TopPool = {
  reserveUsd: string | null;
  poolAddress: string;
  poolName: string | null;
  fetchedAt: string;
  cache: "hit" | "miss";
};

type CachedPool = {
  pool: TopPool | null;
  reason: string | null;
};

const topPoolCache = new Map<string, { expiresAt: number; value: CachedPool }>();

export async function getTopPool(mint: string): Promise<CachedPool> {
  await io();
  const cacheId = `GET /onchain/networks/solana/tokens/${mint}/pools`;
  const now = Date.now();
  const cached = topPoolCache.get(cacheId);
  if (cached && cached.expiresAt > now) {
    return {
      pool: cached.value.pool ? { ...cached.value.pool, cache: "hit" } : null,
      reason: cached.value.reason,
    };
  }

  try {
    const json = await coingeckoGet(
      `/onchain/networks/solana/tokens/${encodeURIComponent(mint)}/pools`,
      {},
    );
    const parsed = topPoolsSchema.safeParse(json);
    if (!parsed.success) {
      return {
        pool: null,
        reason: "CoinGecko pool response did not match the expected shape.",
      };
    }
    const first = parsed.data.data[0];
    if (!first) {
      const value = {
        pool: null,
        reason: "CoinGecko returned no pools for this token.",
      };
      topPoolCache.set(cacheId, { expiresAt: now + CACHE_TTL_MS, value });
      return value;
    }
    const value: CachedPool = {
      pool: {
        reserveUsd: first.attributes.reserve_in_usd,
        poolAddress: first.attributes.address,
        poolName: first.attributes.name ?? null,
        fetchedAt: new Date().toISOString(),
        cache: "miss",
      },
      reason: null,
    };
    topPoolCache.set(cacheId, { expiresAt: now + CACHE_TTL_MS, value });
    return value;
  } catch (error) {
    return {
      pool: null,
      reason:
        error instanceof CoinGeckoRequestError
          ? error.message
          : "Could not read CoinGecko pools.",
    };
  }
}
