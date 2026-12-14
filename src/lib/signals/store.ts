import "server-only";

import { supabaseRest } from "@/lib/supabase/server";
import type { RecentSignal } from "./dedupe";
import type { DetectorGroup } from "./schedule";
import type { RunInfo, SignalRuns } from "./stats";
import { CATEGORY_BY_TYPE, type Severity, type Signal, type SignalCategory, type SignalType } from "./types";

/**
 * Signal storage in Supabase (see supabase/migrations/*_signals.sql). All
 * reads are uncached: the feed should show a signal as soon as it's saved.
 */

const enc = encodeURIComponent;
const iso = (ms: number) => enc(new Date(ms).toISOString());

// ---------- signals ----------

export interface SignalRow {
  key: string;
  type: Signal["type"];
  category: SignalCategory;
  severity: Signal["severity"];
  direction: Signal["direction"];
  subject_kind: Signal["subject"]["kind"];
  subject_id: string;
  subject_label: string;
  token_address: string | null;
  image_url: string | null;
  text: string;
  detail: string;
  metric: Signal["metric"];
  link: string;
  detected_at: string;
}

export function toRow(s: Signal): SignalRow {
  return {
    key: s.key,
    type: s.type,
    category: s.category,
    severity: s.severity,
    direction: s.direction,
    subject_kind: s.subject.kind,
    subject_id: s.subject.id,
    subject_label: s.subject.label,
    token_address: s.subject.tokenAddress,
    image_url: s.subject.imageUrl,
    text: s.text,
    detail: s.detail,
    metric: s.metric,
    link: s.link,
    detected_at: s.detectedAt,
  };
}

export function fromRow(r: SignalRow): Signal {
  return {
    key: r.key,
    type: r.type,
    category: r.category ?? CATEGORY_BY_TYPE[r.type],
    severity: r.severity,
    direction: r.direction ?? null,
    subject: {
      kind: r.subject_kind,
      id: r.subject_id,
      label: r.subject_label,
      tokenAddress: r.token_address,
      imageUrl: r.image_url,
    },
    text: r.text,
    detail: r.detail,
    metric: r.metric,
    detectedAt: new Date(r.detected_at).toISOString(),
    link: r.link,
  };
}

const SIGNAL_COLUMNS =
  "key,type,category,severity,direction,subject_kind,subject_id,subject_label,token_address,image_url,text,detail,metric,link,detected_at";

/** Insert signals; any whose key already exists is skipped. */
export async function insertSignals(signals: Signal[]): Promise<void> {
  if (signals.length === 0) return;
  await supabaseRest<null>("signals?on_conflict=key", {
    method: "POST",
    body: signals.map(toRow),
    prefer: "resolution=ignore-duplicates,return=minimal",
  });
}

/** Signals since `since` (epoch ms), in the minimal shape de-duplication needs. */
export async function recentForDedupe(since: number): Promise<RecentSignal[]> {
  const rows = await supabaseRest<{ type: Signal["type"]; subject_id: string; severity: Signal["severity"]; detected_at: string }[]>(
    `signals?select=type,subject_id,severity,detected_at&detected_at=gte.${iso(since)}&limit=10000`,
  );
  return rows.map((r) => ({ type: r.type, subjectId: r.subject_id, severity: r.severity, detectedAt: Date.parse(r.detected_at) }));
}

export interface ListOptions {
  category?: SignalCategory;
  type?: SignalType;
  /** Only signals at or above this severity. */
  minSeverity?: Exclude<Severity, "low">;
  /** Only signals detected before this ISO time. */
  before?: string;
  /** Only signals after this one in feed order (see `cursorFor`). Takes precedence over `before`. */
  cursor?: string;
  limit?: number;
  /** Only signals about these token addresses (an empty list matches nothing). */
  tokens?: string[];
  timeoutMs?: number;
}

/** Timeout for reads that a page or the feed API waits on. */
export const READ_TIMEOUT_MS = 4_000;

/**
 * Page cursor: the last signal's time and key. Feed order is newest first,
 * then key, and one run writes many signals with the same time, so a time
 * alone would skip the rest of that run on the next page.
 */
export function cursorFor(s: Pick<Signal, "detectedAt" | "key">): string {
  return `${s.detectedAt}|${s.key}`;
}

/** Parses a cursor; null if it isn't one. */
export function parseCursor(cursor: string): { at: string; key: string } | null {
  const i = cursor.indexOf("|");
  if (i < 1) return null;
  const at = cursor.slice(0, i);
  const key = cursor.slice(i + 1);
  return Number.isFinite(Date.parse(at)) && key ? { at: new Date(at).toISOString(), key } : null;
}

