import type { Metadata } from "next";
import { Suspense } from "react";
import { AutoRefresh } from "@/components/auto-refresh";
import { SectorRotation, SectorRotationSkeleton } from "@/components/sectors/sector-rotation";
import { DEFAULT_NETWORK } from "@/lib/networks";

export const metadata: Metadata = { title: "Sector Rotation" };

export default function SectorsPage() {
  return (
    <div className="space-y-3 sm:space-y-4">
      <AutoRefresh seconds={300} />
      <Suspense fallback={<SectorRotationSkeleton />}>
        <SectorRotation network={DEFAULT_NETWORK} />
      </Suspense>
    </div>
  );
}
