import { unstable_rethrow } from "next/navigation";
import { Card, SectionError } from "@/components/ui/card";
import { type Candle, DEFAULT_CHART_RANGE } from "@/lib/chart-ranges";
import { describeError } from "@/lib/describe-error";
import type { NetworkId } from "@/lib/networks";
import { getChartCandles } from "@/lib/ohlcv";
import { loadTokenPools, pickMainPool } from "@/lib/token-data";
import { PriceChart } from "./price-chart";

type ChartData =
  | { kind: "ok"; pool: string; poolLabel: string; candles: Candle[] }
  | { kind: "no-pool" }
  | { kind: "error"; error: unknown };

async function loadChart(network: NetworkId, address: string): Promise<ChartData> {
  try {
    const main = pickMainPool(await loadTokenPools(network, address), address);
    if (!main) return { kind: "no-pool" };
    const candles = await getChartCandles(network, main.address, DEFAULT_CHART_RANGE, address);
    return {
      kind: "ok",
      pool: main.address,
      poolLabel: `${main.name}${main.dex ? ` on ${main.dex.name}` : ""}`,
      candles,
    };
  } catch (error) {
    unstable_rethrow(error);
    return { kind: "error", error };
  }
}

/** Loads the main pool + default-range candles on the server; the client handles range toggles. */
export async function TokenChart({ network, address }: { network: NetworkId; address: string }) {
  const data = await loadChart(network, address);
  if (data.kind === "error") {
    return (
      <Card title="Price">
        <SectionError {...describeError(data.error, "Chart")} />
      </Card>
    );
  }
  if (data.kind === "no-pool") {
    return (
      <Card title="Price">
        <p className="text-sm text-muted">No pool to chart yet.</p>
      </Card>
    );
  }
  return (
    <PriceChart
      network={network}
      pool={data.pool}
      token={address}
      poolLabel={data.poolLabel}
      initialRange={DEFAULT_CHART_RANGE}
      initialCandles={data.candles}
    />
  );
}
