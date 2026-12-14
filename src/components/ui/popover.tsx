"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * Where to open a popover: centred under `el`, kept on screen; above it when
 * there isn't room for `height` below.
 */
export function anchorBelow(el: HTMLElement, width = 280, height = 180): { x: number; y: number; above: boolean } {
  const r = el.getBoundingClientRect();
  const half = width / 2 + 8;
  const x = Math.min(Math.max(r.left + r.width / 2, half), window.innerWidth - half);
  const above = r.bottom + 8 + height > window.innerHeight && r.top - 8 - height > 0;
  return { x, y: above ? r.top - 8 : r.bottom + 8, above };
}

/**
 * A small floating panel at a fixed point (see `anchorBelow`). Closes on an
 * outside click or tap, Escape, scroll or resize. Focuses its first field or
 * button. Clicks inside don't reach the page (it may sit over a link row).
 */
export function Popover({
  x,
  y,
  label,
  width = 260,
  above = false,
  stayOpen = false,
  onClose,
  children,
}: {
  x: number;
  y: number;
  label: string;
  width?: number;
  /** `y` is the bottom edge (opens upwards). */
  above?: boolean;
  /** Keep it open on scroll and resize (a form: the phone keyboard resizes the window). */
  stayOpen?: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    const outside = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) close.current();
    };
    const dismiss = () => close.current();
    document.addEventListener("mousedown", outside);
    document.addEventListener("touchstart", outside);
    document.addEventListener("keydown", outside);
    if (!stayOpen) {
      window.addEventListener("scroll", dismiss, { passive: true });
      window.addEventListener("resize", dismiss);
    }
    ref.current?.querySelector<HTMLElement>("input, button")?.focus();
    return () => {
      document.removeEventListener("mousedown", outside);
      document.removeEventListener("touchstart", outside);
      document.removeEventListener("keydown", outside);
      window.removeEventListener("scroll", dismiss);
      window.removeEventListener("resize", dismiss);
    };
  }, [stayOpen]);

  return createPortal(
    <div
      ref={ref}
      role="dialog"
      aria-label={label}
      style={{ left: x, top: y, width }}
      className={`fade-in fixed z-[60] -translate-x-1/2 ${above ? "-translate-y-full" : ""} rounded-xl border border-border-strong bg-surface p-3.5 shadow-2xl shadow-black/60`}
      onClick={(e) => e.stopPropagation()}
    >
      {children}
    </div>,
    document.body,
  );
}

/** The sign-in nudge used by stars and Save buttons: never a redirect. */
export function SignInPrompt({ text, onSignIn, onClose }: { text: string; onSignIn: () => void; onClose: () => void }) {
  return (
    <>
      <p className="text-[13px] leading-snug text-foreground">{text}</p>
      <p className="mt-1 text-xs text-muted">Free, with email or a Solana wallet. Browsing never needs it.</p>
      <div className="mt-3 flex items-center gap-2">
        <button type="button" onClick={onSignIn} className="btn-primary !px-3.5 !py-1.5 !text-[13px]">
          Sign in
        </button>
        <button type="button" onClick={onClose} className="rounded-lg px-2.5 py-1.5 text-[13px] text-muted hover:text-foreground">
          Not now
        </button>
      </div>
    </>
  );
}
