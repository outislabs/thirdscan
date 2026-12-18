import "server-only";

import { supabaseRest } from "@/lib/supabase/server";
import type { RecentDraft } from "./stories";
import type { TweetDraft, TweetKind, TweetSource, TweetStatus } from "./types";

/** Tweet drafts in Supabase (see supabase/migrations/*_tweet_drafts.sql). Reads are uncached. */

const enc = encodeURIComponent;

interface DraftRow {
  id: string;
  dedupe_key: string;
  kind: TweetKind;
  source: TweetSource;
  text: string;
  link: string;
  subject_key: string;
  model: string | null;
  status: TweetStatus;
  created_at: string;
  updated_at: string;
}

const COLUMNS = "id,kind,source,text,link,subject_key,model,status,created_at,updated_at";

const fromRow = (r: Omit<DraftRow, "dedupe_key">): TweetDraft => ({
  id: r.id,
  kind: r.kind,
  source: r.source,
  text: r.text,
  link: r.link,
  subjectKey: r.subject_key,
  model: r.model,
  status: r.status,
  createdAt: new Date(r.created_at).toISOString(),
  updatedAt: new Date(r.updated_at).toISOString(),
});

export interface NewDraft {
  /** Unique: "scheduled:<slot>:<kind>", "signal:<signal key>" or "manual:<time>:<kind>". A repeat is skipped. */
  dedupeKey: string;
  kind: TweetKind;
  source: TweetSource;
  text: string;
  link: string;
  subjectKey: string;
  model: string | null;
  facts: string[];
}

/** Insert drafts; any whose dedupe key already exists is skipped. Returns the ones saved. */
export async function insertDrafts(drafts: NewDraft[]): Promise<TweetDraft[]> {
  if (drafts.length === 0) return [];
  const rows = await supabaseRest<Omit<DraftRow, "dedupe_key">[]>(`tweet_drafts?on_conflict=dedupe_key&select=${COLUMNS}`, {
    method: "POST",
    body: drafts.map((d) => ({
      dedupe_key: d.dedupeKey,
      kind: d.kind,
      source: d.source,
      text: d.text,
      link: d.link,
      subject_key: d.subjectKey,
      model: d.model,
      facts: d.facts,
    })),
    prefer: "resolution=ignore-duplicates,return=representation",
  });
  return rows.map(fromRow);
}

/** Drafts made since `since` (epoch ms), for cooldowns and kind rotation. Dismissed ones count too. */
export async function recentDrafts(since: number): Promise<RecentDraft[]> {
  const rows = await supabaseRest<{ kind: TweetKind; subject_key: string; created_at: string }[]>(
    `tweet_drafts?select=kind,subject_key,created_at&created_at=gte.${enc(new Date(since).toISOString())}&order=created_at.desc&limit=500`,
  );
  return rows.map((r) => ({ kind: r.kind, subjectKey: r.subject_key, createdAt: Date.parse(r.created_at) }));
}

/** Whether any draft exists with a dedupe key starting with `prefix`. */
export async function hasDraftWithPrefix(prefix: string): Promise<boolean> {
  const pattern = `${prefix.replace(/[*%_\\]/g, "")}*`;
  const rows = await supabaseRest<{ id: string }[]>(`tweet_drafts?select=id&dedupe_key=like.${enc(pattern)}&limit=1`);
  return rows.length > 0;
}

/** Which of these dedupe keys already have a draft. */
export async function existingKeys(keys: string[]): Promise<Set<string>> {
  if (keys.length === 0) return new Set();
  const list = keys.map((k) => `"${k.replace(/["\\]/g, "")}"`).join(",");
  const rows = await supabaseRest<{ dedupe_key: string }[]>(`tweet_drafts?select=dedupe_key&dedupe_key=in.(${enc(list)})`);
  return new Set(rows.map((r) => r.dedupe_key));
}

/** Newest first. `status` "all" lists every status. */
export async function listDrafts(status: TweetStatus | "all", limit = 50): Promise<TweetDraft[]> {
  const filter = status === "all" ? "" : `status=eq.${status}&`;
  const rows = await supabaseRest<Omit<DraftRow, "dedupe_key">[]>(
    `tweet_drafts?select=${COLUMNS}&${filter}order=created_at.desc&limit=${Math.min(Math.max(limit, 1), 200)}`,
    { timeoutMs: 6_000 },
  );
  return rows.map(fromRow);
}

/** Set a draft's status; null when there's no such draft. */
export async function setDraftStatus(id: string, status: TweetStatus): Promise<TweetDraft | null> {
  const rows = await supabaseRest<Omit<DraftRow, "dedupe_key">[]>(`tweet_drafts?id=eq.${enc(id)}&select=${COLUMNS}`, {
    method: "PATCH",
    body: { status, updated_at: new Date().toISOString() },
    prefer: "return=representation",
  });
  return rows[0] ? fromRow(rows[0]) : null;
}

/** Delete drafts older than `before` (epoch ms). */
export async function pruneDrafts(before: number): Promise<void> {
  await supabaseRest<null>(`tweet_drafts?created_at=lt.${enc(new Date(before).toISOString())}`, {
    method: "DELETE",
    prefer: "return=minimal",
  });
}
