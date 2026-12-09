import { userStore } from "@/lib/user-data/store";
import { BadRequestError, jsonNoStore, readJson, userRoute } from "@/lib/user-data/route";
import { isScreenId, parseScreenName } from "@/lib/user-data/validate";

type Ctx = RouteContext<"/api/me/screens/[id]">;

async function screenId(ctx: Ctx): Promise<string> {
  const { id } = await ctx.params;
  if (!isScreenId(id)) throw new BadRequestError("Unknown screen.");
  return id;
}

/** PATCH /api/me/screens/:id {name} -> the renamed screen; 404 if it isn't yours. */
export const PATCH = userRoute<Ctx>(async (req, user, ctx) => {
  const id = await screenId(ctx);
  const name = parseScreenName((await readJson(req) as { name?: unknown } | null)?.name);
  if (!name.ok) throw new BadRequestError(name.error);
  const screen = await userStore.renameScreen(user.userId, id, name.value);
  return screen ? jsonNoStore({ screen }) : jsonNoStore({ error: "Screen not found." }, 404);
});

/** DELETE /api/me/screens/:id; 404 if it isn't yours. */
export const DELETE = userRoute<Ctx>(async (_req, user, ctx) => {
  const { removed } = await userStore.deleteScreen(user.userId, await screenId(ctx));
  return removed ? jsonNoStore({ removed }) : jsonNoStore({ error: "Screen not found." }, 404);
});
