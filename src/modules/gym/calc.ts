// The rules of the challenge as plain functions, shared by the views and the
// reminder route. Days are "YYYY-MM-DD" in German time; weeks run Monday to
// Sunday; weekday 0 = Monday.

import type { Checkin, Member, PlanWeek, Prefs, Settings } from "./data";

export const WEEKDAYS = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"] as const;
export const WEEKDAY_NAMES = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"] as const;

const toUtc = (day: string) => new Date(`${day}T00:00:00Z`);
const fromUtc = (date: Date) => date.toISOString().slice(0, 10);

export function addDays(day: string, days: number) {
  const date = toUtc(day);
  date.setUTCDate(date.getUTCDate() + days);
  return fromUtc(date);
}

export const daysBetween = (from: string, to: string) => Math.round((toUtc(to).getTime() - toUtc(from).getTime()) / 86_400_000);
export const weekday = (day: string) => (toUtc(day).getUTCDay() + 6) % 7;
export const mondayOf = (day: string) => addDays(day, -weekday(day));

export function berlinParts(now = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Berlin",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(now)
      .map((part) => [part.type, part.value]),
  );
  return { day: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) };
}

export const todayInGermany = () => berlinParts().day;
export const dayOfTimestamp = (timestamp: string) => berlinParts(new Date(timestamp)).day;

