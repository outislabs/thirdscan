import type { NextRequest } from "next/server";
import { errorResponse, json } from "@/lib/api";
import { getToken, TTL } from "@/lib/coingecko";
import { getNetwork, type NetworkId } from "@/lib/networks";

// Base58 (Solana) or 0x-hex (EVM) addresses; rejects anything path-like.
const ADDRESS_RE = /^(?:[1-9A-HJ-NP-Za-km-z]{32,44}|0x[0-9a-fA-F]{40})$/;

/** GET /api/networks/{network}/tokens/{address}?include=top_pools */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/networks/[network]/tokens/[address]">) {
  try {
    const { network, address } = await ctx.params;
    getNetwork(network);
    if (!ADDRESS_RE.test(address)) throw new RangeError("Invalid token address");
    const token = await getToken(network as NetworkId, address, {
      includeTopPools: req.nextUrl.searchParams.get("include") === "top_pools",
    });
    return json(token, TTL.onchain);
  } catch (err) {
    return errorResponse(err);
  }
}
