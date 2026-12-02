import type { Metadata } from "next";
import { ComingSoon } from "@/components/coming-soon";

export const metadata: Metadata = { title: "Stocks" };

export default function StocksPage() {
  return <ComingSoon title="Stocks" blurb="Tokenized stocks on Solana will appear here." />;
}
