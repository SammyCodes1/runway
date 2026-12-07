import { readAgentStore, saveWatch, writeAgentStore } from "@/lib/agent-store";
import { checkBodySchema, resolvedStableMints } from "@/lib/run-check";
import { readSolanaAddress } from "@/lib/solana";

export async function POST(request: Request) {
  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return Response.json({
      ok: false,
      reason: "The watch body was not JSON.",
    });
  }

  const parsed = checkBodySchema.safeParse(json);
  if (!parsed.success) {
    return Response.json({
      ok: false,
      reason: "The watch body is missing an address or uses an unexpected field type.",
    });
  }

  const address = readSolanaAddress(parsed.data.address);
  if (!address) {
    return Response.json({
      ok: false,
      reason: "That is not a Solana address.",
    });
  }

  const loaded = await readAgentStore();
  if (!loaded.ok) {
    return Response.json({ ok: false, reason: loaded.reason });
  }

  const registeredAt = new Date().toISOString();
  const next = saveWatch(loaded.store, {
    address,
    minRunwayMonths: parsed.data.minRunwayMonths,
    monthlyBurnUsd: parsed.data.monthlyBurnUsd,
    maxSingleAssetPct: parsed.data.maxSingleAssetPct,
    minLiquidityUsd: parsed.data.minLiquidityUsd,
    maxPriceImpactPct: parsed.data.maxPriceImpactPct,
    stableMints: resolvedStableMints(parsed.data),
    registeredAt,
  });
  const saved = await writeAgentStore(next);
  if (!saved.ok) {
    return Response.json({ ok: false, reason: saved.reason });
  }

  return Response.json({
    ok: true,
    address,
    registeredAt,
    storage: "data/agent.json on this server. The file is gitignored and is not kept on Vercel.",
  });
}
