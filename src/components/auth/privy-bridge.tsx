"use client";

import { PrivyProvider, usePrivy } from "@privy-io/react-auth";
import { toSolanaWalletConnectors } from "@privy-io/react-auth/solana";
import { useEffect } from "react";
import { accountLabel } from "@/lib/auth/label";
import type { AuthActions, AuthState } from "./auth-context";

// Created once: the connectors list must be stable across renders.
const solanaConnectors = toSolanaWalletConnectors();

/**
 * Privy's provider, mounted beside the page (not around it) so the page never
 * waits for the SDK. Login is email or an external Solana wallet; Privy never
 * creates embedded wallets here.
 */
export function PrivyBridge({ appId, onChange }: { appId: string; onChange: (state: AuthState, actions: AuthActions) => void }) {
  return (
    <PrivyProvider
      appId={appId}
      config={{
        loginMethods: ["email", "wallet"],
        appearance: {
          theme: "dark",
          accentColor: "#a97cff",
          walletChainType: "solana-only",
          landingHeader: "Sign in to Thirdscan",
          loginMessage: "Save tokens and screens. Browsing never needs an account.",
          showWalletLoginFirst: false,
        },
        externalWallets: { solana: { connectors: solanaConnectors } },
        embeddedWallets: { ethereum: { createOnLogin: "off" }, solana: { createOnLogin: "off" } },
      }}
    >
      <Sync onChange={onChange} />
    </PrivyProvider>
  );
}

function Sync({ onChange }: { onChange: (state: AuthState, actions: AuthActions) => void }) {
  const { ready, authenticated, user, login, logout, getAccessToken } = usePrivy();
  useEffect(() => {
    if (!ready) return;
    const signedIn = authenticated && !!user;
    onChange(
      { status: signedIn ? "signed-in" : "signed-out", userId: signedIn ? user.id : null, label: signedIn ? accountLabel(user) : "" },
      { login: () => login(), logout, getAccessToken },
    );
  }, [ready, authenticated, user, login, logout, getAccessToken, onChange]);
  return null;
}