const dateFormat = new Intl.DateTimeFormat("de-DE", { day: "numeric", month: "short", timeZone: "UTC" });
const shortFormat = new Intl.DateTimeFormat("de-DE", { day: "numeric", month: "numeric", timeZone: "UTC" });
const timeFormat = new Intl.DateTimeFormat("de-DE", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin" });
export const formatDay = (day: string) => dateFormat.format(toUtc(day));
export const formatShort = (day: string) => shortFormat.format(toUtc(day));
export const formatTime = (timestamp: string) => timeFormat.format(new Date(timestamp));
export const formatEuro = (value: number) =>
  value.toLocaleString("de-DE", { style: "currency", currency: "EUR", maximumFractionDigits: value % 1 === 0 ? 0 : 2 });

export function relativeDayLabel(day: string, today: string) {
  const diff = daysBetween(day, today);
  if (diff === 0) return "Heute";
  if (diff === 1) return "Gestern";
  if (diff > 1 && diff < 7) return WEEKDAY_NAMES[weekday(day)];
  return `${WEEKDAY_NAMES[weekday(day)]}, ${formatDay(day)}`;
}

// --- Weeks ------------------------------------------------------------------

export type Week = { index: number; number: number; start: string; end: string };

export function challengeWeeks(settings: Settings): Week[] {
  const weeks: Week[] = [];
  for (let start = settings.startDate, index = 0; start <= settings.endDate; start = addDays(start, 7), index++) {
    weeks.push({ index, number: index + 1, start, end: addDays(start, 6) });
  }
  return weeks;
}

export function weekOf(weeks: Week[], day: string) {
  return weeks.find((week) => day >= week.start && day <= week.end) ?? null;
}

export type WeekStatus = "before" | "done" | "sick" | "open" | "missed" | "future" | "left";

export type MemberWeek = {
  week: Week;
  status: WeekStatus;
  gym: number;
  jokers: number;
  sick: boolean;
  // Trainings and jokers together, what the week needs.
  count: number;
  // Per weekday what was entered.
  days: (Checkin | null)[];
};

export function checkinsByMember(checkins: Checkin[]) {
  const map = new Map<string, Map<string, Checkin>>();
  for (const checkin of checkins) {
    if (!map.has(checkin.memberId)) map.set(checkin.memberId, new Map());
    map.get(checkin.memberId)!.set(checkin.day, checkin);
  }
  return map;
}

export function memberWeek(
  member: Member,
  week: Week,
  byDay: Map<string, Checkin> | undefined,
  settings: Settings,
  today: string,
): MemberWeek {
  const days = WEEKDAYS.map((_, index) => byDay?.get(addDays(week.start, index)) ?? null);
  const gym = days.filter((checkin) => checkin?.kind === "gym").length;
  const jokers = days.filter((checkin) => checkin?.kind === "joker").length;
  const sick = days.some((checkin) => checkin?.kind === "sick");
  const count = gym + jokers;
  const current = mondayOf(today);
  let status: WeekStatus;
  if (member.leftOn && week.start > member.leftOn) status = "left";
  else if (week.start < settings.trackedFrom) status = "before";
  else if (week.start > current) status = "future";
  else if (count >= settings.perWeek) status = "done";
  else if (sick) status = "sick";
  else if (week.start === current) status = "open";
  else status = "missed";
  return { week, status, gym, jokers, sick, count, days };
}

export const isActive = (member: Member, today: string) => !member.leftOn || member.leftOn >= today;

export function planFor(memberId: string, weekStart: string, prefs: Record<string, Prefs>, planWeeks: PlanWeek[]) {
  const override = planWeeks.find((plan) => plan.memberId === memberId && plan.weekStart === weekStart);
  return { days: override ? override.days : (prefs[memberId]?.planDays ?? []), override: Boolean(override) };
}

// --- Summary per member -----------------------------------------------------

export type MemberSummary = {
  member: Member;
  weeks: MemberWeek[];
  missed: number;
  done: number;
  jokersUsed: number;
  jokersLeft: number;
  penalty: number;
  // Weeks in a row that were not missed, up to the last finished week.
  streak: number;
};

export function summarize(members: Member[], checkins: Checkin[], settings: Settings, today: string): MemberSummary[] {
  const weeks = challengeWeeks(settings);
  const byMember = checkinsByMember(checkins);
  return members.map((member) => {
    const memberWeeks = weeks.map((week) => memberWeek(member, week, byMember.get(member.id), settings, today));
    const missed = memberWeeks.filter((week) => week.status === "missed").length;
    const done = memberWeeks.filter((week) => week.status === "done" || week.status === "before").length;
    const jokersUsed = member.jokersBefore + memberWeeks.reduce((sum, week) => sum + week.jokers, 0);
    let streak = 0;
    for (const week of [...memberWeeks].reverse()) {
      if (week.status === "future" || week.status === "open" || week.status === "left") continue;
      if (week.status === "missed") break;
      streak += 1;
    }
    return {
      member,
      weeks: memberWeeks,
      missed,
      done,
      jokersUsed,
      jokersLeft: Math.max(0, settings.jokers - jokersUsed),
      penalty: missed * settings.penaltyEur,
      streak,
    };
  });
}

// --- Year ranking -----------------------------------------------------------

export type Standing = { member: Member; place: number; tiedWith: number; pays: number; missed: number; left: boolean };

// Fewer missed weeks is better; whoever dropped out is behind everyone still
// in. Places 2 and 3 pay for the experience; a tie shares the amounts of the
// places it covers (1 & 2: half of place 2 each, 2 & 3: half of both, …).
export function standings(summaries: MemberSummary[], settings: Settings, today: string): Standing[] {
  const prizes = [0, settings.prizeSecond, settings.prizeThird];
  const rows = summaries
    .map((summary) => ({ summary, left: !isActive(summary.member, today) }))
    .sort((a, b) => Number(a.left) - Number(b.left) || a.summary.missed - b.summary.missed);
  const result: Standing[] = [];
  let index = 0;
  while (index < rows.length) {
    const first = rows[index];
    let end = index + 1;
    while (
      end < rows.length &&
      !first.left &&
      !rows[end].left &&
      rows[end].summary.missed === first.summary.missed
    ) end += 1;
    const group = rows.slice(index, end);
    const total = group.reduce((sum, _, offset) => sum + (prizes[index + offset] ?? 0), 0);
    for (const row of group) {
      result.push({
        member: row.summary.member,
        place: index + 1,
        tiedWith: group.length - 1,
        pays: total / group.length,
        missed: row.summary.missed,
        left: row.left,
      });
    }
    index = end;
  }
  return result;
}

// --- Statistics (only what was entered in the app) --------------------------

export type MemberStats = {
  member: Member;
  trainings: number;
  overWeeks: number;
  sickDays: number;
  late: number;
  perWeekday: number[];
  // Weeks done where everything came Friday to Sunday.
  weekendOnly: number;
  // Weeks done where at least two of them had to come Friday to Sunday.
  lateStart: number;
};

export function memberStats(summary: MemberSummary, checkins: Checkin[], settings: Settings): MemberStats {
  const own = checkins.filter((checkin) => checkin.memberId === summary.member.id && checkin.day >= settings.trackedFrom);
  const perWeekday = [0, 0, 0, 0, 0, 0, 0];
  for (const checkin of own) if (checkin.kind === "gym") perWeekday[weekday(checkin.day)] += 1;
  let weekendOnly = 0;
  let lateStart = 0;
  let overWeeks = 0;
  for (const week of summary.weeks) {
    if (week.status !== "done") continue;
    if (week.gym > settings.perWeek) overWeeks += 1;
    const early = week.days.slice(0, 4).filter((checkin) => checkin && checkin.kind !== "sick").length;
    if (early === 0) weekendOnly += 1;
    if (early <= Math.max(0, settings.perWeek - 2)) lateStart += 1;
  }
  return {
    member: summary.member,
    trainings: own.filter((checkin) => checkin.kind === "gym").length,
    overWeeks,
    sickDays: own.filter((checkin) => checkin.kind === "sick").length,
    late: own.filter((checkin) => dayOfTimestamp(checkin.createdAt) > checkin.day).length,
    perWeekday,
    weekendOnly,
    lateStart,
  };
}
