"use server";

import { after } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { addDays, challengeWeeks, memberWeek, mondayOf, todayInGermany, WEEKDAY_NAMES, weekday, weekOf } from "./calc";
import {
  checkinColumns,
  checkinFromRow,
  CHECKIN_KINDS,
  cleanBody,
  cleanDays,
  cleanMemberInput,
  cleanNote,
  cleanPrefsInput,
  cleanSettingsInput,
  EMOJIS,
  isDate,
  isMonday,
  isUuid,
  memberColumns,
  memberFromRow,
  memberToRow,
  PHOTO_BUCKET,
  settingsColumns,
  settingsFromRow,
  type Checkin,
  type CheckinKind,
  type CheckinRow,
  type Emoji,
  type Member,
  type MemberInput,
  type MemberRow,
  type Prefs,
  type Settings,
  type SettingsRow,
} from "./data";
import { pushToMembers } from "./push";

// All writes go through the user's own Supabase client, so RLS decides:
// members write their own check-ins, messages, reactions and plan, admins the
// setup. The browser shows every change at once and refreshes its cache
// itself, so the actions don't re-render the page (no revalidatePath) and
// read as little as they can. New check-ins and messages get their id from
// the browser, so the optimistic entry and the saved one are the same.
// Errors meant for the user come back as { error } (thrown messages are
// hidden in production). Notifications go out after the response.

type Result = { error?: string };
type Db = Awaited<ReturnType<typeof createClient>>;
const NOT_MEMBER = { error: "Du bist noch nicht als Teilnehmer eingetragen." };

async function session() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) throw new Error("Not signed in");
  return { supabase, userId };
}

async function membership() {
  const { supabase, userId } = await session();
  const { data } = await supabase.from("gym_members").select(memberColumns).eq("user_id", userId).maybeSingle<MemberRow>();
  return { supabase, userId, member: data ? memberFromRow(data) : null };
}

function check<T>({ data, error }: { data: T; error: { message: string } | null }): T {
  if (error) throw new Error(error.message);
  return data;
}

async function context(supabase: Db, member: Member) {
  const [{ data: settingsRow }, { data: rows }] = await Promise.all([
    supabase.from("gym_settings").select(settingsColumns).single<SettingsRow>(),
    supabase.from("gym_checkins").select(checkinColumns).eq("member_id", member.id),
  ]);
  if (!settingsRow) throw new Error("No settings");
  return { settings: settingsFromRow(settingsRow), own: ((rows ?? []) as CheckinRow[]).map((row) => checkinFromRow(row, null)) };
}

type CheckinInput = { id?: unknown; day?: unknown; kind?: unknown; photoPath?: unknown; note?: unknown };

// Checks a new or changed check-in against the rules; `own` are the member's
// other check-ins.
function validate(input: CheckinInput, userId: string, member: Member, settings: Settings, own: Checkin[], wasJoker: boolean) {
  const today = todayInGermany();
  const kind = CHECKIN_KINDS.find((entry) => entry === input.kind);
  const day = input.day;
  if (!kind || !isDate(day)) return { error: "Ungültige Eingabe." };
  if (day > today) return { error: "Das liegt in der Zukunft." };
  if (day < settings.startDate || day > settings.endDate) return { error: "Der Tag liegt nicht in der Challenge." };
  const photoPath = typeof input.photoPath === "string" && input.photoPath ? input.photoPath : null;
  if (kind === "gym" && !photoPath) return { error: "Für Gym braucht es ein Foto." };
  if (photoPath && !photoPath.startsWith(`${userId}/`)) return { error: "Ungültiges Foto." };
  if (own.some((checkin) => checkin.day === day)) return { error: `Für ${WEEKDAY_NAMES[weekday(day)]} ist schon etwas eingetragen.` };
  const jokersUsed = member.jokersBefore + own.filter((checkin) => checkin.kind === "joker").length;
  if (kind === "joker" && !wasJoker && jokersUsed >= settings.jokers) return { error: "Keine Joker mehr übrig." };
  return { kind, day, photoPath: kind === "gym" ? photoPath : null, note: cleanNote(input.note), today, jokersLeft: settings.jokers - jokersUsed - (kind === "joker" ? 1 : 0) };
}

