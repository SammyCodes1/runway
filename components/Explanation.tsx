"use client";

import { useState } from "react";

import type { Policy } from "@/lib/policy";

type BreachLine = {
  kind: string;
  message: string;
  current: string;
  limit: string;
};

type ExplainPayload = {
  ok: boolean;
  checkedAt: string;
  totalValueUsd: string | null;
  runwayLabel: string;
  runwayNote: string | null;
  breaches: BreachLine[];
  unchecked: string[];
  explanation: string | null;
  reason: string | null;
};

function isBreach(value: unknown): value is BreachLine {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const row = value as Record<string, unknown>;
  return (
    typeof row.kind === "string" &&
    typeof row.message === "string" &&
    typeof row.current === "string" &&
    typeof row.limit === "string"
  );
}

function readPayload(value: unknown): ExplainPayload | { reason: string } {
  if (typeof value !== "object" || value === null) {
    return { reason: "The explanation response was not the expected shape." };
  }
  const row = value as Record<string, unknown>;
  if (typeof row.checkedAt !== "string") {
    return { reason: "The explanation response was not the expected shape." };
  }
  if (row.ok === false && typeof row.reason === "string" && !Array.isArray(row.breaches)) {
    return {
      ok: false,
      checkedAt: row.checkedAt,
      totalValueUsd: null,
      runwayLabel: "",
      runwayNote: null,
      breaches: [],
      unchecked: [],
      explanation: null,
      reason: row.reason,
    };
  }
  if (typeof row.runwayLabel !== "string") {
    return { reason: "The explanation response was not the expected shape." };
  }
  if (row.totalValueUsd !== null && typeof row.totalValueUsd !== "string") {
    return { reason: "The explanation response was not the expected shape." };
  }
  if (!Array.isArray(row.breaches) || !row.breaches.every(isBreach)) {
    return { reason: "The explanation response was not the expected shape." };
  }
  if (!Array.isArray(row.unchecked) || !row.unchecked.every((item) => typeof item === "string")) {
    return { reason: "The explanation response was not the expected shape." };
  }
  return {
    ok: row.ok === true && typeof row.explanation === "string",
    checkedAt: row.checkedAt,
    totalValueUsd: row.totalValueUsd,
    runwayLabel: row.runwayLabel,
    runwayNote: typeof row.runwayNote === "string" ? row.runwayNote : null,
    breaches: row.breaches,
    unchecked: row.unchecked,
    explanation: typeof row.explanation === "string" ? row.explanation : null,
    reason: typeof row.reason === "string" ? row.reason : null,
  };
}

export function Explanation({ address, policy }: { address: string; policy: Policy }) {
  const [running, setRunning] = useState(false);
  const [payload, setPayload] = useState<ExplainPayload | null>(null);
  const [note, setNote] = useState<string | null>(null);

  async function explain(): Promise<void> {
    setRunning(true);
    setNote(null);
    try {
      const response = await fetch("/api/explain", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          address,
          minRunwayMonths: policy.minRunwayMonths,
          monthlyBurnUsd: policy.monthlyBurnUsd,
          maxSingleAssetPct: policy.maxSingleAssetPct,
          minLiquidityUsd: policy.minLiquidityUsd,
          maxPriceImpactPct: policy.maxPriceImpactPct,
          stableMints: policy.stableMints,
        }),
      });
      const body: unknown = await response.json();
      const parsed = readPayload(body);
      if ("ok" in parsed) {
        setPayload(parsed);
      } else {
        setPayload(null);
        setNote(parsed.reason);
      }
    } catch {
      setNote("The explanation request failed before a result came back.");
    } finally {
      setRunning(false);
    }
  }

  const configuredMiss = payload?.reason === "OPENAI_API_KEY is unset.";

  return (
    <div>
      <h2 className="section-title">Explanation</h2>
      <p className="help">
        Optional. The server checks the treasury again and asks the model to describe
        only that result.
      </p>
      <div className="actions">
        <button type="button" className="btn-quiet" onClick={() => void explain()} disabled={running}>
          {running ? "Explaining…" : "Explain these figures"}
        </button>
      </div>
      {running ? <p className="note">Loading a fresh check, then writing from those figures.</p> : null}
      {note ? <p className="banner banner-warn">{note}</p> : null}
      {payload && configuredMiss ? (
        <p className="note">Explanation is not configured. OPENAI_API_KEY is unset.</p>
      ) : null}
      {payload && !configuredMiss ? (
        <div className="stack" style={{ gap: 16 }}>
          <div className="banner">
            <strong>
              <time dateTime={payload.checkedAt}>{payload.checkedAt}</time>
            </strong>
            <p>Runway: {payload.runwayLabel || "Not available"}</p>
            <p>
              Total:{" "}
              {payload.totalValueUsd === null ? "Not available" : `${payload.totalValueUsd} USD`}
            </p>
            {payload.runwayNote ? <p>{payload.runwayNote}</p> : null}
            {payload.breaches.length === 0 ? (
              <p>No breaches in this check.</p>
            ) : (
              <ul className="list">
                {payload.breaches.map((breach) => (
                  <li key={`${breach.kind}:${breach.message}`}>{breach.message}</li>
                ))}
              </ul>
            )}
            {payload.unchecked.map((item) => (
              <p key={item}>{item}</p>
            ))}
          </div>
          <p className="lbl">Explanation generated from the data above</p>
          {payload.explanation ? (
            <p className="note">{payload.explanation}</p>
          ) : (
            <p className="banner banner-warn">
              <strong>Not available</strong>
              {payload.reason ?? "The explanation was not returned."}
            </p>
          )}
        </div>
      ) : null}
    </div>
  );
}
