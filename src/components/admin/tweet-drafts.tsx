"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth/auth-context";
import { Card } from "@/components/ui/card";
import { formatAge } from "@/lib/format";
import { composerUrl, tweetLength } from "@/lib/tweets/compose";
import { TWEETS_CONFIG } from "@/lib/tweets/config";
import { KIND_LABEL, type TweetDraft, type TweetStatus } from "@/lib/tweets/types";

type Tab = TweetStatus;
type Load = { key: string; drafts: TweetDraft[] } | { key: string; error: "not_found" | "failed"; message?: string } | null;

const TABS: { id: Tab; label: string }[] = [
  { id: "new", label: "New" },
  { id: "posted", label: "Posted" },
  { id: "dismissed", label: "Dismissed" },
];

const BUTTON = "inline-flex h-8 items-center rounded-lg border border-border px-3 text-[13px] transition-colors hover:bg-surface-2 disabled:opacity-50";

function NotFound() {
  return (
    <div className="grid min-h-[50vh] place-items-center text-center">
      <div>
        <p className="text-lg font-medium">Page not found</p>
        <p className="mt-1 text-sm text-muted">This page doesn&apos;t exist.</p>
      </div>
    </div>
  );
}

/**
 * Tweet drafts, newest first. "Post on X" opens X's composer with the text
 * filled in (nothing is posted until you press Post there); "Mark posted" and
 * "Dismiss" move a draft out of New.
 */
export function TweetDrafts() {
  const { status: auth, userId, authFetch } = useAuth();
  const [tab, setTab] = useState<Tab>("new");
  const [load, setLoad] = useState<Load>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const key = `${userId}:${tab}`;

  useEffect(() => {
    if (auth !== "signed-in" || !userId) return;
    let live = true;
    const k = `${userId}:${tab}`;
    authFetch(`/api/admin/tweets?status=${tab}`)
      .then(async (res) => {
        if (res.status === 404) return live && setLoad({ key: k, error: "not_found" });
        const body = (await res.json().catch(() => ({}))) as { drafts?: TweetDraft[]; error?: string };
        if (!res.ok || !body.drafts) return live && setLoad({ key: k, error: "failed", message: body.error });
        if (live) setLoad({ key: k, drafts: body.drafts });
      })
      .catch(() => live && setLoad({ key: k, error: "failed" }));
    return () => {
      live = false;
    };
    // authFetch follows the session; the user and tab are what matter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auth, userId, tab]);

  if (auth === "loading") return <p className="text-sm text-muted">Loading…</p>;
  if (auth !== "signed-in") return <NotFound />;
  const current = load && load.key === key ? load : null;
  if (current && "error" in current && current.error === "not_found") return <NotFound />;
  const drafts = current && "drafts" in current ? current.drafts : null;

  async function setStatus(d: TweetDraft, status: TweetStatus) {
    setBusy(d.id);
    setMessage(null);
    try {
      const res = await authFetch(`/api/admin/tweets/${d.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      if (!res.ok) {
        setMessage(((await res.json().catch(() => ({}))) as { error?: string }).error ?? "Couldn't update the draft.");
        return;
      }
      setLoad((prev) => (prev && "drafts" in prev ? { ...prev, drafts: prev.drafts.filter((x) => x.id !== d.id) } : prev));
    } catch {
      setMessage("Couldn't update the draft.");
    } finally {
      setBusy(null);
    }
  }

  async function copy(d: TweetDraft) {
    try {
      await navigator.clipboard.writeText(d.text);
      setCopied(d.id);
      setTimeout(() => setCopied((c) => (c === d.id ? null : c)), 1500);
    } catch {
      setMessage("Copy isn't allowed in this browser. Select the text instead.");
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-3 sm:space-y-4">
      <Card
        title="Tweet drafts"
        action={
          <div role="tablist" className="flex gap-1">
            {TABS.map((t) => (
              <button
                key={t.id}
                role="tab"
                type="button"
                aria-selected={tab === t.id}
                onClick={() => setTab(t.id)}
                className={`h-8 rounded-lg px-3 text-[13px] transition-colors ${tab === t.id ? "bg-surface-3 text-foreground" : "text-muted hover:text-foreground"}`}
              >
                {t.label}
              </button>
            ))}
          </div>
        }
      >
        <p className="text-sm text-muted">
          Written from Thirdscan&apos;s own data: a batch every {TWEETS_CONFIG.scheduledEveryMinutes / 60} hours, plus one for each
          new high-priority signal. Post on X opens X with the tweet filled in; nothing is posted until you press Post there.
        </p>
        {message && (
          <p role="alert" className="mt-3 text-sm text-down">
            {message}
          </p>
        )}
      </Card>

      {!current && <p className="text-sm text-muted">Loading drafts…</p>}
      {current && "error" in current && (
        <p role="alert" className="text-sm text-down">
          {current.message ?? "Couldn't load the drafts. Refresh the page."}
        </p>
      )}
      {drafts && drafts.length === 0 && <p className="text-sm text-muted">No drafts here yet.</p>}

      {drafts?.map((d) => {
        const length = tweetLength(d.text);
        return (
          <article key={d.id} className="card p-4 sm:p-5">
            <header className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-muted">
              <span className="rounded-md bg-surface-3 px-1.5 py-0.5 text-foreground">{KIND_LABEL[d.kind]}</span>
              <span>{d.source === "instant" ? "High-priority signal" : d.source === "manual" ? "Made by hand" : "Scheduled"}</span>
              <span aria-hidden>·</span>
              <time dateTime={d.createdAt}>{formatAge(d.createdAt)} ago</time>
              <span aria-hidden>·</span>
              <span>{d.model ? "AI-written" : "Template"}</span>
              <span className={`ml-auto tabular-nums ${length > TWEETS_CONFIG.maxLength ? "text-down" : ""}`}>
                {length}/{TWEETS_CONFIG.maxLength}
              </span>
            </header>
            <p className="whitespace-pre-wrap break-words text-[15px] leading-relaxed">{d.text}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {d.status === "new" ? (
                <>
                  <a href={composerUrl(d.text)} target="_blank" rel="noopener noreferrer" className="inline-flex h-8 items-center rounded-lg bg-white px-3 text-[13px] font-medium text-black transition-colors hover:bg-zinc-200">
                    Post on X
                  </a>
                  <button type="button" className={BUTTON} onClick={() => copy(d)}>
                    {copied === d.id ? "Copied" : "Copy"}
                  </button>
                  <button type="button" className={BUTTON} disabled={busy === d.id} onClick={() => setStatus(d, "posted")}>
                    Mark posted
                  </button>
                  <button type="button" className={`${BUTTON} text-muted`} disabled={busy === d.id} onClick={() => setStatus(d, "dismissed")}>
                    Dismiss
                  </button>
                </>
              ) : (
                <>
                  <button type="button" className={BUTTON} onClick={() => copy(d)}>
                    {copied === d.id ? "Copied" : "Copy"}
                  </button>
                  <button type="button" className={BUTTON} disabled={busy === d.id} onClick={() => setStatus(d, "new")}>
                    Back to new
                  </button>
                </>
              )}
            </div>
          </article>
        );
      })}
    </div>
  );
}