// --- Check-ins ---------------------------------------------------------------

export async function createCheckin(input: CheckinInput): Promise<Result> {
  const { supabase, userId, member } = await membership();
  if (!member) return NOT_MEMBER;
  if (!isUuid(input.id)) return { error: "Ungültige Eingabe." };
  const { settings, own } = await context(supabase, member);
  if (own.some((checkin) => checkin.id === input.id)) return {};
  const checked = validate(input, userId, member, settings, own, false);
  if ("error" in checked) return checked;
  const { kind, day, photoPath, note, today, jokersLeft } = checked;

  const { error } = await supabase.from("gym_checkins").insert({ id: input.id, member_id: member.id, day, kind, photo_path: photoPath, note });
  if (error) return { error: error.code === "23505" ? "Für diesen Tag ist schon etwas eingetragen." : "Nicht gespeichert." };

  const count = weekCount(member, settings, [...own, { id: input.id, memberId: member.id, day, kind, photoPath, photoUrl: null, note, createdAt: "" }], day, today);
  after(() => pushToMembers("notify_checkin", checkinMessage(member.name, kind, day, today, count, settings, jokersLeft), { except: member.id }));
  return {};
}

// Changes day, kind, note or photo of an own check-in. A replaced photo (or
// the photo of a check-in that isn't gym any more) is deleted.
export async function updateCheckin(input: CheckinInput): Promise<Result> {
  const { supabase, userId, member } = await membership();
  if (!member) return NOT_MEMBER;
  const { settings, own } = await context(supabase, member);
  const current = own.find((checkin) => checkin.id === input.id);
  if (!current) return { error: "Eintrag nicht gefunden." };
  const others = own.filter((checkin) => checkin.id !== current.id);
  const checked = validate(input, userId, member, settings, others, current.kind === "joker");
  if ("error" in checked) return checked;
  const { kind, day, photoPath, note } = checked;

  const { error } = await supabase.from("gym_checkins").update({ day, kind, photo_path: photoPath, note }).eq("id", current.id);
  if (error) return { error: error.code === "23505" ? "Für diesen Tag ist schon etwas eingetragen." : "Nicht gespeichert." };
  if (current.photoPath && current.photoPath !== photoPath) await supabase.storage.from(PHOTO_BUCKET).remove([current.photoPath]);
  return {};
}

function weekCount(member: Member, settings: Settings, checkins: Checkin[], day: string, today: string) {
  const week = weekOf(challengeWeeks(settings), day);
  if (!week) return 0;
  return memberWeek(member, week, new Map(checkins.map((checkin) => [checkin.day, checkin])), settings, today).count;
}

function checkinMessage(name: string, kind: CheckinKind, day: string, today: string, count: number, settings: Settings, jokersLeft: number) {
  const later = day !== today ? ` (nachgetragen für ${day === addDays(today, -1) ? "gestern" : WEEKDAY_NAMES[weekday(day)]})` : "";
  if (kind === "sick") return { title: `${name} ist krank`, body: `Die Woche zählt nicht als verpasst.${later}` };
  if (kind === "joker") return { title: `${name} setzt einen Joker`, body: `Noch ${jokersLeft} übrig · ${count}/${settings.perWeek} diese Woche${later}` };
  return { title: `${name} war im Gym 💪`, body: `${count}/${settings.perWeek} diese Woche${later}` };
}

export async function deleteCheckin(id: string): Promise<Result> {
  const { supabase } = await session();
  const { data, error } = await supabase.from("gym_checkins").delete().eq("id", id).select("photo_path");
  if (error) return { error: "Nicht gelöscht." };
  const paths = ((data ?? []) as { photo_path: string | null }[]).map((row) => row.photo_path).filter((path): path is string => Boolean(path));
  if (paths.length > 0) await supabase.storage.from(PHOTO_BUCKET).remove(paths);
  return {};
}

