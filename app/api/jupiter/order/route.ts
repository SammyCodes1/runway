import { quoteWithinImpact } from "@/lib/jupiter";
import { z } from "zod";

const bodySchema = z.object({
  inputMint: z.string().trim().min(32),
  outputMint: z.string().trim().min(32),
  amountRaw: z.string().trim().regex(/^\d+$/),
  maxPriceImpactPct: z.string().trim().min(1),
  taker: z.string().trim().min(32).optional(),
});

export async function POST(request: Request) {
  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return Response.json({ ok: false, reason: "The Jupiter request was not JSON." });
  }
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return Response.json({
      ok: false,
      reason: "Jupiter needs a mint, a raw token amount, and a max price impact.",
    });
  }

  const result = await quoteWithinImpact({
    inputMint: parsed.data.inputMint,
    outputMint: parsed.data.outputMint,
    amount: parsed.data.amountRaw,
    maxPriceImpactPct: parsed.data.maxPriceImpactPct,
    taker: parsed.data.taker,
  });
  if (!result.ok) {
    return Response.json(result);
  }

  return Response.json({
    ok: true,
    order: result.order,
    source: {
      endpoint: "GET https://api.jup.ag/swap/v2/order",
      priceImpactUnit: "percentage points from Jupiter priceImpact. -0.1 means -0.1%.",
      fetchedAt: result.order.fetchedAt,
    },
  });
}
