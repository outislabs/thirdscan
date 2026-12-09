"use client";

import dynamic from "next/dynamic";
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";

/**
 * Optional sign-in (Privy). Browsing never depends on it: the page tree
 * renders without Privy, and the SDK loads after hydration in a separate
 * subtree (`PrivyBridge`) that reports the session here. Components read it
 * with `useAuth()`; `authFetch` calls `/api/me/*` with the access token.
 */

export type AuthStatus = "loading" | "signed-out" | "signed-in" | "disabled";

export interface AuthState {
  status: AuthStatus;
  userId: string | null;
  /** Email or short Solana address. */
  label: string;
}

export interface AuthActions {
  login: () => void;
  logout: () => Promise<void>;
  getAccessToken: () => Promise<string | null>;
}

interface AuthContextValue extends AuthState {
  login: () => void;
  logout: () => Promise<void>;
  /** fetch() with `Authorization: Bearer <access token>`; throws NotSignedInError without a session. */
  authFetch: (input: string, init?: RequestInit) => Promise<Response>;
}

export class NotSignedInError extends Error {
  constructor() {
    super("Sign in required.");
    this.name = "NotSignedInError";
  }
}

const APP_ID = process.env.NEXT_PUBLIC_PRIVY_APP_ID ?? "";

const AuthContext = createContext<AuthContextValue | null>(null);

// Loaded only in the browser, after the page is interactive.
const PrivyBridge = dynamic(() => import("./privy-bridge").then((m) => m.PrivyBridge), { ssr: false });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: APP_ID ? "loading" : "disabled", userId: null, label: "" });
  const actions = useRef<AuthActions | null>(null);
  // A sign-in asked for before the SDK finished loading opens once it's ready.
  const pendingLogin = useRef(false);

  const onReady = useCallback((next: AuthState, a: AuthActions) => {
    actions.current = a;
    setState((prev) => (prev.status === next.status && prev.userId === next.userId && prev.label === next.label ? prev : next));
    if (pendingLogin.current && next.status === "signed-out") {
      pendingLogin.current = false;
      a.login();
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      ...state,
      login: () => {
        if (actions.current) actions.current.login();
        else pendingLogin.current = true;
      },
      logout: async () => {
        await actions.current?.logout();
      },
      authFetch: async (input, init) => {
        const token = await actions.current?.getAccessToken();
        if (!token) throw new NotSignedInError();
        const headers = new Headers(init?.headers);
        headers.set("Authorization", `Bearer ${token}`);
        return fetch(input, { ...init, headers, cache: "no-store" });
      },
    }),
    [state],
  );

  return (
    <AuthContext.Provider value={value}>
      {children}
      {APP_ID && <PrivyBridge appId={APP_ID} onChange={onReady} />}
    </AuthContext.Provider>
  );
}

const SIGNED_OUT: AuthContextValue = {
  status: "disabled",
  userId: null,
  label: "",
  login: () => {},
  logout: async () => {},
  authFetch: async () => {
    throw new NotSignedInError();
  },
};

/** The session; outside an AuthProvider (e.g. the landing page) sign-in is simply unavailable. */
export function useAuth(): AuthContextValue {
  return useContext(AuthContext) ?? SIGNED_OUT;
}
