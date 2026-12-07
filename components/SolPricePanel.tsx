import { getSolPriceUsd } from "@/lib/coingecko";

import { SourceDetails } from "@/components/SourceDetails";

function formatUsd(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 8,
  }).format(value);
}

export async function SolPricePanel() {
  const result = await getSolPriceUsd();

  if (!result.ok) {
    return (
      <section>
        <h2 className="section-title">SOL price</h2>
        <p className="banner banner-warn">
          <strong>Not available</strong>
          {result.reason}
        </p>
      </section>
    );
  }

  const updated =
    result.lastUpdatedAt === null
      ? "Not available"
      : `${result.lastUpdatedAt} (${new Date(result.lastUpdatedAt * 1000).toISOString()})`;

  return (
    <section>
      <dl className="stats">
        <div className="stat">
          <dt>SOL price</dt>
          <dd className="num">{formatUsd(result.priceUsd)}</dd>
          <p className="foot">Raw value from the response: {result.priceUsd}</p>
        </div>
      </dl>
      <SourceDetails
        sources={[
          {
            label: "Endpoint",
            value: `${result.source.endpoint} on ${result.source.baseUrl}`,
          },
          {
            label: "Params",
            value: `ids=${result.source.params.ids}, vs_currencies=${result.source.params.vs_currencies}, include_last_updated_at=${result.source.params.include_last_updated_at}`,
          },
          { label: "Fetched at", value: result.source.fetchedAt },
          { label: "Cache", value: `${result.source.cache} (45 second in-memory TTL)` },
          { label: "CoinGecko last_updated_at", value: updated },
        ]}
      />
    </section>
  );
}
