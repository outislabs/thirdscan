import type { NextRequest } from "next/server";
import { errorResponse, json } from "@/lib/api";
import { DEFAULT_NETWORK, getNetwork, type NetworkId } from "@/lib/networks";
import { loadStockRadar } from "@/lib/stocks/load-radar";

/**
 * GET /api/stocks?network=solana -> tokenized stocks with their token price,
 * real stock price and premium/discount, largest gap first.
 */
export async function GET(req: NextRequest) {
  try {
    const network = req.nextUrl.searchParams.get("network") ?? DEFAULT_NETWORK;
    getNetwork(network);
    const radar = await loadStockRadar(network as NetworkId, Date.now());
    return json(radar, 30);
  } catch (err) {
    return errorResponse(err);
  }
}
