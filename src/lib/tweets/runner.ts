import "server-only";

import { countSignalsSince, listSignals, readRuns } from "@/lib/signals/store";
import { isMissingTable } from "@/lib/supabase/server";
import { siteLink, withLink } from "./compose";
import { TWEETS_CONFIG as C } from "./config";
import { buildStories, instantSignals, pickStories, signalStory, type StorySource } from "./stories";
import { existingKeys, hasDraftWithPrefix, insertDrafts, pruneDrafts, recentDrafts, type NewDraft } from "./store";
import type { TweetDraft, TweetSource, TweetStory } from "./types";
import { writeBodies } from "./write";

/**
 * Makes tweet drafts from stored data. Called by the signals cron right after
 * detection (every 10 minutes): a scheduled batch once per slot, plus a draft
 * for each new high-priority signal. Nothing is posted anywhere.
 */

const HOUR = 3_600_000;

export interface TweetRunReport {
  scheduled: "made" | "not_due" | "nothing_new" | "error";
  instant: number;
  drafts: { kind: string; source: TweetSource; text: string; model: string | null }[];
  error?: string;
}

export const slotOf = (now: number) => Math.floor(now / (C.scheduledEveryMinutes * 60_000));

function siteUrl(): string {
  return process.env.TWEET_SITE_URL?.trim() || C.defaultSiteUrl;
}

async function loadSource(now: number): Promise<StorySource> {
  const timeoutMs = 12_000;
  const [runs, counts24h, signals] = await Promise.all([
    readRuns({ timeoutMs }),
    countSignalsSince(now - 24 * HOUR, { timeoutMs }),
    listSignals({ minSeverity: "medium", limit: 100, timeoutMs }),
  ]);
  return { runs, counts24h, signals, now };
}

/** Bodies for the stories, as drafts ready to save (stories whose body couldn't be written are dropped). */
async function compose(
  stories: TweetStory[],
  key: (s: TweetStory) => string,
  source: TweetSource,
  useAi: boolean,
): Promise<NewDraft[]> {
  const bodies = await writeBodies(stories, { useAi });
  const base = siteUrl();
  return stories.flatMap((s, i) => {
    const b = bodies[i];
    if (!b) return [];
    const link = siteLink(s.path, base);
    return [{ dedupeKey: key(s), kind: s.kind, source, text: withLink(b.body, link), link, subjectKey: s.subjectKey, model: b.model, facts: s.facts }];
  });
}

const summary = (d: Pick<TweetDraft, "kind" | "source" | "text" | "model">) => ({ kind: d.kind, source: d.source, text: d.text, model: d.model });

export interface RunOptions {
  /** Make a batch now even if this slot already has one (manual runs). */
  force?: boolean;
  /** Build the drafts but save nothing (for previewing from the cron route). */
  dryRun?: boolean;
  /** False to skip Claude and use the templates. */
  useAi?: boolean;
  now?: number;
}

export async function runDueTweets({ force = false, dryRun = false, useAi = true, now = Date.now() }: RunOptions = {}): Promise<TweetRunReport> {
  const report: TweetRunReport = { scheduled: "not_due", instant: 0, drafts: [] };
  const src = await loadSource(now);
  // A dry run works before the migration is applied: it just has no history.
  const recent = await recentDrafts(now - C.historyHours * HOUR).catch((err) => {
    if (dryRun && isMissingTable(err)) return [];
    throw err;
  });
  const slot = slotOf(now);
  const toSave: NewDraft[] = [];

  // Instant: one draft per new high-priority signal, newest first.
  if (C.instant.enabled) {
    const candidates = instantSignals(src.signals, now)
      .map((s) => signalStory(s))
      .filter((s): s is TweetStory => s !== null);
    const done = dryRun ? new Set<string>() : await existingKeys(candidates.map((s) => `signal:${s.signalKey}`));
    const fresh = pickStories(
      candidates.filter((s) => !done.has(`signal:${s.signalKey}`)),
      recent,
      now,
      C.instant.maxPerRun,
    );
    toSave.push(...(await compose(fresh, (s) => `signal:${s.signalKey}`, "instant", useAi)));
  }

  // Scheduled: one batch per slot, rotating kinds and skipping subjects just covered
  // (including any instant draft above).
  try {
    const due = force || dryRun || !(await hasDraftWithPrefix(`scheduled:${slot}:`));
    if (due) {
      const justMade = toSave.map((d) => ({ kind: d.kind, subjectKey: d.subjectKey, createdAt: now }));
      const picked = pickStories(buildStories(src), [...recent, ...justMade], now);
      const source: TweetSource = force ? "manual" : "scheduled";
      const key = (s: TweetStory) => (force ? `manual:${now}:${s.kind}` : `scheduled:${slot}:${s.kind}`);
      const drafts = await compose(picked, key, source, useAi);
      toSave.push(...drafts);
      report.scheduled = drafts.length ? "made" : "nothing_new";
    }
  } catch (err) {
    report.scheduled = "error";
    report.error = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
  }

  if (dryRun) {
    report.instant = toSave.filter((d) => d.source === "instant").length;
    report.drafts = toSave.map(summary);
    return report;
  }

  const saved = await insertDrafts(toSave);
  await pruneDrafts(now - C.retentionDays * 24 * HOUR);
  report.instant = saved.filter((d) => d.source === "instant").length;
  report.drafts = saved.map(summary);
  return report;
}
