import type { NextRequest } from "next/server";
import { errorResponse, json } from "@/lib/api";
import { searchTokens, TTL } from "@/lib/coingecko";
import { DEFAULT_NETWORK, getNetwork, type NetworkId } from "@/lib/networks";

const MIN_QUERY = 2;
const MAX_QUERY = 64;

/** GET /api/search?q=bonk&network=solana -> up to 8 matching tokens. */
export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const network = sp.get("network") ?? DEFAULT_NETWORK;
    getNetwork(network);
    const q = (sp.get("q") ?? "").trim();
    if (q.length < MIN_QUERY || q.length > MAX_QUERY) {
      throw new RangeError(`q must be ${MIN_QUERY}-${MAX_QUERY} characters`);
    }
    const results = await searchTokens(network as NetworkId, q);
    return json({ query: q, results }, TTL.search);
  } catch (err) {
    return errorResponse(err);
  }
}
