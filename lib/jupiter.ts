import "server-only";

import { z } from "zod";

import { halfRaw, impactWithinCap, jupiterMint } from "@/lib/jupiter-math";

const ORDER_URL = "https://api.jup.ag/swap/v2/order";
const EXECUTE_URL = "https://api.jup.ag/swap/v2/execute";

const orderSchema = z.object({
  inputMint: z.string(),
  outputMint: z.string(),
  inAmount: z.string(),
  outAmount: z.string(),
  priceImpact: z.number(),
  requestId: z.string(),
  transaction: z.string().nullable().optional(),
  router: z.string().optional(),
  errorCode: z.number().optional(),
  errorMessage: z.string().optional(),
});

const executeSchema = z.object({
  status: z.enum(["Success", "Failed"]),
  signature: z.string().optional(),
  error: z.string().optional(),
  code: z.number().optional(),
});

export type JupiterOrder = {
  inputMint: string;
  outputMint: string;
  inAmount: string;
  outAmount: string;
  priceImpact: number;
  requestId: string;
  transaction: string | null;
  router: string | null;
  capped: boolean;
  attempts: number;
  fetchedAt: string;
};

export type JupiterOrderResult =
  | { ok: true; order: JupiterOrder }
  | { ok: false; reason: string };

function jupiterHeaders(): Headers {
  const headers = new Headers({ accept: "application/json" });
  const key = process.env.JUPITER_API_KEY?.trim();
  if (key) {
    headers.set("x-api-key", key);
  }
  return headers;
}

async function requestOrder(input: {
  inputMint: string;
  outputMint: string;
  amount: string;
  taker?: string;
}): Promise<JupiterOrderResult> {
  const url = new URL(ORDER_URL);
  url.searchParams.set("inputMint", jupiterMint(input.inputMint));
  url.searchParams.set("outputMint", jupiterMint(input.outputMint));
  url.searchParams.set("amount", input.amount);
  if (input.taker) {
    url.searchParams.set("taker", input.taker);
  }

  let response: Response;
  try {
    response = await fetch(url, {
      headers: jupiterHeaders(),
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    return { ok: false, reason: "Could not reach Jupiter." };
  }

  if (!response.ok) {
    return { ok: false, reason: `Jupiter returned HTTP ${response.status}.` };
  }

  let json: unknown;
  try {
    json = await response.json();
  } catch {
    return { ok: false, reason: "Jupiter order response was not JSON." };
  }

  const parsed = orderSchema.safeParse(json);
  if (!parsed.success) {
    return { ok: false, reason: "Jupiter order response did not match the expected shape." };
  }

  const transaction = parsed.data.transaction?.trim() ? parsed.data.transaction : null;
  if (input.taker && !transaction) {
    return {
      ok: false,
      reason:
        parsed.data.errorMessage ??
        "Jupiter quoted a price but did not return a transaction to sign.",
    };
  }

  return {
    ok: true,
    order: {
      inputMint: parsed.data.inputMint,
      outputMint: parsed.data.outputMint,
      inAmount: parsed.data.inAmount,
      outAmount: parsed.data.outAmount,
      priceImpact: parsed.data.priceImpact,
      requestId: parsed.data.requestId,
      transaction,
      router: parsed.data.router ?? null,
      capped: false,
      attempts: 1,
      fetchedAt: new Date().toISOString(),
    },
  };
}

export async function quoteWithinImpact(input: {
  inputMint: string;
  outputMint: string;
  amount: string;
  maxPriceImpactPct: string;
  taker?: string;
}): Promise<JupiterOrderResult> {
  let amount = input.amount;
  let attempts = 0;
  let capped = false;

  for (let tryNumber = 0; tryNumber < 6; tryNumber += 1) {
    const quote = await requestOrder({
      inputMint: input.inputMint,
      outputMint: input.outputMint,
      amount,
    });
    attempts += 1;
    if (!quote.ok) {
      return quote;
    }
    const allowed = impactWithinCap(quote.order.priceImpact, input.maxPriceImpactPct);
    if (allowed === null) {
      return { ok: false, reason: "Jupiter price impact could not be compared with the policy." };
    }
    if (allowed) {
      if (!input.taker) {
        return {
          ok: true,
          order: { ...quote.order, capped, attempts },
        };
      }
      const withTaker = await requestOrder({
        inputMint: input.inputMint,
        outputMint: input.outputMint,
        amount,
        taker: input.taker,
      });
      attempts += 1;
      if (!withTaker.ok) {
        return withTaker;
      }
      return {
        ok: true,
        order: { ...withTaker.order, capped, attempts },
      };
    }
    const smaller = halfRaw(amount);
    if (smaller === null) {
      return {
        ok: false,
        reason: `Jupiter price impact is ${quote.order.priceImpact} percentage points, above the ${input.maxPriceImpactPct}% cap, and the amount cannot be reduced further.`,
      };
    }
    amount = smaller;
    capped = true;
  }

  return {
    ok: false,
    reason: "Jupiter quotes stayed above the price-impact cap.",
  };
}

export async function executeSignedOrder(input: {
  signedTransaction: string;
  requestId: string;
}): Promise<
  | { ok: true; signature: string; status: "Success" }
  | { ok: false; reason: string }
> {
  let response: Response;
  try {
    response = await fetch(EXECUTE_URL, {
      method: "POST",
      headers: {
        ...Object.fromEntries(jupiterHeaders().entries()),
        "content-type": "application/json",
      },
      body: JSON.stringify({
        signedTransaction: input.signedTransaction,
        requestId: input.requestId,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    return { ok: false, reason: "Could not reach Jupiter execute." };
  }

  if (!response.ok) {
    return { ok: false, reason: `Jupiter execute returned HTTP ${response.status}.` };
  }

  let json: unknown;
  try {
    json = await response.json();
  } catch {
    return { ok: false, reason: "Jupiter execute response was not JSON." };
  }

  const parsed = executeSchema.safeParse(json);
  if (!parsed.success) {
    return { ok: false, reason: "Jupiter execute response did not match the expected shape." };
  }
  if (parsed.data.status !== "Success" || !parsed.data.signature) {
    return {
      ok: false,
      reason: parsed.data.error ?? "Jupiter reported the swap as failed.",
    };
  }
  return { ok: true, signature: parsed.data.signature, status: "Success" };
}
