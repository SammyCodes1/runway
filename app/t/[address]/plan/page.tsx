import Link from "next/link";
import { Suspense } from "react";

import { Attribution } from "@/components/Attribution";
import { PlanBoard } from "@/components/PlanBoard";
import { TreasurySkeleton } from "@/components/Skeleton";
import { getHoldings } from "@/lib/holdings";

async function PlanLoader({ params }: { params: Promise<{ address: string }> }) {
  const { address } = await params;
  const result = await getHoldings(decodeURIComponent(address));
  if (!result.ok) {
    return (
      <section>
        <h1 className="display display-sm">
          Rebalance plan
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
          Rebalance plan
          <em>estimated, not signed.</em>
        </h1>
        <p className="lede mono break">{result.address}</p>
        <p className="notes">
          <Link className="link" href={`/t/${encodeURIComponent(result.address)}`}>
            Back to treasury
          </Link>
        </p>
      </header>
      <PlanBoard
        address={result.address}
        totalValueUsd={result.totalValueUsd}
        holdings={result.holdings}
      />
      <Attribution includeOnchain={result.usesOnchainCoinGecko} />
    </section>
  );
}

export default function Page({ params }: { params: Promise<{ address: string }> }) {
  return (
    <Suspense fallback={<TreasurySkeleton />}>
      <PlanLoader params={params} />
    </Suspense>
  );
}
