import type { NextRequest } from "next/server";
import { errorResponse, json } from "@/lib/api";
import { DEFAULT_NETWORK, getNetwork, type NetworkId } from "@/lib/networks";
import { loadSectorOverview } from "@/lib/sectors/load-sectors";

/** GET /api/sectors?network=solana -> sector volumes, shares, changes and top tokens. */
export async function GET(req: NextRequest) {
  try {
    const network = req.nextUrl.searchParams.get("network") ?? DEFAULT_NETWORK;
    getNetwork(network);
    const overview = await loadSectorOverview(network as NetworkId);
    return json({ ...overview, generatedAt: Date.now() }, 300);
  } catch (err) {
    return errorResponse(err);
  }
}
