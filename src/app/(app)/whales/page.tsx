import type { Metadata } from "next";
import { Suspense } from "react";
import { WhalesSection, WhalesSkeleton } from "@/components/whales/whale-sections";

export const metadata: Metadata = { title: "Whales" };

/** Wallets behind the largest trades Thirdscan saw in the last 24 hours (Supabase only, no CoinGecko calls per view). */
export default function WhalesPage() {
  return (
    <div className="space-y-3 sm:space-y-4">
      <Suspense fallback={<WhalesSkeleton />}>
        <WhalesSection />
      </Suspense>
    </div>
  );
}
