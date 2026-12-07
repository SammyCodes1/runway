"use client";

import { useState } from "react";

import { CheckTimeline } from "@/components/CheckTimeline";
import { Explanation } from "@/components/Explanation";
import { SourceDetails } from "@/components/SourceDetails";
import { useStoredPolicy, writeStoredPolicy } from "@/components/useStoredPolicy";
import { evaluatePolicy, type Policy, type PolicyHolding } from "@/lib/policy";
import { STABLE_MINTS } from "@/lib/stables";

function breachTitle(kind: string): string {
  if (kind === "runway") {
    return "Runway";
  }
  if (kind === "concentration") {
    return "Concentration";
  }
  return "Liquidity";
}

export function PolicyPanel({
  address,
  totalValueUsd,
  holdings,
}: {
  address: string;
  totalValueUsd: string | null;
  holdings: PolicyHolding[];
}) {
  const policy = useStoredPolicy(address);
  const [draft, setDraft] = useState<{ address: string; text: string } | null>(null);
  const storedExtras = policy.stableMints
    .filter((mint) => mint !== STABLE_MINTS.USDC && mint !== STABLE_MINTS.USDT)
    .join("\n");
  const extraMints = draft?.address === address ? draft.text : storedExtras;

  function update(field: keyof Policy, value: string) {
    writeStoredPolicy(address, { ...policy, [field]: value });
  }

  function updateExtras(value: string) {
    setDraft({ address, text: value });
    const extras = value
      .split(/\s+/)
      .map((mint) => mint.trim())
      .filter((mint) => mint.length > 0);
    writeStoredPolicy(address, {
      ...policy,
      stableMints: [STABLE_MINTS.USDC, STABLE_MINTS.USDT, ...extras],
    });
  }

  const evaluation = evaluatePolicy(holdings, totalValueUsd, policy);

  return (
    <section className="stack">
      <dl className="stats">
        <div className="stat">
          <dt>Runway</dt>
          <dd className="num">{evaluation.runwayLabel}</dd>
          {evaluation.runwayNote ? <p className="foot">{evaluation.runwayNote}</p> : null}
        </div>
      </dl>

      <form className="fields">
        <label className="field-block">
          <span className="lbl">Minimum runway (months)</span>
          <span className="help">How many months of stablecoins you want on hand.</span>
          <input
            value={policy.minRunwayMonths}
            onChange={(event) => update("minRunwayMonths", event.target.value)}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            className="field num"
          />
        </label>
        <label className="field-block">
          <span className="lbl">Monthly burn (USD)</span>
          <span className="help">What the team spends in a typical month.</span>
          <input
            value={policy.monthlyBurnUsd}
            onChange={(event) => update("monthlyBurnUsd", event.target.value)}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            placeholder="Enter a burn"
            className="field num"
          />
        </label>
        <label className="field-block">
          <span className="lbl">Max single asset (%)</span>
          <span className="help">Largest share one non-stablecoin may have.</span>
          <input
            value={policy.maxSingleAssetPct}
            onChange={(event) => update("maxSingleAssetPct", event.target.value)}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            className="field num"
          />
        </label>
        <label className="field-block">
          <span className="lbl">Minimum liquidity (USD)</span>
          <span className="help">Flag a token whose top pool is below this.</span>
          <input
            value={policy.minLiquidityUsd}
            onChange={(event) => update("minLiquidityUsd", event.target.value)}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            className="field num"
          />
        </label>
        <label className="field-block span-2">
          <span className="lbl">Max price impact (%)</span>
          <span className="help">Saved for the rebalance draft. Not applied yet.</span>
          <input
            value={policy.maxPriceImpactPct}
            onChange={(event) => update("maxPriceImpactPct", event.target.value)}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            className="field num"
          />
        </label>
        <label className="field-block span-2">
          <span className="lbl">More stablecoin mints</span>
          <span className="help">
            USDC and USDT are already included. Add one mint per line. Saved in this
            browser for this address.
          </span>
          <textarea
            value={extraMints}
            onChange={(event) => updateExtras(event.target.value)}
            rows={3}
            autoComplete="off"
            spellCheck={false}
            className="field"
          />
        </label>
      </form>

      <div>
        <h2 className="section-title">Policy check</h2>
        {evaluation.breaches.length === 0 ? (
          <p className="banner banner-ok">
            <strong>Clear</strong>
            No breaches for the rules that can be checked.
          </p>
        ) : (
          <ul className="list">
            {evaluation.breaches.map((breach) => (
              <li
                key={`${breach.kind}:${breach.token ?? "treasury"}:${breach.current}`}
                className="banner banner-danger"
              >
                <strong>Breach · {breachTitle(breach.kind)}</strong>
                <p style={{ margin: "8px 0 0" }}>{breach.message}</p>
                <p className="status-line" style={{ margin: "8px 0 0" }}>
                  Current {breach.current}. Limit {breach.limit}.
                </p>
                <SourceDetails sources={breach.sources} />
              </li>
            ))}
          </ul>
        )}
        {evaluation.unchecked.length > 0 ? (
          <ul className="list" style={{ marginTop: 16 }}>
            {evaluation.unchecked.map((note) => (
              <li key={note} className="note">
                {note}
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      <Explanation address={address} policy={policy} />
      <CheckTimeline address={address} policy={policy} />
    </section>
  );
}
