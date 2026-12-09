import { importSPKI, jwtVerify, errors as joseErrors, type CryptoKey } from "jose";

/**
 * Privy access-token verification, done locally with the app's verification
 * key (ES256), so a signed-in request costs no call to Privy. Pure apart from
 * reading the environment; `requireUser` in ./server.ts is the entry point.
 *
 * A Privy access token is a JWT signed with ES256, issuer "privy.io",
 * audience = the app ID, subject = the user's Privy DID ("did:privy:…"),
 * valid for about an hour.
 */

export const PRIVY_ISSUER = "privy.io";

export type AuthFailure = "missing" | "malformed" | "expired" | "invalid" | "not_configured";

export class AuthError extends Error {
  constructor(
    public readonly reason: AuthFailure,
    message: string,
  ) {
    super(message);
    this.name = "AuthError";
  }
  /** 503 when the server isn't set up for sign-in; 401 otherwise. */
  get status(): number {
    return this.reason === "not_configured" ? 503 : 401;
  }
}

export interface VerifiedUser {
  /** Privy user ID (DID), the key for all user data. */
  userId: string;
  sessionId: string | null;
  /** Epoch seconds. */
  expiresAt: number;
}

export interface PrivyAuthConfig {
  appId: string;
  /** SPKI public key: PEM, or the bare base64 body the Privy dashboard shows. */
  verificationKey: string;
}

/** PEM from a dashboard value that may be bare base64, single-line or have literal "\n"s. */
export function toPem(key: string): string {
  const body = key
    .replace(/\\n/g, "\n")
    .replace(/-----(BEGIN|END) PUBLIC KEY-----/g, "")
    .replace(/\s+/g, "");
  const lines = body.match(/.{1,64}/g) ?? [];
  return `-----BEGIN PUBLIC KEY-----\n${lines.join("\n")}\n-----END PUBLIC KEY-----`;
}

const keyCache = new Map<string, Promise<CryptoKey>>();
function publicKey(key: string): Promise<CryptoKey> {
  let k = keyCache.get(key);
  if (!k) {
    k = importSPKI(toPem(key), "ES256");
    k.catch(() => keyCache.delete(key));
    keyCache.set(key, k);
  }
  return k;
}

/** The token from an `Authorization: Bearer …` header value. */
export function bearerToken(header: string | null | undefined): string {
  if (!header) throw new AuthError("missing", "Sign in required.");
  const m = /^Bearer\s+([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)\s*$/i.exec(header);
  if (!m) throw new AuthError("malformed", "The Authorization header isn't a bearer token.");
  return m[1];
}

/** Verify a Privy access token: signature, ES256, issuer, audience (our app) and expiry. */
export async function verifyAccessToken(token: string, config: PrivyAuthConfig | null): Promise<VerifiedUser> {
  if (!config) throw new AuthError("not_configured", "Sign-in isn't configured on this server.");
  let key: CryptoKey;
  try {
    key = await publicKey(config.verificationKey);
  } catch {
    throw new AuthError("not_configured", "The Privy verification key couldn't be read.");
  }
  try {
    const { payload } = await jwtVerify(token, key, {
      issuer: PRIVY_ISSUER,
      audience: config.appId,
      algorithms: ["ES256"],
      clockTolerance: 5,
    });
    if (typeof payload.sub !== "string" || !payload.sub.startsWith("did:privy:") || typeof payload.exp !== "number") {
      throw new AuthError("invalid", "The token has no Privy user.");
    }
    return { userId: payload.sub, sessionId: typeof payload.sid === "string" ? payload.sid : null, expiresAt: payload.exp };
  } catch (err) {
    if (err instanceof AuthError) throw err;
    if (err instanceof joseErrors.JWTExpired) throw new AuthError("expired", "The sign-in has expired; sign in again.");
    if (err instanceof joseErrors.JWSInvalid || err instanceof joseErrors.JWTInvalid) throw new AuthError("malformed", "The token isn't a valid JWT.");
    throw new AuthError("invalid", "The token couldn't be verified.");
  }
}

/** Config from the environment, or null when sign-in isn't set up. */
export function privyConfigFromEnv(env: Record<string, string | undefined> = process.env): PrivyAuthConfig | null {
  const appId = env.NEXT_PUBLIC_PRIVY_APP_ID?.trim();
  const verificationKey = env.PRIVY_VERIFICATION_KEY?.trim().replace(/^"|"$/g, "");
  return appId && verificationKey ? { appId, verificationKey } : null;
}
