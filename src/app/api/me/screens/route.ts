import { userStore } from "@/lib/user-data/store";
import { BadRequestError, jsonNoStore, readJson, userRoute } from "@/lib/user-data/route";
import { parseScreenInput } from "@/lib/user-data/validate";

/** GET /api/me/screens -> the signed-in user's saved screens, newest first. */
export const GET = userRoute(async (_req, user) => jsonNoStore({ screens: await userStore.listScreens(user.userId) }));

/** POST /api/me/screens {name, kind: "ask" | "screener", question?, filters?} -> 201 with the screen. */
export const POST = userRoute(async (req, user) => {
  const parsed = parseScreenInput(await readJson(req));
  if (!parsed.ok) throw new BadRequestError(parsed.error);
  return jsonNoStore({ screen: await userStore.createScreen(user.userId, parsed.value) }, 201);
});
