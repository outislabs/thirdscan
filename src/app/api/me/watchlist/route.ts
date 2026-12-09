import { userStore } from "@/lib/user-data/store";
import { BadRequestError, jsonNoStore, readJson, userRoute } from "@/lib/user-data/route";
import { isSolanaAddress, parseWatchlistAdd } from "@/lib/user-data/validate";

/** GET /api/me/watchlist -> the signed-in user's tokens, newest first. */
export const GET = userRoute(async (_req, user) => jsonNoStore({ items: await userStore.listWatchlist(user.userId) }));

/** POST /api/me/watchlist {address, symbol?, name?, imageUrl?} -> 201 added, 200 already there. */
export const POST = userRoute(async (req, user) => {
  const parsed = parseWatchlistAdd(await readJson(req));
  if (!parsed.ok) throw new BadRequestError(parsed.error);
  const { added } = await userStore.addToWatchlist(user.userId, parsed.value);
  return jsonNoStore({ added, address: parsed.value.address }, added ? 201 : 200);
});

/** DELETE /api/me/watchlist?address=… */
export const DELETE = userRoute(async (req, user) => {
  const address = new URL(req.url).searchParams.get("address");
  if (!isSolanaAddress(address)) throw new BadRequestError("That isn't a Solana token address.");
  const { removed } = await userStore.removeFromWatchlist(user.userId, address);
  return jsonNoStore({ removed, address });
});
