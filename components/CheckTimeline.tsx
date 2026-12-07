"use client";

import { useEffect, useState } from "react";

import type { Policy } from "@/lib/policy";
import type { TelegramStatus, TimelineBreach, TimelineEntry } from "@/lib/timeline";

const MAX_LOCAL = 30;

function storageKey(address: string): string {
  return `runway-timeline:${address}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isBreach(value: unknown): value is TimelineBreach {
  if (!isRecord(value)) {
    return false;
  }
  return (
    typeof value.kind === "string" &&
    typeof value.message === "string" &&
    typeof value.current === "string" &&
    typeof value.limit === "string"
  );
}

function isTelegram(value: unknown): value is TelegramStatus | null {
  return (
    value === null ||
    value === "not-configured" ||
    value === "sent" ||
    value === "failed" ||
    value === "not-needed"
  );
}

function isEntry(value: unknown): value is TimelineEntry {
  if (!isRecord(value)) {
    return false;
  }
  return (
    typeof value.checkedAt === "string" &&
    typeof value.address === "string" &&
    (value.source === "manual" || value.source === "cron") &&
    typeof value.ok === "boolean" &&
    (value.reason === null || typeof value.reason === "string") &&
    (value.runwayLabel === null || typeof value.runwayLabel === "string") &&
    (value.totalValueUsd === null || typeof value.totalValueUsd === "string") &&
    Array.isArray(value.breaches) &&
    value.breaches.every(isBreach) &&
    isTelegram(value.telegram) &&
    (value.telegramReason === null || typeof value.telegramReason === "string")
  );
}

function readLocal(address: string): TimelineEntry[] {
  try {
    const raw = window.localStorage.getItem(storageKey(address));
    if (!raw) {
      return [];
    }
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.filter(isEntry).slice(0, MAX_LOCAL);
  } catch {
    return [];
  }
}

function writeLocal(address: string, entries: TimelineEntry[]): void {
  window.localStorage.setItem(storageKey(address), JSON.stringify(entries.slice(0, MAX_LOCAL)));
}

function telegramLine(entry: TimelineEntry): string | null {
  if (entry.telegram === null) {
    return null;
  }
  if (entry.telegram === "not-configured") {
    return "Telegram was not configured.";
  }
  if (entry.telegram === "sent") {
    return "Telegram alert sent for the new breach.";
  }
  if (entry.telegram === "not-needed") {
    return entry.telegramReason ?? "Telegram was not sent.";
  }
  return entry.telegramReason
    ? `Telegram alert failed: ${entry.telegramReason}`
    : "Telegram alert failed.";
}

export function CheckTimeline({ address, policy }: { address: string; policy: Policy }) {
  const [local, setLocal] = useState<TimelineEntry[]>([]);
  const [scheduled, setScheduled] = useState<TimelineEntry[]>([]);
  const [running, setRunning] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  async function loadScheduled(current: string): Promise<void> {
    const response = await fetch(`/api/timeline?address=${encodeURIComponent(current)}`);
    const payload: unknown = await response.json();
    if (!isRecord(payload) || payload.ok !== true || !Array.isArray(payload.checks)) {
      const reason =
        isRecord(payload) && typeof payload.reason === "string"
          ? payload.reason
          : "Scheduled checks could not be loaded.";
      setNote(reason);
      return;
    }
    setScheduled(payload.checks.filter(isEntry));
  }

  useEffect(() => {
    setLocal(readLocal(address));
    setReady(true);
    void loadScheduled(address).catch(() => {
      setNote("Scheduled checks could not be loaded.");
    });
  }, [address]);

  async function runCheck(): Promise<void> {
    setRunning(true);
    setNote(null);
    const body = {
      address,
      minRunwayMonths: policy.minRunwayMonths,
      monthlyBurnUsd: policy.monthlyBurnUsd,
      maxSingleAssetPct: policy.maxSingleAssetPct,
      minLiquidityUsd: policy.minLiquidityUsd,
      maxPriceImpactPct: policy.maxPriceImpactPct,
      stableMints: policy.stableMints,
    };
    try {
      const response = await fetch("/api/check", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const payload: unknown = await response.json();
      const entry = entryFromCheck(address, payload);
      if (!entry) {
        setNote("The check response was not the expected shape.");
        return;
      }
      const next = [entry, ...local.filter((item) => item.checkedAt !== entry.checkedAt)].slice(
        0,
        MAX_LOCAL,
      );
      writeLocal(address, next);
      setLocal(next);

      const watchResponse = await fetch("/api/watch", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const watch: unknown = await watchResponse.json();
      if (isRecord(watch) && watch.ok === true && typeof watch.registeredAt === "string") {
        const storage = typeof watch.storage === "string" ? ` ${watch.storage}` : "";
        setNote(`Registered for the daily cron at ${watch.registeredAt}.${storage}`);
      } else if (isRecord(watch) && typeof watch.reason === "string") {
        setNote(watch.reason);
      } else {
        setNote("The watch response was not the expected shape.");
      }
      await loadScheduled(address);
    } catch {
      setNote("The check request failed before a result came back.");
    } finally {
      setRunning(false);
    }
  }

  const entries = [...local, ...scheduled].sort((left, right) =>
    left.checkedAt < right.checkedAt ? 1 : left.checkedAt > right.checkedAt ? -1 : 0,
  );

  return (
    <div>
      <h2 className="section-title">Agent check</h2>
      <p className="help">
        Run check now loads this treasury again and records the policy result. The same
        address and policy are registered for the daily cron.
      </p>
      <div className="actions">
        <button type="button" className="btn" onClick={() => void runCheck()} disabled={running}>
          {running ? "Checking…" : "Run check now"}
        </button>
      </div>
      {note ? <p className="note">{note}</p> : null}
      <p className="note">
        This list stays in this browser. GET /api/cron re-checks treasuries saved in
        data/agent.json and rejects any request whose Authorization header is not Bearer
        CRON_SECRET. The schedule is 0 12 * * * UTC. On the Hobby plan, Vercel runs a cron
        at most once a day and may invoke it any time from 12:00:00 through 12:59:59 UTC.
        Vercel does not keep data/agent.json, so a hosted cron has nothing to re-check
        until a treasury is registered on that server. Telegram is sent only when both
        TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID are set and a breach message is new.
      </p>

      <h2 className="section-title">Check timeline</h2>
      {!ready || entries.length === 0 ? (
        <p className="note">No checks yet.</p>
      ) : (
        <ol className="list">
          {entries.map((entry, index) => {
            const alert = telegramLine(entry);
            return (
              <li key={`${entry.source}:${entry.checkedAt}:${index}`} className="banner">
                <strong>{entry.source === "cron" ? "Scheduled check" : "Run check now"}</strong>
                <p className="status-line">
                  <time dateTime={entry.checkedAt}>{entry.checkedAt}</time>
                </p>
                {entry.ok ? (
                  <>
                    <p>Runway: {entry.runwayLabel}</p>
                    <p>
                      Total:{" "}
                      {entry.totalValueUsd === null
                        ? "Not available"
                        : `${entry.totalValueUsd} USD`}
                    </p>
                    {entry.breaches.length === 0 ? (
                      <p>No breaches recorded for this check.</p>
                    ) : (
                      <ul className="list">
                        {entry.breaches.map((breach) => (
                          <li key={`${breach.kind}:${breach.message}`}>{breach.message}</li>
                        ))}
                      </ul>
                    )}
                  </>
                ) : (
                  <p>{entry.reason}</p>
                )}
                {alert ? <p>{alert}</p> : null}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

function entryFromCheck(address: string, payload: unknown): TimelineEntry | null {
  if (!isRecord(payload) || typeof payload.checkedAt !== "string") {
    return null;
  }
  if (payload.ok === false && typeof payload.reason === "string") {
    return {
      checkedAt: payload.checkedAt,
      address,
      source: "manual",
      ok: false,
      reason: payload.reason,
      runwayLabel: null,
      totalValueUsd: null,
      breaches: [],
      telegram: null,
      telegramReason: null,
    };
  }
  if (payload.ok !== true || typeof payload.address !== "string") {
    return null;
  }
  if (typeof payload.runwayLabel !== "string") {
    return null;
  }
  if (payload.totalValueUsd !== null && typeof payload.totalValueUsd !== "string") {
    return null;
  }
  if (!Array.isArray(payload.breaches) || !payload.breaches.every(isBreach)) {
    return null;
  }
  return {
    checkedAt: payload.checkedAt,
    address: payload.address,
    source: "manual",
    ok: true,
    reason: null,
    runwayLabel: payload.runwayLabel,
    totalValueUsd: payload.totalValueUsd,
    breaches: payload.breaches.map((breach) => ({
      kind: breach.kind,
      message: breach.message,
      current: breach.current,
      limit: breach.limit,
    })),
    telegram: null,
    telegramReason: null,
  };
}
