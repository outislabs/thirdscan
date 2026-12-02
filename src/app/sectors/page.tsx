import type { Metadata } from "next";
import { ComingSoon } from "@/components/coming-soon";

export const metadata: Metadata = { title: "Sectors" };

export default function SectorsPage() {
  return <ComingSoon title="Sectors" blurb="Sector and category performance will appear here." />;
}
