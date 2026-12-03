import type { NextRequest } from "next/server";
import { errorResponse, json } from "@/lib/api";
import { getToken, TTL } from "@/lib/coingecko";
import { getNetwork, isValidAddress, type NetworkId } from "@/lib/networks";

/** GET /api/networks/{network}/tokens/{address}?include=top_pools */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/networks/[network]/tokens/[address]">) {
  try {
    const { network, address } = await ctx.params;
    getNetwork(network);
    if (!isValidAddress(network, address)) throw new RangeError("Invalid token address");
    const token = await getToken(network as NetworkId, address, {
      includeTopPools: req.nextUrl.searchParams.get("include") === "top_pools",
    });
    return json(token, TTL.onchain);
  } catch (err) {
    return errorResponse(err);
  }
}
