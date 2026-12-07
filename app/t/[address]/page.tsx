import { Suspense } from "react";

import { TreasurySkeleton } from "@/components/Skeleton";
import { TreasuryView } from "@/components/TreasuryView";

export default function Page({
  params,
}: {
  params: Promise<{ address: string }>;
}) {
  return (
    <Suspense fallback={<TreasurySkeleton />}>
      <TreasuryView params={params} />
    </Suspense>
  );
}
