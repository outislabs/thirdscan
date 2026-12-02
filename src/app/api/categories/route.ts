import type { NextRequest } from "next/server";
import { errorResponse, json } from "@/lib/api";
import { getCategories, getCategoriesList, TTL, type CategoryOrder } from "@/lib/coingecko";

const ORDERS: CategoryOrder[] = [
  "market_cap_desc",
  "market_cap_asc",
  "name_desc",
  "name_asc",
  "market_cap_change_24h_desc",
  "market_cap_change_24h_asc",
];

/** GET /api/categories?order=market_cap_desc  |  GET /api/categories?list=1 (IDs + names only) */
export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    if (sp.get("list") === "1") {
      return json(await getCategoriesList(), TTL.categoriesList);
    }
    const order = sp.get("order") ?? undefined;
    if (order && !ORDERS.includes(order as CategoryOrder)) {
      throw new RangeError(`order must be one of ${ORDERS.join(", ")}`);
    }
    return json(await getCategories(order as CategoryOrder | undefined), TTL.categories);
  } catch (err) {
    return errorResponse(err);
  }
}
