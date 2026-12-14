import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { WalletSection, WhalesSkeleton } from "@/components/whales/whale-sections";
import { shortAddress } from "@/lib/format";
import { isSolanaAddress } from "@/lib/user-data/validate";

export async function generateMetadata({ params }: PageProps<"/wallet/[address]">): Promise<Metadata> {
  const { address } = await params;
  return { title: isSolanaAddress(address) ? `Wallet ${shortAddress(address, 4)}` : "Wallet" };
}

/** Every large trade Thirdscan has kept for one wallet (not its full history). */
export default function WalletPage({ params }: PageProps<"/wallet/[address]">) {
  return (
    <div className="space-y-3 sm:space-y-4">
      <Suspense fallback={<WhalesSkeleton />}>
        <Wallet params={params} />
      </Suspense>
    </div>
  );
}

async function Wallet({ params }: Pick<PageProps<"/wallet/[address]">, "params">) {
  const { address } = await params;
  if (!isSolanaAddress(address)) notFound();
  return <WalletSection address={address} />;
}
