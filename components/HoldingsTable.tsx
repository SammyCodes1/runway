import type { HoldingView } from "@/lib/holdings";

import { SourceDetails } from "@/components/SourceDetails";

function cell(value: string | null): string {
  return value ?? "Not available";
}

export function HoldingsTable({ holdings }: { holdings: HoldingView[] }) {
  if (holdings.length === 0) {
    return <p className="note">This address has no token balances.</p>;
  }

  return (
    <div className="table-wrap">
      <p className="help">On a narrow screen, scroll sideways for every column.</p>
      <table className="table">
        <thead>
          <tr>
            <th scope="col">Token</th>
            <th className="num" scope="col">
              Amount
            </th>
            <th className="num" scope="col">
              Price USD
            </th>
            <th className="num" scope="col">
              Value USD
            </th>
            <th className="num" scope="col">
              Share
            </th>
            <th scope="col">Liquidity</th>
          </tr>
        </thead>
        <tbody>
          {holdings.map((row) => (
            <tr key={row.mint}>
              <td>
                <div className="token-name">
                  {row.symbol ?? "Not available"}
                  {row.isStable ? <span className="tag">Stablecoin</span> : null}
                </div>
                <div className="mint">{row.mint}</div>
              </td>
              <td className="num break">{cell(row.amount)}</td>
              <td className="num break">{cell(row.priceUsd)}</td>
              <td className="num break">{cell(row.valueUsd)}</td>
              <td className="num">
                {row.allocationPct === null ? "Not available" : `${row.allocationPct}%`}
              </td>
              <td>
                <div className="num">
                  {row.topPoolLiquidityUsd === null
                    ? "Not available"
                    : `${row.topPoolLiquidityUsd} USD`}
                </div>
                {row.topPoolName ? <p className="help">{row.topPoolName}</p> : null}
                <p className="help">{row.liquidityReason}</p>
                <SourceDetails sources={row.sources} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