// A photo uploaded for a check-in that wasn't saved.
export async function discardPhoto(path: string) {
  const { userId, supabase } = await session();
  if (typeof path !== "string" || !path.startsWith(`${userId}/`)) return;
  await supabase.storage.from(PHOTO_BUCKET).remove([path]);
}

// --- Chat ---------------------------------------------------------------------

export async function sendMessage(id: string, text: string): Promise<Result> {
  const { supabase, member } = await membership();
  if (!member) return NOT_MEMBER;
  if (!isUuid(id)) return { error: "Ungültige Eingabe." };
  const body = cleanBody(text);
  if (!body) return {};
  const { error } = await supabase.from("gym_messages").insert({ id, member_id: member.id, body });
  if (error) return error.code === "23505" ? {} : { error: "Nicht gesendet." };
  after(() =>
    pushToMembers("notify_chat", { title: member.name, body: body.length > 160 ? `${body.slice(0, 157)}…` : body }, { except: member.id }),
  );
  return {};
}

export async function deleteMessage(id: string): Promise<Result> {
  const { supabase } = await session();
  const { error } = await supabase.from("gym_messages").delete().eq("id", id);
  return error ? { error: "Nicht gelöscht." } : {};
}

// Adds the reaction, or takes it back when it is there already.
export async function toggleReaction(target: { checkinId?: string; messageId?: string }, emoji: string): Promise<Result> {
  const { supabase, member } = await membership();
  if (!member) return NOT_MEMBER;
  if (!EMOJIS.includes(emoji as Emoji)) return { error: "Ungültig." };
  const column = target.checkinId ? "checkin_id" : "message_id";
  const id = target.checkinId ?? target.messageId;
  if (typeof id !== "string") return { error: "Ungültig." };

  const { data: removed, error: deleteError } = await supabase
    .from("gym_reactions")
    .delete()
    .eq(column, id)
    .eq("member_id", member.id)
    .eq("emoji", emoji)
    .select("id");
  if (deleteError) return { error: "Nicht gespeichert." };
  if ((removed ?? []).length > 0) return {};

  const { error } = await supabase.from("gym_reactions").insert({ member_id: member.id, [column]: id, emoji });
  if (error && error.code !== "23505") return { error: "Nicht gespeichert." };
  after(async () => {
    const table = target.checkinId ? "gym_checkins" : "gym_messages";
    const { data: owner } = await supabase.from(table).select("member_id").eq("id", id).maybeSingle<{ member_id: string }>();
    if (!owner || owner.member_id === member.id) return;
    const what = target.checkinId ? "deinen Beweis" : "deine Nachricht";
    await pushToMembers("notify_chat", { title: `${member.name} hat mit ${emoji} reagiert`, body: `auf ${what}` }, { only: [owner.member_id] });
  });
  return {};
}

// --- Plan and notifications -------------------------------------------------

// repeat: the days become the plan for every week (and this week's own plan
// goes); otherwise they are the plan of that week only.
export async function savePlan(input: { weekStart: string; days: unknown; repeat: boolean }): Promise<Result> {
  const { supabase, member } = await membership();
  if (!member) return NOT_MEMBER;
  if (!isDate(input.weekStart) || !isMonday(input.weekStart)) return { error: "Ungültige Woche." };
  const days = cleanDays(input.days);
  if (input.repeat) {
    check(await supabase.from("gym_prefs").upsert({ member_id: member.id, plan_days: days, updated_at: new Date().toISOString() }));
    check(await supabase.from("gym_plan_weeks").delete().eq("member_id", member.id).gte("week_start", mondayOf(todayInGermany())));
  } else {
    check(await supabase.from("gym_plan_weeks").upsert({ member_id: member.id, week_start: input.weekStart, days }));
  }
  return {};
}

export async function savePrefs(input: Partial<Record<keyof Omit<Prefs, "planDays">, unknown>>): Promise<Result> {
  const { supabase, member } = await membership();
  if (!member) return NOT_MEMBER;
  const row = cleanPrefsInput(input);
  check(await supabase.from("gym_prefs").upsert({ member_id: member.id, ...row, updated_at: new Date().toISOString() }));
  return {};
}

