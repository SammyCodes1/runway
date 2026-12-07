import "server-only";

import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { z } from "zod";

import { appendCapped, upsertByAddress, type TimelineEntry } from "@/lib/timeline";

const FILE = path.join(process.cwd(), "data", "agent.json");
const MAX_WATCHES = 8;
const MAX_CHECKS = 100;

const watchSchema = z.object({
  address: z.string().min(1),
  minRunwayMonths: z.string(),
  monthlyBurnUsd: z.string(),
  maxSingleAssetPct: z.string(),
  minLiquidityUsd: z.string(),
  maxPriceImpactPct: z.string(),
  stableMints: z.array(z.string().min(1)),
  registeredAt: z.string().min(1),
});

const breachSchema = z.object({
  kind: z.string(),
  message: z.string(),
  current: z.string(),
  limit: z.string(),
});

const checkSchema = z.object({
  checkedAt: z.string().min(1),
  address: z.string().min(1),
  source: z.literal("cron"),
  ok: z.boolean(),
  reason: z.string().nullable(),
  runwayLabel: z.string().nullable(),
  totalValueUsd: z.string().nullable(),
  breaches: z.array(breachSchema),
  telegram: z.enum(["not-configured", "sent", "failed", "not-needed"]).nullable(),
  telegramReason: z.string().nullable(),
});

const storeSchema = z.object({
  watches: z.array(watchSchema),
  checks: z.array(checkSchema),
});

export type AgentWatch = z.infer<typeof watchSchema>;
export type AgentStore = z.infer<typeof storeSchema>;

const EMPTY: AgentStore = { watches: [], checks: [] };

export function emptyAgentStore(): AgentStore {
  return { watches: [], checks: [] };
}

export async function readAgentStore(): Promise<
  { ok: true; store: AgentStore } | { ok: false; reason: string }
> {
  let raw: string;
  try {
    raw = await readFile(FILE, "utf8");
  } catch (error) {
    if (isNotFound(error)) {
      return { ok: true, store: EMPTY };
    }
    return { ok: false, reason: "The agent file could not be read." };
  }

  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return { ok: false, reason: "data/agent.json is not valid JSON." };
  }

  const parsed = storeSchema.safeParse(json);
  if (!parsed.success) {
    return { ok: false, reason: "data/agent.json does not match the expected shape." };
  }
  return { ok: true, store: parsed.data };
}

export async function writeAgentStore(
  store: AgentStore,
): Promise<{ ok: true } | { ok: false; reason: string }> {
  const parsed = storeSchema.safeParse(store);
  if (!parsed.success) {
    return { ok: false, reason: "The agent file was not written because its shape was rejected." };
  }
  try {
    await mkdir(path.dirname(FILE), { recursive: true });
    await writeFile(FILE, `${JSON.stringify(parsed.data, null, 2)}\n`, "utf8");
    return { ok: true };
  } catch {
    return {
      ok: false,
      reason:
        "This server could not write data/agent.json. A hosted Vercel function does not keep that file, so the daily cron has no saved treasuries there.",
    };
  }
}

export function saveWatch(store: AgentStore, watch: AgentWatch): AgentStore {
  return {
    watches: upsertByAddress(store.watches, watch, MAX_WATCHES),
    checks: store.checks,
  };
}

export function saveCronCheck(store: AgentStore, entry: TimelineEntry): AgentStore {
  const parsed = checkSchema.safeParse(entry);
  if (!parsed.success) {
    return store;
  }
  return {
    watches: store.watches,
    checks: appendCapped(store.checks, parsed.data, MAX_CHECKS),
  };
}

export function lastSuccessfulBreachMessages(store: AgentStore, address: string): string[] {
  const previous = store.checks.find((entry) => entry.address === address && entry.ok);
  if (!previous) {
    return [];
  }
  return previous.breaches.map((breach) => breach.message);
}

function isNotFound(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "ENOENT"
  );
}
