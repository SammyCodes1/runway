import { executeSignedOrder } from "@/lib/jupiter";
import { z } from "zod";

const bodySchema = z.object({
  signedTransaction: z.string().trim().min(1),
  requestId: z.string().trim().min(1),
});

export async function POST(request: Request) {
  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return Response.json({ ok: false, reason: "The execute request was not JSON." });
  }
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return Response.json({
      ok: false,
      reason: "Execute needs the signed transaction and the Jupiter request id.",
    });
  }

  const result = await executeSignedOrder(parsed.data);
  if (!result.ok) {
    return Response.json(result);
  }
  return Response.json({
    ok: true,
    signature: result.signature,
    explorer: `https://explorer.solana.com/tx/${result.signature}`,
    solscan: `https://solscan.io/tx/${result.signature}`,
    source: { endpoint: "POST https://api.jup.ag/swap/v2/execute" },
  });
}
