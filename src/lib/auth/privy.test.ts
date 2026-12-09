import { exportSPKI, generateKeyPair, SignJWT } from "jose";
import { beforeAll, describe, expect, it } from "vitest";
import { AuthError, bearerToken, privyConfigFromEnv, toPem, verifyAccessToken, type PrivyAuthConfig } from "./privy";

const APP_ID = "test-app-id";
const USER = "did:privy:cm123abc";
let config: PrivyAuthConfig;
let privateKey: CryptoKey;
let otherKey: CryptoKey;

beforeAll(async () => {
  const pair = await generateKeyPair("ES256");
  privateKey = pair.privateKey;
  otherKey = (await generateKeyPair("ES256")).privateKey;
  // The dashboard shows the key's base64 body; the PEM armour is optional.
  const pem = await exportSPKI(pair.publicKey);
  config = { appId: APP_ID, verificationKey: pem.replace(/-----[^-]+-----|\s/g, "") };
});

function token(over: { iss?: string; aud?: string; sub?: string; exp?: string | number; key?: CryptoKey; alg?: string } = {}) {
  return new SignJWT({ sid: "session-1" })
    .setProtectedHeader({ alg: over.alg ?? "ES256" })
    .setIssuer(over.iss ?? "privy.io")
    .setAudience(over.aud ?? APP_ID)
    .setSubject(over.sub ?? USER)
    .setIssuedAt()
    .setExpirationTime(over.exp ?? "1h")
    .sign(over.key ?? privateKey);
}

async function reason(p: Promise<unknown>): Promise<string> {
  try {
    await p;
    return "ok";
  } catch (e) {
    return e instanceof AuthError ? `${e.reason}:${e.status}` : `other:${String(e)}`;
  }
}

describe("verifyAccessToken", () => {
  it("accepts a valid Privy token and returns the user", async () => {
    const u = await verifyAccessToken(await token(), config);
    expect(u.userId).toBe(USER);
    expect(u.sessionId).toBe("session-1");
    expect(u.expiresAt).toBeGreaterThan(Date.now() / 1000);
  });

  it("accepts the key as PEM or with literal \\n line breaks", async () => {
    const pem = toPem(config.verificationKey);
    expect(pem.startsWith("-----BEGIN PUBLIC KEY-----\n")).toBe(true);
    const t = await token();
    expect((await verifyAccessToken(t, { appId: APP_ID, verificationKey: pem })).userId).toBe(USER);
    expect((await verifyAccessToken(t, { appId: APP_ID, verificationKey: pem.replace(/\n/g, "\\n") })).userId).toBe(USER);
  });

  it("rejects expired tokens", async () => {
    expect(await reason(verifyAccessToken(await token({ exp: Math.floor(Date.now() / 1000) - 60 }), config))).toBe("expired:401");
  });

  it("rejects another app's token, another issuer, and another signer", async () => {
    expect(await reason(verifyAccessToken(await token({ aud: "someone-else" }), config))).toBe("invalid:401");
    expect(await reason(verifyAccessToken(await token({ iss: "evil.example" }), config))).toBe("invalid:401");
    expect(await reason(verifyAccessToken(await token({ key: otherKey }), config))).toBe("invalid:401");
  });

  it("rejects a subject that isn't a Privy user, and tampered or junk tokens", async () => {
    expect(await reason(verifyAccessToken(await token({ sub: "admin" }), config))).toBe("invalid:401");
    const [h, , s] = (await token()).split(".");
    const forged = Buffer.from(JSON.stringify({ sub: "did:privy:victim", iss: "privy.io", aud: APP_ID, exp: 9e9 })).toString("base64url");
    expect(await reason(verifyAccessToken(`${h}.${forged}.${s}`, config))).toBe("invalid:401");
    expect(await reason(verifyAccessToken("a.b.c", config))).toBe("malformed:401");
  });

  it("rejects unsigned (alg: none) tokens", async () => {
    const enc = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
    const none = `${enc({ alg: "none" })}.${enc({ sub: USER, iss: "privy.io", aud: APP_ID, exp: 9e9 })}.`;
    expect(await reason(verifyAccessToken(none, config))).not.toBe("ok");
  });

  it("reports a server without sign-in configured as 503", async () => {
    expect(await reason(verifyAccessToken(await token(), null))).toBe("not_configured:503");
    expect(await reason(verifyAccessToken(await token(), { appId: APP_ID, verificationKey: "not-a-key" }))).toBe("not_configured:503");
  });
});

describe("bearerToken", () => {
  it("reads a bearer token and rejects missing or malformed headers", () => {
    expect(bearerToken("Bearer aa.bb.cc")).toBe("aa.bb.cc");
    expect(bearerToken("bearer aa.bb.cc ")).toBe("aa.bb.cc");
    expect(() => bearerToken(null)).toThrow(expect.objectContaining({ reason: "missing" }));
    expect(() => bearerToken("Basic dXNlcjpwYXNz")).toThrow(expect.objectContaining({ reason: "malformed" }));
    expect(() => bearerToken("Bearer not-a-jwt")).toThrow(expect.objectContaining({ reason: "malformed" }));
  });
});

describe("privyConfigFromEnv", () => {
  it("needs both the app ID and the verification key", () => {
    expect(privyConfigFromEnv({ NEXT_PUBLIC_PRIVY_APP_ID: "a", PRIVY_VERIFICATION_KEY: '"k"' })).toEqual({ appId: "a", verificationKey: "k" });
    expect(privyConfigFromEnv({ NEXT_PUBLIC_PRIVY_APP_ID: "a" })).toBeNull();
    expect(privyConfigFromEnv({ PRIVY_VERIFICATION_KEY: "k" })).toBeNull();
  });
});
