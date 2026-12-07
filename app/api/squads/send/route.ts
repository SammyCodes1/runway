import { sendSignedTransaction } from "@/lib/squads";
import { z } from "zod";

const bodySchema = z.object({
  signedTransaction: z.string().trim().min(1),
});

export async function POST(request: Request) {
  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return Response.json({ ok: false, reason: "The send request was not JSON." });
  }
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return Response.json({ ok: false, reason: "The signed transaction is missing." });
  }
  const result = await sendSignedTransaction(parsed.data.signedTransaction);
  if (!result.ok) {
    return Response.json(result);
  }
  return Response.json({
    ok: true,
    signature: result.signature,
    explorer: `https://explorer.solana.com/tx/${result.signature}`,
  });
}
