// The Pro rules and what follows from them, the same in the browser and on
// the server. Times of day are in the browser's local time.

export type LockMode = "off" | "pin" | "delay";

export type Rules = {
  lockMode: LockMode;
  // Minutes a day over all sessions; null: no limit.
  dailyLimitMin: number | null;
  // Allowed weekdays, bit 0 = Monday … bit 6 = Sunday.
  days: number;
  // Allowed time of day in minutes after midnight; null: all day.
  from: number | null;
  to: number | null;
  // Pause after a session, in minutes.
  cooldownMin: number;
};

export const DEFAULT_RULES: Rules = { lockMode: "off", dailyLimitMin: null, days: 127, from: null, to: null, cooldownMin: 0 };
export const ALL_DAYS = 127;
export const DELAY_H = 24;
export const DAY_NAMES = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];

const int = (value: unknown, min: number, max: number) =>
  typeof value === "number" && Number.isInteger(value) && value >= min && value <= max ? value : null;

// Rules from stored JSON (or anything else): unknown parts get the defaults.
export function parseRules(value: unknown): Rules {
  const v = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const from = int(v.from, 0, 1439);
  const to = int(v.to, 1, 1440);
  const window = from !== null && to !== null && from < to;
  return {
    lockMode: v.lockMode === "pin" || v.lockMode === "delay" ? v.lockMode : "off",
    dailyLimitMin: int(v.dailyLimitMin, 5, 600),
    days: int(v.days, 0, ALL_DAYS) ?? ALL_DAYS,
    from: window ? from : null,
    to: window ? to : null,
    cooldownMin: int(v.cooldownMin, 0, 24 * 60) ?? 0,
  };
}

const LOCK_RANK: Record<LockMode, number> = { off: 0, pin: 1, delay: 2 };

// Whether next is at least as strict as current in every way: such a change
// applies at once even when changes are delayed.
export function isStricter(current: Rules, next: Rules) {
  const limit = next.dailyLimitMin !== null && (current.dailyLimitMin === null || next.dailyLimitMin <= current.dailyLimitMin);
  const sameLimit = next.dailyLimitMin === current.dailyLimitMin;
  const days = (next.days & ~current.days) === 0;
  const window =
    current.from === null
      ? true
      : next.from !== null && next.to !== null && current.to !== null && next.from >= current.from && next.to <= current.to;
  return (
    (sameLimit || limit) &&
    days &&
    window &&
    next.cooldownMin >= current.cooldownMin &&
    LOCK_RANK[next.lockMode] >= LOCK_RANK[current.lockMode]
  );
}

export type SessionRow = {
  id: string;
  startedAt: string;
  totalS: number;
  endedAt: string | null;
  groupIds: string[] | null;
  device: string;
};

// When a session stopped (or will stop), in ms.
export const sessionEnd = (s: SessionRow) =>
  Math.min(s.endedAt ? Date.parse(s.endedAt) : Infinity, Date.parse(s.startedAt) + s.totalS * 1000);

export const startOfDay = (ms: number) => {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

// Seconds of sessions on the day of `day` (local), up to now.
export function usedOn(sessions: SessionRow[], day: number, now: number) {
  const from = startOfDay(day);
  const to = from + 24 * 3600 * 1000;
  let total = 0;
  for (const s of sessions) {
    const start = Math.max(Date.parse(s.startedAt), from);
    const end = Math.min(sessionEnd(s), to, now);
    if (end > start) total += end - start;
  }
  return Math.round(total / 1000);
}

// Monday = 0 … Sunday = 6.
export const weekday = (ms: number) => (new Date(ms).getDay() + 6) % 7;
const atMinute = (day: number, minute: number) => startOfDay(day) + minute * 60 * 1000;

export type Block = { reason: "cooldown" | "window" | "limit" | "days"; until: number | null };
export type Availability = { ok: true; maxS: number; usedS: number } | { ok: false; block: Block; usedS: number };

// The next moment a session may start by days and time of day.
function nextAllowed(rules: Rules, now: number): number | null {
  for (let i = 0; i < 8; i++) {
    const day = startOfDay(now) + i * 24 * 3600 * 1000;
    if (!(rules.days & (1 << weekday(day)))) continue;
    const from = atMinute(day, rules.from ?? 0);
    const to = atMinute(day, rules.to ?? 1440);
    if (now < to) return Math.max(from, now);
  }
  return null;
}

// Whether a session can start now, and for how long at most.
export function availability(rules: Rules, sessions: SessionRow[], now: number): Availability {
  const usedS = usedOn(sessions, now, now);
  if (rules.dailyLimitMin !== null && usedS >= rules.dailyLimitMin * 60) {
    return { ok: false, usedS, block: { reason: "limit", until: startOfDay(now) + 24 * 3600 * 1000 } };
  }
  const allowedAt = nextAllowed(rules, now);
  if (allowedAt === null) return { ok: false, usedS, block: { reason: "days", until: null } };
  if (allowedAt > now) {
    const reason = rules.days & (1 << weekday(now)) ? "window" : "days";
    return { ok: false, usedS, block: { reason, until: allowedAt } };
  }
  if (rules.cooldownMin > 0) {
    const last = sessions.reduce((max, s) => Math.max(max, Math.min(sessionEnd(s), now)), 0);
    const free = last + rules.cooldownMin * 60 * 1000;
    if (last > 0 && free > now) return { ok: false, usedS, block: { reason: "cooldown", until: free } };
  }
  const limitS = rules.dailyLimitMin === null ? 3600 : rules.dailyLimitMin * 60 - usedS;
  const windowS = rules.to === null ? 3600 : Math.floor((atMinute(now, rules.to) - now) / 1000);
  const maxS = Math.min(3600, limitS, windowS);
  // Less than a minute left is no session.
  if (maxS < 60) {
    if (limitS <= windowS) return { ok: false, usedS, block: { reason: "limit", until: startOfDay(now) + 24 * 3600 * 1000 } };
    return { ok: false, usedS, block: { reason: "window", until: nextAllowed(rules, atMinute(now, rules.to ?? 1440)) } };
  }
  return { ok: true, maxS, usedS };
}

export const clockTime = (ms: number) => new Date(ms).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
export const minuteLabel = (minute: number) =>
  `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;

export const daysLabel = (days: number) => {
  if (days === ALL_DAYS) return "jeden Tag";
  if (days === 0) return "nie";
  return DAY_NAMES.filter((_, i) => days & (1 << i)).join(", ");
};

// "1 Std 24 Min", "45 Min".
export function spanLabel(seconds: number) {
  const m = Math.max(0, Math.round(seconds / 60));
  if (m < 60) return `${m} Min`;
  return m % 60 ? `${Math.floor(m / 60)} Std ${m % 60} Min` : `${Math.floor(m / 60)} Std`;
}

// A short label of the browser for the device list.
export function deviceLabel(userAgent: string) {
  const os = /Android/.test(userAgent)
    ? "Android"
    : /iPhone/.test(userAgent)
      ? "iPhone"
      : /iPad/.test(userAgent)
        ? "iPad"
        : /Mac OS X/.test(userAgent)
          ? "Mac"
          : /Windows/.test(userAgent)
            ? "Windows"
            : /Linux/.test(userAgent)
              ? "Linux"
              : "Gerät";
  const browser = /Edg\//.test(userAgent)
    ? "Edge"
    : /Firefox\//.test(userAgent)
      ? "Firefox"
      : /Chrome\//.test(userAgent)
        ? "Chrome"
        : /Safari\//.test(userAgent)
          ? "Safari"
          : "Browser";
  return `${os} · ${browser}`;
}
