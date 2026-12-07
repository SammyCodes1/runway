import { COINGECKO_ATTRIBUTION, GECKOTERMINAL_ATTRIBUTION } from "@/lib/coingecko";

export function Attribution({ includeOnchain = false }: { includeOnchain?: boolean }) {
  return (
    <footer className="footer">
      <div className="brand-block">
        <p className="note">{COINGECKO_ATTRIBUTION.text}</p>
        <a className="brand-link" href={COINGECKO_ATTRIBUTION.href}>
          <img
            className="brand-logo"
            src="/brand/coingecko-lockup.svg"
            alt="CoinGecko"
          />
        </a>
      </div>
      {includeOnchain ? (
        <div className="brand-block">
          <p className="note">{GECKOTERMINAL_ATTRIBUTION.text}</p>
          <a className="brand-link" href={GECKOTERMINAL_ATTRIBUTION.href}>
            <img
              className="brand-logo"
              src="/brand/geckoterminal-lockup.svg"
              alt="GeckoTerminal"
            />
          </a>
        </div>
      ) : null}
    </footer>
  );
}
