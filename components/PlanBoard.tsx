"use client";

import type { HoldingView } from "@/lib/holdings";
import { planRebalance, type RebalancePlan } from "@/lib/rebalance";

import { JupiterQuote } from "@/components/JupiterQuote";
import { SquadsProposalButton, SquadsStatus } from "@/components/SquadsProposal";
import { WalletConnect } from "@/components/WalletProviders";
import { useStoredPolicy } from "@/components/useStoredPolicy";

function Weights({ title, rows }: { title: string; rows: RebalancePlan["before"]["weights"] }) {
  return (
    <div>
      <h3 className="section-title">{title}</h3>
      <ul className="list">
        {rows.slice(0, 8).map((row) => (
          <li key={row.mint} className="weight">
            <span className="break">{row.symbol ?? row.mint}</span>
            <span className="num">
              {row.valueUsd} USD
              {row.weightPct === null ? "" : ` · ${row.weightPct}%`}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function PlanBoard({
  address,
  totalValueUsd,
  holdings,
}: {
  address: string;
  totalValueUsd: string | null;
  holdings: HoldingView[];
}) {
  const policy = useStoredPolicy(address);
  const plan = planRebalance(
    holdings.map((holding) => ({
      mint: holding.mint,
      symbol: holding.symbol,
      valueUsd: holding.valueUsd,
      priceUsd: holding.priceUsd,
      amount: holding.amount,
      topPoolLiquidityUsd: holding.topPoolLiquidityUsd,
    })),
    totalValueUsd,
    policy,
  );

  function exportPlan() {
    const blob = new Blob([JSON.stringify({ address, policy, plan }, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "runway-plan.json";
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="stack">
      <p className="note">{plan.note}</p>
      <SquadsStatus address={address} />
      <WalletConnect />
      <div className="pair">
        <div>
          <Weights title="Before" rows={plan.before.weights} />
          <p className="note">
            Stablecoins {plan.before.stableUsd} USD. Runway {plan.before.runwayLabel}.
          </p>
        </div>
        <div>
          <Weights title="After the estimate" rows={plan.after.weights} />
          <p className="note">
            Stablecoins {plan.after.stableUsd} USD. Runway {plan.after.runwayLabel}.
          </p>
        </div>
      </div>
      {plan.steps.length === 0 ? (
        <p className="note">
          No sell was drafted. The rules that can be checked did not produce a
          sell, or a figure needed for one is not available.
        </p>
      ) : (
        <div>
          {plan.steps.map((step, index) => (
            <article key={`${step.sellMint}:${index}`} className="step">
              <h2 className="section-title">Sell {step.sellSymbol ?? step.sellMint}</h2>
              <p className="note">
                {step.cappedByLiquidity ? <span className="tag">Capped by liquidity</span> : null}{" "}
                <span className="tag">Estimated</span>
              </p>
              <p className="note">{step.reason}</p>
              <dl className="source" style={{ marginTop: 12 }}>
                <div>
                  <dt>Sell value</dt>
                  <dd className="num">{step.sellValueUsd} USD</dd>
                </div>
                <div>
                  <dt>Token amount</dt>
                  <dd className="num">{step.sellAmount ?? "Not available"}</dd>
                </div>
                <div>
                  <dt>Buy</dt>
                  <dd>USDC</dd>
                </div>
                <div>
                  <dt>Expected out</dt>
                  <dd className="num">{step.expectedOutUsd} USD</dd>
                </div>
                <div>
                  <dt>Price impact</dt>
                  <dd className="num">
                    {step.priceImpactPct === null
                      ? "Not available"
                      : `${step.priceImpactPct}% at 2 decimal places`}
                  </dd>
                </div>
              </dl>
              <JupiterQuote
                sellMint={step.sellMint}
                sellAmount={step.sellAmount}
                decimals={holdings.find((holding) => holding.mint === step.sellMint)?.decimals ?? null}
                maxPriceImpactPct={policy.maxPriceImpactPct}
              />
              <SquadsProposalButton
                address={address}
                sellMint={step.sellMint}
                sellAmount={step.sellAmount}
                decimals={holdings.find((holding) => holding.mint === step.sellMint)?.decimals ?? null}
                maxPriceImpactPct={policy.maxPriceImpactPct}
              />
            </article>
          ))}
        </div>
      )}
      {plan.unmet.length > 0 ? (
        <div className="banner banner-warn">
          <strong>Still short</strong>
          {plan.unmet.map((note) => (
            <p key={note} style={{ margin: "8px 0 0" }}>
              {note}
            </p>
          ))}
        </div>
      ) : (
        <p className="banner banner-ok">
          <strong>Clear</strong>
          The estimate meets the rules that can be checked.
        </p>
      )}
      <div>
        <p className="note">
          Each step can be signed by the connected wallet, or proposed to a Squads v4 multisig when
          this address is the multisig account. JSON export stays available either way.
        </p>
        <div className="actions">
          <button type="button" className="btn" onClick={exportPlan}>
            Export plan (JSON)
          </button>
        </div>
      </div>
    </div>
  );
}
