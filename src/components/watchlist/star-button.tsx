"use client";

import { useRef, useState } from "react";
import { useAuth } from "@/components/auth/auth-context";
import { StarIcon } from "@/components/icons";
import { anchorBelow, Popover, SignInPrompt } from "@/components/ui/popover";
import { useWatchlist, type StarToken } from "./watchlist-context";

/**
 * Watchlist star. Signed in, it toggles the token. Signed out, it opens a
 * small sign-in prompt next to it (never a redirect). Hidden when sign-in
 * isn't configured. Safe inside clickable rows: it stops the click there.
 */
export function StarButton({ token, size = 16, className = "" }: { token: StarToken; size?: number; className?: string }) {
  const { status: auth, login } = useAuth();
  const list = useWatchlist();
  const ref = useRef<HTMLButtonElement>(null);
  const [prompt, setPrompt] = useState<{ x: number; y: number; above: boolean; text: string; signIn: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  if (auth === "disabled") return null;
  const on = auth === "signed-in" && list.has(token.address);
  const label = on ? `Remove ${token.symbol ?? "token"} from watchlist` : `Add ${token.symbol ?? "token"} to watchlist`;

  const anchor = () => anchorBelow(ref.current!, 260);

  async function onClick(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (auth !== "signed-in") {
      setPrompt({ ...anchor(), text: "Sign in to save tokens to your watchlist.", signIn: true });
      return;
    }
    if (busy) return;
    setBusy(true);
    const error = await list.toggle(token);
    setBusy(false);
    if (error) setPrompt({ ...anchor(), text: error, signIn: false });
  }

  return (
    <>
      <button
        ref={ref}
        type="button"
        onClick={onClick}
        aria-pressed={on}
        aria-label={label}
        title={label}
        className={`relative z-10 grid size-8 shrink-0 place-items-center rounded-lg transition-colors ${
          on ? "text-warn hover:text-warn/80" : "text-subtle hover:bg-surface-2 hover:text-foreground"
        } ${className}`}
      >
        <StarIcon size={size} filled={on} />
      </button>
      {prompt && (
        <Popover x={prompt.x} y={prompt.y} above={prompt.above} label={prompt.signIn ? "Sign in to save tokens" : "Watchlist"} onClose={() => setPrompt(null)}>
          {prompt.signIn ? (
            <SignInPrompt
              text={prompt.text}
              onClose={() => setPrompt(null)}
              onSignIn={() => {
                setPrompt(null);
                login();
              }}
            />
          ) : (
            <>
              <p className="text-[13px] leading-snug text-foreground">{prompt.text}</p>
              <button type="button" onClick={() => setPrompt(null)} className="mt-3 rounded-lg px-2.5 py-1.5 text-[13px] text-muted hover:text-foreground">
                OK
              </button>
            </>
          )}
        </Popover>
      )}
    </>
  );
}
