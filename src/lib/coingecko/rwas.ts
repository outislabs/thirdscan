import "server-only";

import { cgFetch, TTL } from "./client";
import type { RwaIssuer, RwaListItem } from "./types";

/** Real world assets: underlying stocks/ETFs and the tokens that track them. */

/** Every supported RWA with its ticker and asset type (`/rwas/list`). */
export function getRwaList() {
  return cgFetch<RwaListItem[]>("/rwas/list", {
    revalidate: TTL.rwa,
    tags: ["rwas:list"],
  });
}

/** An issuer and all of its tokens, with contract addresses per chain (`/rwas/issuers/{id}`). */
export function getRwaIssuer(id: string) {
  return cgFetch<RwaIssuer>(`/rwas/issuers/${encodeURIComponent(id)}`, {
    revalidate: TTL.rwa,
    tags: [`rwas:issuer:${id}`],
  });
}
