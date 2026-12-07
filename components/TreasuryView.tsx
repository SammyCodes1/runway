import Link from "next/link";

import { Attribution } from "@/components/Attribution";
import { AllocationBar } from "@/components/AllocationBar";
import { HoldingsTable } from "@/components/HoldingsTable";
import { PolicyPanel } from "@/components/PolicyPanel";
import { SourceDetails } from "@/components/SourceDetails";
import { getHoldings } from "@/lib/holdings";

export async function TreasuryView({
  params,
}: {
  params: Promise<{ address: string }>;
}) {
  const { address } = await params;
  const result = await getHoldings(decodeURIComponent(address));

  if (!result.ok) {
    return (
      <section>
        <h1 className="display display-sm">
          Treasury
          <em>not available.</em>
        </h1>
        <p className="lede">{result.reason}</p>
        <p className="notes">
          <Link className="link" href="/">
            Try another address
          </Link>
        </p>
      </section>
    );
  }

  return (
    <section className="stack">
      <header>
        <h1 className="display display-sm">
          Treasury
          <em>for this address.</em>
        </h1>
        <p className="lede mono break">{result.address}</p>
      </header>

      {result.fallbackReason ? (
        <p className="banner banner-warn">
          <strong>Fallback</strong>
          {result.fallbackReason}
        </p>
      ) : (
        <p className="note">
          Balances and prices come from CoinGecko wallet balances for the Solana
          network.
        </p>
      )}

      <dl className="stats">
        <div className="stat">
          <dt>Total value</dt>
          <dd className="num">
            {result.totalValueUsd === null ? "Not available" : `${result.totalValueUsd} USD`}
          </dd>
          {result.totalValueNote ? <p className="foot">{result.totalValueNote}</p> : null}
        </div>
        <div className="stat">
          <dt>Stablecoin share</dt>
          <dd className="num">
            {result.stableSharePct === null ? "Not available" : `${result.stableSharePct}%`}
          </dd>
          <p className="foot">
            Stablecoins held:{" "}
            {result.stableValueUsd === null ? "Not available" : `${result.stableValueUsd} USD`}
          </p>
          {result.stableSharePct === "0" &&
          result.stableValueUsd !== null &&
          result.stableValueUsd !== "0" ? (
            <p className="foot">
              Rounded to 2 decimal places. The stablecoin value above is the exact figure.
            </p>
          ) : null}
          {result.stableNote ? <p className="foot">{result.stableNote}</p> : null}
        </div>
      </dl>

      <PolicyPanel
        address={result.address}
        totalValueUsd={result.totalValueUsd}
        holdings={result.holdings.map((holding) => ({
          mint: holding.mint,
          symbol: holding.symbol,
          valueUsd: holding.valueUsd,
          topPoolLiquidityUsd: holding.topPoolLiquidityUsd,
        }))}
      />

      <SourceDetails sources={result.summarySources} />

      {result.incompleteReason ? <p className="note">{result.incompleteReason}</p> : null}

      <p className="note">
        <Link className="link" href={`/t/${encodeURIComponent(result.address)}/plan`}>
          Open the rebalance estimate
        </Link>
      </p>

      <div>
        <h2 className="section-title">Allocation</h2>
        <AllocationBar holdings={result.holdings} />
      </div>

      <div>
        <h2 className="section-title">Holdings</h2>
        <HoldingsTable holdings={result.holdings} />
      </div>

      <p className="note">
        JSON for this address:{" "}
        <a
          className="link"
          href={`/api/holdings?address=${encodeURIComponent(result.address)}`}
        >
          /api/holdings
        </a>
      </p>
      <Attribution includeOnchain={result.usesOnchainCoinGecko} />
    </section>
  );
}
