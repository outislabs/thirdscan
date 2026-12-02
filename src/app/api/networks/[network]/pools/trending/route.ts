import type { NextRequest } from "next/server";
import { errorResponse, intParam, json } from "@/lib/api";
import { getTrendingPools, TTL, type TrendingDuration } from "@/lib/coingecko";
import { getNetwork, type NetworkId } from "@/lib/networks";

const DURATIONS: TrendingDuration[] = ["5m", "1h", "6h", "24h"];

/** GET /api/networks/{network}/pools/trending?duration=24h&page=1 */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/networks/[network]/pools/trending">) {
  try {
    const { network } = await ctx.params;
    getNetwork(network);
    const sp = req.nextUrl.searchParams;
    const duration = sp.get("duration") ?? undefined;
    if (duration && !DURATIONS.includes(duration as TrendingDuration)) {
      throw new RangeError(`duration must be one of ${DURATIONS.join(", ")}`);
    }
    const pools = await getTrendingPools(network as NetworkId, {
      duration: duration as TrendingDuration | undefined,
      page: intParam(sp.get("page")),
    });
    return json({ network, pools }, TTL.onchain);
  } catch (err) {
    return errorResponse(err);
  }
}
