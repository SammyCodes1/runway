export function PriceSkeleton() {
  return (
    <div className="stat" aria-hidden="true">
      <div className="bone" style={{ width: 88 }} />
      <div className="bone bone-lg" />
    </div>
  );
}

export function TreasurySkeleton() {
  return (
    <div aria-busy="true" aria-live="polite">
      <p className="help">Loading holdings and prices.</p>
      <div className="stats" style={{ marginTop: 24 }}>
        <div className="stat">
          <div className="bone" style={{ width: 96 }} />
          <div className="bone bone-lg" />
        </div>
        <div className="stat">
          <div className="bone" style={{ width: 120 }} />
          <div className="bone bone-lg" />
        </div>
      </div>
    </div>
  );
}
