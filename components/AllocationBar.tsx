import type { HoldingView } from "@/lib/holdings";

export function AllocationBar({ holdings }: { holdings: HoldingView[] }) {
  const priced = holdings.filter((row) => row.allocationPct !== null);
  const shown = priced.slice(0, 8);

  if (shown.length === 0) {
    return (
      <p className="note">Allocation is not available until a holding has a USD value.</p>
    );
  }

  return (
    <div className="list">
      {shown.map((row) => (
        <div key={row.mint} className="alloc">
          <span className="alloc-name">{row.symbol ?? "No symbol"}</span>
          <span className="track">
            <span
              className="fill"
              style={{ width: `${Math.min(100, Number(row.allocationPct))}%` }}
            />
          </span>
          <span className="num">{row.allocationPct}%</span>
        </div>
      ))}
      {priced.length > shown.length ? (
        <p className="note">
          Showing the 8 largest shares. The table lists every loaded holding.
        </p>
      ) : null}
    </div>
  );
}
