import type { Metadata } from "next";
import { Suspense } from "react";
import { AutoRefresh } from "@/components/auto-refresh";
import { SectorRotation, SectorRotationSkeleton } from "@/components/sectors/sector-rotation";
import { DEFAULT_NETWORK, NETWORKS } from "@/lib/networks";

export const metadata: Metadata = { title: "Sector Rotation" };

export default function SectorsPage() {
  const network = NETWORKS[DEFAULT_NETWORK];
  return (
    <div className="space-y-4">
      <AutoRefresh seconds={300} />
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Sector Rotation</h1>
        <p className="text-sm text-muted">
          Where trading volume is moving on {network.label}: tokenized stocks, RWA, DePIN, AI, memes and DeFi. Each
          token counts once, in the first sector listed; volume is {network.label} DEX volume.
        </p>
      </div>
      <Suspense fallback={<SectorRotationSkeleton />}>
        <SectorRotation network={DEFAULT_NETWORK} />
      </Suspense>
    </div>
  );
}