export async function savePushSubscription(subscription: { endpoint: string; keys: { p256dh: string; auth: string } }, origin: string): Promise<Result> {
  let endpoint: URL;
  let app: URL;
  try {
    endpoint = new URL(subscription.endpoint);
    app = new URL(origin);
  } catch {
    return { error: "Ungültige Subscription." };
  }
  if (endpoint.protocol !== "https:" || !subscription.keys?.p256dh || !subscription.keys?.auth) return { error: "Ungültige Subscription." };
  if (app.protocol !== "https:") return { error: "Mitteilungen gehen nur über https (die installierte App), nicht lokal." };
  const { supabase } = await session();
  const { error } = await supabase.rpc("gym_save_push", {
    p_endpoint: subscription.endpoint,
    p_p256dh: subscription.keys.p256dh,
    p_auth: subscription.keys.auth,
    p_app_url: app.origin,
  });
  return error ? { error: "Nicht gespeichert." } : {};
}

export async function deletePushSubscription(endpoint: string): Promise<Result> {
  const { supabase } = await session();
  check(await supabase.from("gym_push_subscriptions").delete().eq("endpoint", endpoint));
  return {};
}

// --- Setup (admins) -------------------------------------------------------------

export async function saveSettings(input: Partial<Record<keyof Settings, unknown>>): Promise<Result> {
  const { supabase } = await session();
  let settings: Settings;
  try {
    settings = cleanSettingsInput(input);
  } catch {
    return { error: "Bitte die Angaben prüfen (Start und „Ab wann in der App“ sind Montage)." };
  }
  const { error } = await supabase.from("gym_settings").upsert({
    id: 1,
    title: settings.title,
    start_date: settings.startDate,
    end_date: settings.endDate,
    per_week: settings.perWeek,
    jokers: settings.jokers,
    penalty_eur: settings.penaltyEur,
    prize_second: settings.prizeSecond,
    prize_third: settings.prizeThird,
    tracked_from: settings.trackedFrom,
  });
  return error ? { error: "Nicht gespeichert." } : {};
}

export async function createMember(input: Partial<Record<keyof MemberInput, unknown>>): Promise<Result> {
  const { supabase } = await session();
  let member: MemberInput;
  try {
    member = cleanMemberInput(input);
  } catch {
    return { error: "Bitte einen Namen eingeben." };
  }
  const { data } = await supabase.from("gym_members").select("position").order("position", { ascending: false }).limit(1);
  const position = ((data?.[0]?.position as number | undefined) ?? -1) + 1;
  if (member.userId) await supabase.from("gym_members").update({ user_id: null }).eq("user_id", member.userId);
  const { error } = await supabase.from("gym_members").insert({ ...memberToRow(member), position });
  return error ? { error: "Nicht gespeichert." } : {};
}

export async function updateMember(id: string, input: Partial<Record<keyof MemberInput, unknown>>): Promise<Result> {
  const { supabase } = await session();
  let member: MemberInput;
  try {
    member = cleanMemberInput(input);
  } catch {
    return { error: "Bitte einen Namen eingeben." };
  }
  // An account belongs to one member: linking moves it.
  if (member.userId) await supabase.from("gym_members").update({ user_id: null }).eq("user_id", member.userId).neq("id", id);
  const { error } = await supabase.from("gym_members").update(memberToRow(member)).eq("id", id);
  return error ? { error: "Nicht gespeichert." } : {};
}

export async function deleteMember(id: string): Promise<Result> {
  const { supabase } = await session();
  const { data: photos } = await supabase.from("gym_checkins").select("photo_path").eq("member_id", id).not("photo_path", "is", null);
  const { error } = await supabase.from("gym_members").delete().eq("id", id);
  if (error) return { error: "Nicht gelöscht." };
  const paths = ((photos ?? []) as { photo_path: string }[]).map((row) => row.photo_path);
  if (paths.length > 0) await supabase.storage.from(PHOTO_BUCKET).remove(paths);
  return {};
}
