import {
  lastSuccessfulBreachMessages,
  readAgentStore,
  saveCronCheck,
  writeAgentStore,
} from "@/lib/agent-store";
import { bearerAuthorized } from "@/lib/cron-auth";
import { runPolicyCheck } from "@/lib/run-check";
import { sendTelegramAlert } from "@/lib/telegram";
import { newBreachMessages, telegramText, type TimelineEntry } from "@/lib/timeline";

export async function GET(request: Request) {
  const authorization = request.headers.get("authorization");
  if (!bearerAuthorized(authorization, process.env.CRON_SECRET)) {
    return Response.json({ ok: false, reason: "Unauthorized." }, { status: 401 });
  }

  const loaded = await readAgentStore();
  if (!loaded.ok) {
    return Response.json({ ok: false, reason: loaded.reason }, { status: 500 });
  }
  if (loaded.store.watches.length === 0) {
    return Response.json({
      ok: true,
      checked: 0,
      reason:
        "No treasuries are registered. Use Run check now on a treasury page while this server can write data/agent.json.",
      results: [],
    });
  }

  let store = loaded.store;
  const results: TimelineEntry[] = [];
  for (const watch of store.watches) {
    const checkedAt = new Date().toISOString();
    const outcome = await runPolicyCheck(watch);
    if (!outcome.ok) {
      const entry: TimelineEntry = {
        checkedAt,
        address: watch.address,
        source: "cron",
        ok: false,
        reason: outcome.reason,
        runwayLabel: null,
        totalValueUsd: null,
        breaches: [],
        telegram: "not-needed",
        telegramReason: "No check result to send.",
      };
      store = saveCronCheck(store, entry);
      results.push(entry);
      continue;
    }

    const messages = outcome.breaches.map((breach) => breach.message);
    const fresh = newBreachMessages(
      lastSuccessfulBreachMessages(store, outcome.address),
      messages,
    );
    const telegram =
      fresh.length === 0
        ? {
            status: "not-needed" as const,
            reason: "No new breach since the last scheduled check.",
          }
        : await sendTelegramAlert(
            telegramText({
              address: outcome.address,
              runwayLabel: outcome.runwayLabel,
              messages: fresh,
            }),
          );
    const entry: TimelineEntry = {
      checkedAt,
      address: outcome.address,
      source: "cron",
      ok: true,
      reason: null,
      runwayLabel: outcome.runwayLabel,
      totalValueUsd: outcome.totalValueUsd,
      breaches: outcome.breaches.map((breach) => ({
        kind: breach.kind,
        message: breach.message,
        current: breach.current,
        limit: breach.limit,
      })),
      telegram: telegram.status,
      telegramReason: telegram.reason,
    };
    store = saveCronCheck(store, entry);
    results.push(entry);
  }

  const saved = await writeAgentStore(store);
  return Response.json({
    ok: saved.ok,
    checked: results.length,
    saved: saved.ok,
    reason: saved.ok ? null : saved.reason,
    results,
  });
}