/** A value inside a PostgREST or=(...) filter. */
const quoted = (v: string) => `"${v.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;

/** Newest first. */
export async function listSignals({ category, type, minSeverity, before, cursor, limit = 50, tokens, timeoutMs }: ListOptions = {}): Promise<Signal[]> {
  const after = cursor ? parseCursor(cursor) : null;
  if (cursor && !after) throw new Error("Invalid cursor");
  if (tokens && tokens.length === 0) return [];
  const filters = [
    tokens ? `token_address=in.(${tokens.map((t) => enc(t)).join(",")})` : null,
    category ? `category=eq.${category}` : null,
    type ? `type=eq.${type}` : null,
    minSeverity ? `severity=in.(${minSeverity === "high" ? "high" : "medium,high"})` : null,
    after
      ? `or=${enc(`(detected_at.lt.${quoted(after.at)},and(detected_at.eq.${quoted(after.at)},key.gt.${quoted(after.key)}))`)}`
      : before
        ? `detected_at=lt.${enc(before)}`
        : null,
  ].filter(Boolean);
  const rows = await supabaseRest<SignalRow[]>(
    `signals?select=${SIGNAL_COLUMNS}&${filters.map((f) => `${f}&`).join("")}order=detected_at.desc,key.asc&limit=${Math.min(Math.max(limit, 1), 200)}`,
    { timeoutMs },
  );
  return rows.map(fromRow);
}

export interface SignalCounts {
  total: number;
  high: number;
  medium: number;
  low: number;
  byType: Partial<Record<SignalType, number>>;
}

/** Signals detected since `since` (epoch ms), by severity and by type. */
export async function countSignalsSince(since: number, { timeoutMs }: { timeoutMs?: number } = {}): Promise<SignalCounts> {
  const rows = await supabaseRest<{ type: SignalType; severity: Severity }[]>(
    `signals?select=type,severity&detected_at=gte.${iso(since)}&limit=20000`,
    { timeoutMs },
  );
  const counts: SignalCounts = { total: rows.length, high: 0, medium: 0, low: 0, byType: {} };
  for (const r of rows) {
    counts[r.severity]++;
    counts.byType[r.type] = (counts.byType[r.type] ?? 0) + 1;
  }
  return counts;
}

// ---------- readings ----------

export type ReadingKind = "pool" | "holders";

export interface ReadingRow {
  subject: string;
  readAt: number;
  value: number;
  data: Record<string, number | null>;
}

export async function writeReadings(kind: ReadingKind, rows: ReadingRow[]): Promise<void> {
  if (rows.length === 0) return;
  await supabaseRest<null>("signal_readings?on_conflict=kind,subject,read_at", {
    method: "POST",
    body: rows.map((r) => ({ kind, subject: r.subject, read_at: new Date(r.readAt).toISOString(), value: r.value, data: r.data })),
    prefer: "resolution=merge-duplicates,return=minimal",
  });
}

/** Readings for `subjects` taken between `from` and `to` (epoch ms). */
export async function readReadings(kind: ReadingKind, subjects: string[], from: number, to: number): Promise<ReadingRow[]> {
  if (subjects.length === 0) return [];
  const list = subjects.map((s) => `"${s.replace(/"/g, "")}"`).join(",");
  const rows = await supabaseRest<{ subject: string; read_at: string; value: number | string; data: Record<string, number | null> }[]>(
    `signal_readings?select=subject,read_at,value,data&kind=eq.${kind}&subject=in.(${enc(list)})` +
      `&read_at=gte.${iso(from)}&read_at=lte.${iso(to)}&limit=20000`,
  );
  return rows.map((r) => ({ subject: r.subject, readAt: Date.parse(r.read_at), value: Number(r.value), data: r.data ?? {} }));
}

/** Delete signals and readings past their retention. */
export async function pruneStorage(signalsBefore: number, readingsBefore: number): Promise<void> {
  await Promise.all([
    supabaseRest<null>(`signals?detected_at=lt.${iso(signalsBefore)}`, { method: "DELETE", prefer: "return=minimal" }),
    supabaseRest<null>(`signal_readings?read_at=lt.${iso(readingsBefore)}`, { method: "DELETE", prefer: "return=minimal" }),
  ]);
}

// ---------- runs ----------

type RunGroup = DetectorGroup | "budget";

interface RunRow {
  group_name: RunGroup;
  started_at: string | null;
  finished_at: string | null;
  status: "ok" | "error" | null;
  stats: Record<string, unknown> | null;
}

const EMPTY_RUN: RunInfo<never> = { finishedAt: null, status: null, stats: null };

export async function readRuns({ timeoutMs }: { timeoutMs?: number } = {}): Promise<SignalRuns> {
  const rows = await supabaseRest<RunRow[]>("signal_runs?select=group_name,started_at,finished_at,status,stats", { timeoutMs });
  const runs = { fast: EMPTY_RUN, slow: EMPTY_RUN, sectors: EMPTY_RUN, budget: EMPTY_RUN } as SignalRuns;
  for (const r of rows) {
    const stats = r.stats && Object.keys(r.stats).length > 0 ? r.stats : null;
    (runs as unknown as Record<RunGroup, RunInfo<unknown>>)[r.group_name] = { finishedAt: r.finished_at, status: r.status, stats };
  }
  return runs;
}

/**
 * Take a group's run lock, atomically: succeeds only if no run holds it (or
 * the holder's lease expired) and the last run finished before `dueBefore`.
 * Two triggers racing for the same group: exactly one wins.
 */
export async function claimRun(group: DetectorGroup, now: number, dueBefore: number, leaseMs: number): Promise<boolean> {
  const cond =
    `and=(or(started_at.is.null,started_at.lt.${new Date(now - leaseMs).toISOString()}),` +
    `or(finished_at.is.null,finished_at.lt.${new Date(dueBefore).toISOString()}))`;
  const rows = await supabaseRest<RunRow[]>(`signal_runs?group_name=eq.${group}&${cond}`, {
    method: "PATCH",
    body: { started_at: new Date(now).toISOString() },
    prefer: "return=representation",
  });
  return rows.length === 1;
}

/** Release the lock and record the outcome. A failed run keeps the previous stats and finish time, so it's retried. */
export async function finishRun(
  group: RunGroup,
  result: { ok: true; stats: object; at: number } | { ok: false; error: string },
): Promise<void> {
  const body = result.ok
    ? { started_at: null, finished_at: new Date(result.at).toISOString(), status: "ok", error: null, stats: result.stats }
    : { started_at: null, status: "error", error: result.error.slice(0, 500) };
  await supabaseRest<null>(`signal_runs?group_name=eq.${group}`, { method: "PATCH", body, prefer: "return=minimal" });
}
