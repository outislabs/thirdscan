import Link from "next/link";
import { SearchIcon } from "@/components/icons";

export default function TokenNotFound() {
  return (
    <section className="card grid place-items-center px-6 py-20 text-center">
      <span className="grid size-12 place-items-center rounded-full bg-surface-3 text-muted">
        <SearchIcon size={22} />
      </span>
      <h2 className="mt-5 text-xl font-medium tracking-tight">Token not found</h2>
      <p className="mt-2 max-w-md text-sm text-muted">
        That address isn&apos;t a Solana token CoinGecko tracks. Check the contract address, or search by name.
      </p>
      <Link
        href="/tokens"
        className="mt-7 inline-block rounded-xl border border-border bg-surface-2 px-4 py-2.5 text-sm hover:border-border-strong"
      >
        Back to trending
      </Link>
    </section>
  );
}
