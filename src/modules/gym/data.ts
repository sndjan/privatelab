// Types, rows and input checks of the Gym Challenge, shared by the server
// (loaders, actions, the reminder route) and the browser.

export const EMOJIS = ["💪", "🔥", "👏", "😂", "😳", "👀"] as const;
export type Emoji = (typeof EMOJIS)[number];

export const CHECKIN_KINDS = ["gym", "sick", "joker"] as const;
export type CheckinKind = (typeof CHECKIN_KINDS)[number];

export const PHOTO_BUCKET = "gym-photos";

// Each colour: the strong one (cells, own bubbles), a soft one (joker and
// sick cells) and the text on the strong one. Light enough apart to tell two
// people apart without the hue.
export const colors = [
  { id: "green", label: "Grün", hex: "#1e6a4e", soft: "#cfe5d9", on: "#ffffff" },
  { id: "orange", label: "Orange", hex: "#c2571d", soft: "#f6d9c6", on: "#ffffff" },
  { id: "blue", label: "Blau", hex: "#2f5fb3", soft: "#d3def3", on: "#ffffff" },
  { id: "violet", label: "Lila", hex: "#6c45b0", soft: "#e0d6f2", on: "#ffffff" },
  { id: "pink", label: "Pink", hex: "#b23a74", soft: "#f2d3e2", on: "#ffffff" },
  { id: "teal", label: "Türkis", hex: "#147a80", soft: "#cbe7e8", on: "#ffffff" },
  { id: "yellow", label: "Gelb", hex: "#e0b000", soft: "#f6ebbf", on: "#1d1a0b" },
  { id: "gray", label: "Grau", hex: "#5b6660", soft: "#dde1dc", on: "#ffffff" },
] as const;

export type ColorId = (typeof colors)[number]["id"];
export const colorOf = (id: string) => colors.find((color) => color.id === id) ?? colors[0];

export type Settings = {
  title: string;
  startDate: string;
  endDate: string;
  perWeek: number;
  jokers: number;
  penaltyEur: number;
  prizeSecond: number;
  prizeThird: number;
  trackedFrom: string;
};

export type Member = {
  id: string;
  name: string;
  color: ColorId;
  userId: string | null;
  leftOn: string | null;
  jokersBefore: number;
  position: number;
};

export type Prefs = {
  planDays: number[];
  notifyCheckin: boolean;
  notifyChat: boolean;
  notifyRemind: boolean;
  remindHour: number;
};

export const defaultPrefs: Prefs = { planDays: [], notifyCheckin: true, notifyChat: true, notifyRemind: true, remindHour: 22 };

export type PlanWeek = { memberId: string; weekStart: string; days: number[] };

export type Checkin = {
  id: string;
  memberId: string;
  day: string;
  kind: CheckinKind;
  photoPath: string | null;
  photoUrl: string | null;
  note: string | null;
  createdAt: string;
};

export type Message = { id: string; memberId: string; body: string; createdAt: string };

export type Reaction = { id: string; memberId: string; checkinId: string | null; messageId: string | null; emoji: Emoji };

// --- Rows -------------------------------------------------------------------

export const settingsColumns = "title, start_date, end_date, per_week, jokers, penalty_eur, prize_second, prize_third, tracked_from";
export const memberColumns = "id, name, color, user_id, left_on, jokers_before, position";
export const prefsColumns = "member_id, plan_days, notify_checkin, notify_chat, notify_remind, remind_hour";
export const checkinColumns = "id, member_id, day, kind, photo_path, note, created_at";
export const messageColumns = "id, member_id, body, created_at";
export const reactionColumns = "id, member_id, checkin_id, message_id, emoji";

export type SettingsRow = {
  title: string;
  start_date: string;
  end_date: string;
  per_week: number;
  jokers: number;
  penalty_eur: number | string;
  prize_second: number | string;
  prize_third: number | string;
  tracked_from: string;
};
export type MemberRow = {
  id: string;
  name: string;
  color: string;
  user_id: string | null;
  left_on: string | null;
  jokers_before: number;
  position: number;
};
export type PrefsRow = {
  member_id: string;
  plan_days: number[];
  notify_checkin: boolean;
  notify_chat: boolean;
  notify_remind: boolean;
  remind_hour: number;
};
export type CheckinRow = {
  id: string;
  member_id: string;
  day: string;
  kind: CheckinKind;
  photo_path: string | null;
  note: string | null;
  created_at: string;
};
export type MessageRow = { id: string; member_id: string; body: string; created_at: string };
export type ReactionRow = { id: string; member_id: string; checkin_id: string | null; message_id: string | null; emoji: Emoji };

export const settingsFromRow = (row: SettingsRow): Settings => ({
  title: row.title,
  startDate: row.start_date,
  endDate: row.end_date,
  perWeek: row.per_week,
  jokers: row.jokers,
  penaltyEur: Number(row.penalty_eur),
  prizeSecond: Number(row.prize_second),
  prizeThird: Number(row.prize_third),
  trackedFrom: row.tracked_from,
});

