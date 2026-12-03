import type { NextRequest } from "next/server";
import { errorResponse, json } from "@/lib/api";
import { TTL } from "@/lib/coingecko";
import { DEFAULT_CHART_RANGE, isChartRange } from "@/lib/chart-ranges";
import { getNetwork, isValidAddress, type NetworkId } from "@/lib/networks";
import { getChartCandles } from "@/lib/ohlcv";

/** GET /api/networks/{network}/pools/{pool}/ohlcv?range=1h|4h|1d|1w&token={address} */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/networks/[network]/pools/[pool]/ohlcv">) {
  try {
    const { network, pool } = await ctx.params;
    getNetwork(network);
    if (!isValidAddress(network, pool)) throw new RangeError("Invalid pool address");
    const sp = req.nextUrl.searchParams;
    const range = sp.get("range") ?? DEFAULT_CHART_RANGE;
    if (!isChartRange(range)) throw new RangeError("range must be one of 1h, 4h, 1d, 1w");
    const token = sp.get("token") ?? undefined;
    if (token && !isValidAddress(network, token)) throw new RangeError("Invalid token address");
    const candles = await getChartCandles(network as NetworkId, pool, range, token);
    return json({ range, candles }, TTL.ohlcv);
  } catch (err) {
    return errorResponse(err);
  }
}
