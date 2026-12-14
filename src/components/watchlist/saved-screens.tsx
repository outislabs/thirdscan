"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth/auth-context";
import { Card } from "@/components/ui/card";
import { screenSummary } from "@/lib/user-data/screen-name";
import { SCREEN_NAME_MAX, SCREENS_MAX, screenHref, type SavedScreen } from "@/lib/user-data/validate";

type Load = { user: string; screens: SavedScreen[] } | { user: string; error: true } | null;

const errorOf = async (res: Response, fallback: string) => ((await res.json().catch(() => ({}))) as { error?: string }).error ?? fallback;

/**
 * Saved Ask questions and Screener filter sets, newest first: open (reruns
 * on live data), rename, delete. Only for signed-in users.
 */
export function SavedScreens() {
  const { status: auth, userId, authFetch } = useAuth();
  const [load, setLoad] = useState<Load>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (auth !== "signed-in" || !userId) return;
    let live = true;
    authFetch("/api/me/screens")
      .then(async (res) => {
        if (!res.ok) throw new Error(String(res.status));
        const { screens } = (await res.json()) as { screens: SavedScreen[] };
        if (live) setLoad({ user: userId, screens });
      })
      .catch(() => live && setLoad({ user: userId, error: true }));
    return () => {
      live = false;
    };
    // authFetch follows the session; the user is what matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auth, userId]);

  if (auth !== "signed-in") return null;
  const mine = load && load.user === userId ? load : null;
  const screens = mine && "screens" in mine ? mine.screens : null;
  const setScreens = (next: SavedScreen[]) => userId && setLoad({ user: userId, screens: next });

  async function rename(s: SavedScreen) {
    const name = draft.trim();
    if (!screens || !name || name === s.name) return setEditing(null);
    setBusy(s.id);
    setMessage(null);
    try {
      const res = await authFetch(`/api/me/screens/${s.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      if (!res.ok) return setMessage(await errorOf(res, "Couldn't rename it."));
      const { screen } = (await res.json()) as { screen: SavedScreen };
      setScreens(screens.map((x) => (x.id === s.id ? screen : x)));
      setEditing(null);
    } catch {
      setMessage("Couldn't reach Thirdscan. Try again.");
    } finally {
      setBusy(null);
    }
  }

  async function remove(s: SavedScreen) {
    if (!screens) return;
    setBusy(s.id);
    setMessage(null);
    try {
      const res = await authFetch(`/api/me/screens/${s.id}`, { method: "DELETE" });
      if (!res.ok && res.status !== 404) return setMessage(await errorOf(res, "Couldn't delete it."));
      setScreens(screens.filter((x) => x.id !== s.id));
    } catch {
      setMessage("Couldn't reach Thirdscan. Try again.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card
      className="!px-0 !pb-1"
      title={<span className="px-3.75 sm:px-6">Saved screens</span>}
      action={screens && screens.length > 0 ? <span className="num px-3.75 text-xs text-muted sm:px-6">{screens.length} of {SCREENS_MAX}</span> : undefined}
    >
      {message && (
        <p role="alert" className="border-t border-border px-4 py-2.5 text-xs text-warn sm:px-6">
          {message}
        </p>
      )}
      {mine && "error" in mine ? (
        <p role="alert" className="border-t border-border px-4 py-8 text-center text-sm text-muted sm:px-6">
          Couldn&apos;t load your saved screens. Refresh in a moment.
        </p>
      ) : !screens ? (
        <div aria-hidden className="space-y-3 border-t border-border px-4 py-4 sm:px-6">
          <div className="skeleton h-4 w-48" />
          <div className="skeleton h-3 w-72 max-w-full" />
        </div>
      ) : screens.length === 0 ? (
        <p className="border-t border-border px-4 py-8 text-center text-sm text-muted sm:px-6">
          Nothing saved yet. Use <span className="text-foreground">Save</span> above the results in{" "}
          <Link href="/ask" className="text-foreground underline underline-offset-2">
            Ask
          </Link>{" "}
          or the{" "}
          <Link href="/screener" className="text-foreground underline underline-offset-2">
            Screener
          </Link>{" "}
          to rerun a question or filter set later.
        </p>
      ) : (
        <ul className="divide-y divide-border border-t border-border">
          {screens.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 sm:flex-nowrap sm:px-6">
              {editing === s.id ? (
                <form
                  className="flex min-w-0 flex-1 items-center gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    rename(s);
                  }}
                >
                  <input
                    aria-label="Screen name"
                    autoFocus
                    value={draft}
                    maxLength={SCREEN_NAME_MAX}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => e.key === "Escape" && setEditing(null)}
                    className="min-w-0 flex-1 rounded-lg border border-border bg-surface-2 px-3 py-1.5 text-[16px] outline-none focus:border-border-strong sm:text-sm"
                  />
                  <button type="submit" disabled={busy === s.id} className="btn-primary !px-3 !py-1.5 !text-[13px] disabled:opacity-60">
                    Save
                  </button>
                  <button type="button" onClick={() => setEditing(null)} className="px-1.5 py-1.5 text-[13px] text-muted hover:text-foreground">
                    Cancel
                  </button>
                </form>
              ) : (
                <>
                  <Link href={screenHref(s)} className="group min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="truncate font-medium group-hover:underline group-hover:underline-offset-2">{s.name}</span>
                      <span className="shrink-0 rounded border border-border px-1.5 text-[10px] tracking-wide text-muted uppercase">
                        {s.kind === "ask" ? "Ask" : "Screener"}
                      </span>
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-muted">{screenSummary(s)}</span>
                  </Link>
                  <span className="flex shrink-0 items-center gap-1 text-[13px]">
                    <Link href={screenHref(s)} className="rounded-lg px-2 py-1.5 text-foreground hover:bg-surface-2">
                      Open
                    </Link>
                    <button
                      type="button"
                      onClick={() => {
                        setDraft(s.name);
                        setEditing(s.id);
                      }}
                      className="rounded-lg px-2 py-1.5 text-muted hover:bg-surface-2 hover:text-foreground"
                    >
                      Rename
                    </button>
                    <button
                      type="button"
                      disabled={busy === s.id}
                      onClick={() => remove(s)}
                      aria-label={`Delete ${s.name}`}
                      className="rounded-lg px-2 py-1.5 text-muted hover:bg-surface-2 hover:text-down disabled:opacity-60"
                    >
                      Delete
                    </button>
                  </span>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