export const memberFromRow = (row: MemberRow): Member => ({
  id: row.id,
  name: row.name,
  color: colorOf(row.color).id,
  userId: row.user_id,
  leftOn: row.left_on,
  jokersBefore: row.jokers_before,
  position: row.position,
});

export const prefsFromRow = (row: PrefsRow): Prefs => ({
  planDays: [...(row.plan_days ?? [])].sort(),
  notifyCheckin: row.notify_checkin,
  notifyChat: row.notify_chat,
  notifyRemind: row.notify_remind,
  remindHour: row.remind_hour,
});

export const checkinFromRow = (row: CheckinRow, photoUrl: string | null): Checkin => ({
  id: row.id,
  memberId: row.member_id,
  day: row.day,
  kind: row.kind,
  photoPath: row.photo_path,
  photoUrl,
  note: row.note,
  createdAt: row.created_at,
});

export const messageFromRow = (row: MessageRow): Message => ({
  id: row.id,
  memberId: row.member_id,
  body: row.body,
  createdAt: row.created_at,
});

export const reactionFromRow = (row: ReactionRow): Reaction => ({
  id: row.id,
  memberId: row.member_id,
  checkinId: row.checkin_id,
  messageId: row.message_id,
  emoji: row.emoji,
});

// --- Input checks -----------------------------------------------------------

export const isDate = (value: unknown): value is string =>
  typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));

export const isUuid = (value: unknown): value is string =>
  typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value);

export const isMonday = (value: string) => new Date(`${value}T00:00:00Z`).getUTCDay() === 1;

export function cleanDays(value: unknown): number[] {
  if (!Array.isArray(value)) throw new Error("Invalid days");
  const days = [...new Set(value.map(Number))].filter((day) => Number.isInteger(day) && day >= 0 && day <= 6);
  return days.sort();
}

const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");

function number(value: unknown, min: number, max: number, label: string) {
  const parsed = typeof value === "number" ? value : Number(String(value ?? "").replace(",", "."));
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) throw new Error(`Invalid ${label}`);
  return parsed;
}

export function cleanSettingsInput(input: Partial<Record<keyof Settings, unknown>>): Settings {
  const title = text(input.title, 60) || "Gym Challenge";
  const { startDate, endDate, trackedFrom } = input;
  if (!isDate(startDate) || !isDate(endDate) || !isDate(trackedFrom)) throw new Error("Invalid dates");
  if (!isMonday(startDate) || !isMonday(trackedFrom)) throw new Error("Weeks start on Monday");
  if (endDate <= startDate) throw new Error("End before start");
  return {
    title,
    startDate,
    endDate,
    trackedFrom,
    perWeek: Math.round(number(input.perWeek, 1, 7, "per week")),
    jokers: Math.round(number(input.jokers, 0, 100, "jokers")),
    penaltyEur: number(input.penaltyEur, 0, 10000, "penalty"),
    prizeSecond: number(input.prizeSecond, 0, 100000, "prize"),
    prizeThird: number(input.prizeThird, 0, 100000, "prize"),
  };
}

export type MemberInput = Pick<Member, "name" | "color" | "userId" | "leftOn" | "jokersBefore">;

export function cleanMemberInput(input: Partial<Record<keyof MemberInput, unknown>>): MemberInput {
  const name = text(input.name, 30);
  if (!name) throw new Error("Name missing");
  const color = colorOf(String(input.color ?? "")).id;
  const userId = typeof input.userId === "string" && input.userId ? input.userId : null;
  const leftOn = isDate(input.leftOn) ? input.leftOn : null;
  return { name, color, userId, leftOn, jokersBefore: Math.round(number(input.jokersBefore ?? 0, 0, 100, "jokers")) };
}

export const memberToRow = (member: MemberInput) => ({
  name: member.name,
  color: member.color,
  user_id: member.userId,
  left_on: member.leftOn,
  jokers_before: member.jokersBefore,
});

export function cleanPrefsInput(input: Partial<Record<keyof Omit<Prefs, "planDays">, unknown>>) {
  const row: Partial<Omit<PrefsRow, "member_id" | "plan_days">> = {};
  if (typeof input.notifyCheckin === "boolean") row.notify_checkin = input.notifyCheckin;
  if (typeof input.notifyChat === "boolean") row.notify_chat = input.notifyChat;
  if (typeof input.notifyRemind === "boolean") row.notify_remind = input.notifyRemind;
  if (input.remindHour !== undefined) row.remind_hour = Math.round(number(input.remindHour, 17, 23, "hour"));
  return row;
}

export const cleanNote = (value: unknown) => text(value, 200) || null;
export const cleanBody = (value: unknown) => text(value, 1000);
