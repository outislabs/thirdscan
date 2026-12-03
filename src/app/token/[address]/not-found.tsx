import Link from "next/link";

export default function TokenNotFound() {
  return (
    <section className="grid place-items-center py-24 text-center">
      <div className="max-w-md">
        <h1 className="text-2xl font-semibold tracking-tight">Token not found</h1>
        <p className="mt-2 text-sm text-muted">
          That address isn&apos;t a Solana token CoinGecko tracks. Check the contract address, or search by name.
        </p>
        <Link href="/" className="mt-6 inline-block rounded-md bg-surface-2 px-4 py-2 text-sm hover:bg-border">
          Back to trending
        </Link>
      </div>
    </section>
  );
}
