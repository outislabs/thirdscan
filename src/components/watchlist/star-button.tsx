"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useAuth } from "@/components/auth/auth-context";
import { StarIcon } from "@/components/icons";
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
  const [prompt, setPrompt] = useState<{ x: number; y: number; text: string; signIn: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  if (auth === "disabled") return null;
  const on = auth === "signed-in" && list.has(token.address);
  const label = on ? `Remove ${token.symbol ?? "token"} from watchlist` : `Add ${token.symbol ?? "token"} to watchlist`;

  function anchor() {
    const r = ref.current!.getBoundingClientRect();
    return { x: Math.min(Math.max(r.left + r.width / 2, 140), window.innerWidth - 140), y: r.bottom + 8 };
  }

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
        <Prompt
          {...prompt}
          onClose={() => setPrompt(null)}
          onSignIn={() => {
            setPrompt(null);
            login();
          }}
        />
      )}
    </>
  );
}

function Prompt({ x, y, text, signIn, onClose, onSignIn }: { x: number; y: number; text: string; signIn: boolean; onClose: () => void; onSignIn: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) onClose();
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("touchstart", close);
    document.addEventListener("keydown", close);
    window.addEventListener("scroll", onClose, { passive: true });
    window.addEventListener("resize", onClose);
    ref.current?.querySelector<HTMLButtonElement>("button")?.focus();
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("touchstart", close);
      document.removeEventListener("keydown", close);
      window.removeEventListener("scroll", onClose);
      window.removeEventListener("resize", onClose);
    };
  }, [onClose]);

  return createPortal(
    <div
      ref={ref}
      role="dialog"
      aria-label={signIn ? "Sign in to save tokens" : "Watchlist"}
      style={{ left: x, top: y }}
      className="fade-in fixed z-[60] w-[260px] -translate-x-1/2 rounded-xl border border-border-strong bg-surface p-3.5 shadow-2xl shadow-black/60"
      onClick={(e) => e.stopPropagation()}
    >
      <p className="text-[13px] leading-snug text-foreground">{text}</p>
      {signIn && <p className="mt-1 text-xs text-muted">Free, with email or a Solana wallet. Browsing never needs it.</p>}
      <div className="mt-3 flex items-center gap-2">
        {signIn ? (
          <>
            <button type="button" onClick={onSignIn} className="btn-primary !px-3.5 !py-1.5 !text-[13px]">
              Sign in
            </button>
            <button type="button" onClick={onClose} className="rounded-lg px-2.5 py-1.5 text-[13px] text-muted hover:text-foreground">
              Not now
            </button>
          </>
        ) : (
          <button type="button" onClick={onClose} className="rounded-lg px-2.5 py-1.5 text-[13px] text-muted hover:text-foreground">
            OK
          </button>
        )}
      </div>
    </div>,
    document.body,
  );
}
