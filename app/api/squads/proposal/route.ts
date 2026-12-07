import { buildSquadsProposal } from "@/lib/squads";
import { z } from "zod";

const bodySchema = z.object({
  multisig: z.string().trim().min(32),
  member: z.string().trim().min(32),
  inputMint: z.string().trim().min(32),
  outputMint: z.string().trim().min(32),
  amountRaw: z.string().trim().regex(/^\d+$/),
  maxPriceImpactPct: z.string().trim().min(1),
  vaultIndex: z.number().int().nonnegative().optional(),
});

export async function POST(request: Request) {
  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return Response.json({ ok: false, reason: "The Squads request was not JSON." });
  }
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return Response.json({
      ok: false,
      reason: "A Squads proposal needs the multisig, the member, and the swap amount.",
    });
  }
  const result = await buildSquadsProposal(parsed.data);
  return Response.json(result);
}
