import Link from "next/link";

export function Frame({ children }: { children: React.ReactNode }) {
  const cluster = process.env.NEXT_PUBLIC_SOLANA_CLUSTER;

  return (
    <div className="shell">
      <div className="rails" aria-hidden="true">
        <span className="mark nw" />
        <span className="mark ne" />
        <span className="mark sw" />
        <span className="mark se" />
      </div>
      <header className="topbar">
        <Link className="wordmark" href="/">
          Runway
        </Link>
        {cluster ? <p className="cluster">{cluster}</p> : null}
      </header>
      <div className="page">{children}</div>
    </div>
  );
}
