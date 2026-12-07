import { readAgentStore } from "@/lib/agent-store";
import { readSolanaAddress } from "@/lib/solana";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const address = readSolanaAddress(url.searchParams.get("address") ?? "");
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

  return Response.json({
    ok: true,
    address,
    storage: "data/agent.json on this server. The file is gitignored and is not kept on Vercel.",
    checks: loaded.store.checks.filter((entry) => entry.address === address),
  });
}
