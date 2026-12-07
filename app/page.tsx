import { Suspense } from "react";

import { AddressForm } from "@/components/AddressForm";
import { Attribution } from "@/components/Attribution";
import { SolPricePanel } from "@/components/SolPricePanel";
import { PriceSkeleton } from "@/components/Skeleton";

export default function Home() {
  return (
    <>
      <h1 className="display">
        How many months
        <em>of runway are left.</em>
      </h1>
      <p className="lede">
        Paste a wallet or Squads vault. Runway loads the holdings and prices
        each one. Every figure stays tied to the response it came from.
      </p>
      <AddressForm />
      <div className="notes">
        <p className="note">
          Paste an address to load holdings. Wallet connect is on the rebalance
          plan, after the treasury opens.
        </p>
        <p className="note">A demo treasury address has not been provided yet.</p>
      </div>
      <div className="stack follow">
        <Suspense fallback={<PriceSkeleton />}>
          <SolPricePanel />
        </Suspense>
        <Attribution />
      </div>
    </>
  );
}
