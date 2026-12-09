import { shortAddress } from "@/lib/format";

/** The part of a Privy user the UI needs (structural, so this stays free of the SDK). */
export interface PrivyUserLike {
  id: string;
  email?: { address: string } | null;
  linkedAccounts?: ReadonlyArray<{ type: string; address?: string; chainType?: string }>;
}

/** What the account button shows: the email, else the Solana wallet (short), else "Signed in". */
export function accountLabel(user: PrivyUserLike | null | undefined): string {
  if (!user) return "";
  if (user.email?.address) return user.email.address;
  const sol = user.linkedAccounts?.find((a) => a.type === "wallet" && a.chainType === "solana" && a.address);
  if (sol?.address) return shortAddress(sol.address, 4);
  const any = user.linkedAccounts?.find((a) => a.type === "wallet" && a.address);
  return any?.address ? shortAddress(any.address, 4) : "Signed in";
}
