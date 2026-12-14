"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { useAuth } from "@/components/auth/auth-context";
import { anchorBelow, Popover, SignInPrompt } from "@/components/ui/popover";
import type { QueryFilters } from "@/lib/query/schema";
import { defaultScreenName } from "@/lib/user-data/screen-name";
import { SCREEN_NAME_MAX, type ScreenKind } from "@/lib/user-data/validate";

type Panel = { x: number; y: number; above: boolean; step: "sign-in" | "name" | "saved" };

/**
 * "Save" in the Ask and Screener results header: names the question or
 * filter set (prefilled) and stores it for the Watchlist page. Signed out,
 * it opens the sign-in prompt. Hidden when sign-in isn't configured.
 */
export function SaveScreenButton({ kind, question = null, filters }: { kind: ScreenKind; question?: string | null; filters: QueryFilters }) {
  const { status: auth, login, authFetch } = useAuth();
  const ref = useRef<HTMLButtonElement>(null);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (auth === "disabled") return null;

  function open() {
    setError(null);
    setName(defaultScreenName(kind, question, filters));
    setPanel({ ...anchorBelow(ref.current!, 300), step: auth === "signed-in" ? "name" : "sign-in" });
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!panel || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await authFetch("/api/me/screens", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, kind, question: kind === "ask" ? question : null, filters }),
      });
      if (res.ok) setPanel({ ...panel, step: "saved" });
      else setError(((await res.json().catch(() => ({}))) as { error?: string }).error ?? "Couldn't save this screen.");
    } catch {
      setError("Couldn't reach Thirdscan. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const close = () => setPanel(null);

  return (
    <>
      <button ref={ref} type="button" onClick={open} className="text-xs text-muted underline-offset-2 hover:text-foreground hover:underline">
        Save
      </button>
      {panel && (
        <Popover x={panel.x} y={panel.y} above={panel.above} width={300} label={panel.step === "sign-in" ? "Sign in to save screens" : "Save screen"} stayOpen={panel.step === "name"} onClose={close}>
          {panel.step === "sign-in" ? (
            <SignInPrompt
              text={`Sign in to save this ${kind === "ask" ? "question" : "screen"} and rerun it from your watchlist.`}
              onClose={close}
              onSignIn={() => {
                close();
                login();
              }}
            />
          ) : panel.step === "saved" ? (
            <>
              <p className="text-[13px] text-foreground">Saved. It&apos;s on your Watchlist page.</p>
              <div className="mt-3 flex items-center gap-2">
                <Link href="/watchlist" onClick={close} className="btn-primary !px-3.5 !py-1.5 !text-[13px]">
                  Open Watchlist
                </Link>
                <button type="button" onClick={close} className="rounded-lg px-2.5 py-1.5 text-[13px] text-muted hover:text-foreground">
                  Close
                </button>
              </div>
            </>
          ) : (
            <form onSubmit={save}>
              <label htmlFor="screen-name" className="text-[13px] text-foreground">
                Name
              </label>
              <input
                id="screen-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={SCREEN_NAME_MAX}
                required
                className="mt-1.5 w-full rounded-lg border border-border bg-surface-2 px-3 py-2 text-[16px] text-foreground outline-none focus:border-border-strong sm:text-sm"
              />
              {error && (
                <p role="alert" className="mt-2 text-xs text-warn">
                  {error}
                </p>
              )}
              <div className="mt-3 flex items-center gap-2">
                <button type="submit" disabled={busy || !name.trim()} className="btn-primary !px-3.5 !py-1.5 !text-[13px] disabled:opacity-60">
                  {busy ? "Saving…" : "Save"}
                </button>
                <button type="button" onClick={close} className="rounded-lg px-2.5 py-1.5 text-[13px] text-muted hover:text-foreground">
                  Cancel
                </button>
              </div>
            </form>
          )}
        </Popover>
      )}
    </>
  );
}
