import type { NextRequest } from "next/server";
import { errorResponse, intParam, json } from "@/lib/api";
import { getNewPools, TTL } from "@/lib/coingecko";
import { getNetwork, type NetworkId } from "@/lib/networks";

/** GET /api/networks/{network}/pools/new?page=1 */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/networks/[network]/pools/new">) {
  try {
    const { network } = await ctx.params;
    getNetwork(network);
    const pools = await getNewPools(network as NetworkId, {
      page: intParam(req.nextUrl.searchParams.get("page")),
    });
    return json({ network, pools }, TTL.onchain);
  } catch (err) {
    return errorResponse(err);
  }
}
