"use client";

import { useEffect, useRef, useState } from "react";
import { useAuth } from "./auth-context";

/**
 * Sign in / account menu. "bar" sits in the desktop top bar; "drawer" fills
 * the mobile menu's footer. Hidden entirely when sign-in isn't configured.
 */
export function AccountButton({ variant = "bar", onAction }: { variant?: "bar" | "drawer"; onAction?: () => void }) {
  const { status, label, login, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  if (status === "disabled") return null;

  if (status !== "signed-in") {
    return (
      <button
        type="button"
        onClick={() => {
          onAction?.();
          login();
        }}
        className={
          variant === "bar"
            ? "inline-flex h-10 shrink-0 items-center rounded-xl bg-white px-3.5 text-sm font-medium text-black transition-colors hover:bg-zinc-200"
            : "btn-primary w-full !py-2.5"
        }
      >
        Sign in
      </button>
    );
  }

  if (variant === "drawer") {
    return (
      <div className="panel flex items-center gap-3 px-3.5 py-3">
        <span aria-hidden className="size-2 shrink-0 rounded-full bg-accent" />
        <span className="min-w-0 flex-1 truncate text-sm text-foreground" title={label}>
          {label}
        </span>
        <button
          type="button"
          onClick={() => {
            onAction?.();
            void logout();
          }}
          className="shrink-0 text-[13px] text-muted hover:text-foreground">
          Sign out
        </button>
      </div>
    );
  }

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        className="inline-flex h-10 max-w-[180px] items-center gap-2 rounded-xl border border-border px-3 text-sm text-foreground transition-colors hover:border-white/20"
        title={label}
      >
        <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-accent" />
        <span className="truncate">{label}</span>
      </button>
      {open && (
        <div role="menu" className="absolute top-12 right-0 z-30 w-[240px] rounded-xl border border-border-strong bg-surface p-1.5 shadow-2xl shadow-black/60">
          <p className="truncate px-2.5 pt-1.5 pb-2 text-xs text-muted" title={label}>
            Signed in as <span className="text-foreground">{label}</span>
          </p>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              void logout();
            }}
            className="w-full rounded-lg px-2.5 py-2 text-left text-sm text-muted hover:bg-surface-2 hover:text-foreground"
          >
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}
