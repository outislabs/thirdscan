import { exportSPKI, generateKeyPair, SignJWT } from "jose";
import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const APP_ID = "test-app-id";
let sign: (sub: string) => Promise<string>;

beforeAll(async () => {
  const pair = await generateKeyPair("ES256");
  vi.stubEnv("NEXT_PUBLIC_PRIVY_APP_ID", APP_ID);
  vi.stubEnv("PRIVY_VERIFICATION_KEY", await exportSPKI(pair.publicKey));
  sign = (sub) => new SignJWT({}).setProtectedHeader({ alg: "ES256" }).setIssuer("privy.io").setAudience(APP_ID).setSubject(sub).setExpirationTime("1h").sign(pair.privateKey);
});

const { GET } = await import("./route");
const req = (auth?: string) => new Request("http://localhost/api/me", { headers: auth ? { authorization: auth } : {} });

describe("GET /api/me", () => {
  it("returns the user for a valid token, uncached", async () => {
    const res = await GET(req(`Bearer ${await sign("did:privy:abc")}`));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ userId: "did:privy:abc" });
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("is 401 without a token or with a bad one", async () => {
    const none = await GET(req());
    expect(none.status).toBe(401);
    expect((await none.json()).reason).toBe("missing");
    expect((await GET(req("Bearer x.y.z"))).status).toBe(401);
  });

  it("is 503 when sign-in isn't configured", async () => {
    vi.stubEnv("PRIVY_VERIFICATION_KEY", "");
    expect((await GET(req(`Bearer ${await sign("did:privy:abc")}`))).status).toBe(503);
  });
});
