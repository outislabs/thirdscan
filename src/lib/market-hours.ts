/**
 * US stock market (NYSE/Nasdaq) regular session hours. Pure and client-safe.
 *
 * Regular session: 9:30-16:00 America/New_York, Monday to Friday, minus
 * exchange holidays; some days close early at 13:00. The holiday list matches
 * the NYSE calendar (cross-checked against the schedule Pyth publishes for its
 * US equity feeds). Years not listed fall back to weekends only, so extend
 * HOLIDAYS before the end of the last listed year.
 */

const TZ = "America/New_York";
const OPEN_MIN = 9 * 60 + 30;
const CLOSE_MIN = 16 * 60;
const EARLY_CLOSE_MIN = 13 * 60;

/** Full-day closures, "YYYY-MM-DD" (ET) -> name. */
export const HOLIDAYS: Record<string, string> = {
  "2026-01-01": "New Year's Day",
  "2026-01-19": "Martin Luther King Jr. Day",
  "2026-02-16": "Washington's Birthday",
  "2026-04-03": "Good Friday",
  "2026-05-25": "Memorial Day",
  "2026-06-19": "Juneteenth",
  "2026-07-03": "Independence Day (observed)",
  "2026-09-07": "Labor Day",
  "2026-11-26": "Thanksgiving Day",
  "2026-12-25": "Christmas Day",
  "2027-01-01": "New Year's Day",
  "2027-01-18": "Martin Luther King Jr. Day",
  "2027-02-15": "Washington's Birthday",
  "2027-03-26": "Good Friday",
  "2027-05-31": "Memorial Day",
  "2027-06-18": "Juneteenth (observed)",
  "2027-07-05": "Independence Day (observed)",
  "2027-09-06": "Labor Day",
  "2027-11-25": "Thanksgiving Day",
  "2027-12-24": "Christmas Day (observed)",
};

/** Days the market closes at 13:00 ET. */
export const EARLY_CLOSES = new Set(["2026-11-27", "2026-12-24", "2027-11-26"]);

export type MarketClosedReason = "weekend" | "holiday" | "before_open" | "after_close";

export interface MarketStatus {
  isOpen: boolean;
  /** Why the market is closed; null while open. */
  closedReason: MarketClosedReason | null;
  /** Holiday name when closedReason is "holiday". */
  holiday: string | null;
  /** True when today's session (open or upcoming) closes at 13:00 ET. */
  earlyClose: boolean;
  /** Epoch ms of the next session open (after now). */
  nextOpen: number;
  /** Epoch ms of the current session's close while open, else null. */
  closesAt: number | null;
  /** Epoch ms of the most recent session close before now. */
  lastClose: number;
}

interface EtDate {
  y: number;
  m: number;
  d: number;
}

const pad = (n: number) => String(n).padStart(2, "0");
const key = ({ y, m, d }: EtDate) => `${y}-${pad(m)}-${pad(d)}`;

const partsFmt = new Intl.DateTimeFormat("en-US", {
  timeZone: TZ,
  hourCycle: "h23",
  year: "numeric",
  month: "numeric",
  day: "numeric",
  hour: "numeric",
  minute: "numeric",
  weekday: "short",
});

function etParts(ms: number) {
  const p: Record<string, string> = {};
  for (const { type, value } of partsFmt.formatToParts(ms)) p[type] = value;
  return {
    date: { y: Number(p.year), m: Number(p.month), d: Number(p.day) },
    minutes: Number(p.hour) * 60 + Number(p.minute),
  };
}

/** Epoch ms for a wall-clock time in New York on a given date. */
function etToUtc(date: EtDate, minutes: number): number {
  const wall = Date.UTC(date.y, date.m - 1, date.d, 0, minutes);
  // ET is UTC-5 or UTC-4: try both offsets and keep the one that round-trips.
  for (const offsetH of [5, 4]) {
    const guess = wall + offsetH * 3_600_000;
    const back = etParts(guess);
    if (key(back.date) === key(date) && back.minutes === minutes) return guess;
  }
  return wall + 5 * 3_600_000;
}

function addDays(date: EtDate, n: number): EtDate {
  const t = new Date(Date.UTC(date.y, date.m - 1, date.d + n));
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
}

const weekday = (date: EtDate) => new Date(Date.UTC(date.y, date.m - 1, date.d)).getUTCDay();

/** The regular session on an ET date, or null when the market is shut all day. */
export function sessionOn(date: EtDate): { open: number; close: number; early: boolean } | null {
  const wd = weekday(date);
  if (wd === 0 || wd === 6 || HOLIDAYS[key(date)]) return null;
  const early = EARLY_CLOSES.has(key(date));
  return {
    open: etToUtc(date, OPEN_MIN),
    close: etToUtc(date, early ? EARLY_CLOSE_MIN : CLOSE_MIN),
    early,
  };
}

export function usMarketStatus(now: number): MarketStatus {
  const { date: today } = etParts(now);
  const todays = sessionOn(today);

  let nextOpen = 0;
  for (let i = 0; i <= 14 && !nextOpen; i++) {
    const s = sessionOn(addDays(today, i));
    if (s && s.open > now) nextOpen = s.open;
  }

  let lastClose = 0;
  for (let i = 0; i <= 14 && !lastClose; i++) {
    const s = sessionOn(addDays(today, -i));
    if (s && s.close <= now) lastClose = s.close;
  }

  const isOpen = !!todays && now >= todays.open && now < todays.close;
  let closedReason: MarketClosedReason | null = null;
  if (!isOpen) {
    const wd = weekday(today);
    if (wd === 0 || wd === 6) closedReason = "weekend";
    else if (HOLIDAYS[key(today)]) closedReason = "holiday";
    else if (todays && now < todays.open) closedReason = "before_open";
    else closedReason = "after_close";
  }

  return {
    isOpen,
    closedReason,
    holiday: closedReason === "holiday" ? HOLIDAYS[key(today)] : null,
    earlyClose: !!todays?.early && (isOpen || closedReason === "before_open"),
    nextOpen,
    closesAt: isOpen && todays ? todays.close : null,
    lastClose,
  };
}

const etFmt = new Intl.DateTimeFormat("en-US", {
  timeZone: TZ,
  weekday: "short",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

/** "Wed, Dec 2, 4:00 PM ET" */
export function formatEt(ms: number): string {
  return `${etFmt.format(ms)} ET`;
}

const etDayFmt = new Intl.DateTimeFormat("en-US", {
  timeZone: TZ,
  weekday: "short",
  month: "short",
  day: "numeric",
});

/** "Wed, Dec 2" */
export function formatEtDay(ms: number): string {
  return etDayFmt.format(ms);
}
