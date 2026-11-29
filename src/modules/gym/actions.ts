"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { getCurrentUser } from "@/lib/auth";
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
  memberColumns,
  memberFromRow,
  memberToRow,
  PHOTO_BUCKET,
  settingsColumns,
  settingsFromRow,
  type CheckinKind,
  type CheckinRow,
  type Emoji,
  type MemberInput,
  type MemberRow,
  type Prefs,
  type Settings,
  type SettingsRow,
} from "./data";
import { pushToMembers } from "./push";

// All writes go through the user's own Supabase client, so RLS decides:
// members write their own check-ins, messages, reactions and plan, admins the
// setup. Errors meant for the user come back as { error } (thrown messages
// are hidden in production). Notifications go out after the response.

const PATH = "/m/gym";
type Result = { error?: string };

async function session() {
  const user = await getCurrentUser();
  if (!user) throw new Error("Not signed in");
  const supabase = await createClient();
  const { data } = await supabase.from("gym_members").select(memberColumns).eq("user_id", user.id).maybeSingle<MemberRow>();
  return { user, supabase, member: data ? memberFromRow(data) : null };
}

function check<T>({ data, error }: { data: T; error: { message: string } | null }): T {
  if (error) throw new Error(error.message);
  return data;
}

async function loadSettings(supabase: Awaited<ReturnType<typeof createClient>>): Promise<Settings> {
  const { data } = await supabase.from("gym_settings").select(settingsColumns).single<SettingsRow>();
  if (!data) throw new Error("No settings");
  return settingsFromRow(data);
}

// --- Check-ins ---------------------------------------------------------------

export async function createCheckin(input: { day?: unknown; kind?: unknown; photoPath?: unknown; note?: unknown }): Promise<Result> {
  const { user, supabase, member } = await session();
  if (!member) return { error: "Du bist noch nicht als Teilnehmer eingetragen." };
  const settings = await loadSettings(supabase);
  const today = todayInGermany();
  const kind = CHECKIN_KINDS.find((entry) => entry === input.kind);
  const day = input.day;
  if (!kind || !isDate(day)) return { error: "Ungültige Eingabe." };
  if (day > today) return { error: "Das liegt in der Zukunft." };
  if (day < settings.startDate || day > settings.endDate) return { error: "Der Tag liegt nicht in der Challenge." };
  const photoPath = typeof input.photoPath === "string" && input.photoPath ? input.photoPath : null;
  if (kind === "gym" && !photoPath) return { error: "Für Gym braucht es ein Foto." };
  if (photoPath && !photoPath.startsWith(`${user.id}/`)) return { error: "Ungültiges Foto." };

  const { data: rows } = await supabase.from("gym_checkins").select(checkinColumns).eq("member_id", member.id);
  const own = ((rows ?? []) as CheckinRow[]).map((row) => checkinFromRow(row, null));
  if (own.some((checkin) => checkin.day === day)) return { error: `Für ${WEEKDAY_NAMES[weekday(day)]} ist schon etwas eingetragen.` };
  if (kind === "joker") {
    const used = member.jokersBefore + own.filter((checkin) => checkin.kind === "joker").length;
    if (used >= settings.jokers) return { error: "Keine Joker mehr übrig." };
  }

  const { error } = await supabase.from("gym_checkins").insert({
    member_id: member.id,
    day,
    kind,
    photo_path: kind === "gym" ? photoPath : null,
    note: cleanNote(input.note),
  });
  if (error) return { error: error.code === "23505" ? "Für diesen Tag ist schon etwas eingetragen." : "Nicht gespeichert." };
  if (kind !== "gym" && photoPath) await supabase.storage.from(PHOTO_BUCKET).remove([photoPath]);

  const week = weekOf(challengeWeeks(settings), day);
  const byDay = new Map(own.map((checkin) => [checkin.day, checkin]));
  byDay.set(day, { id: "", memberId: member.id, day, kind, photoPath, photoUrl: null, note: null, createdAt: new Date().toISOString() });
  const count = week ? memberWeek(member, week, byDay, settings, today).count : 0;
  const jokersLeft = settings.jokers - member.jokersBefore - own.filter((checkin) => checkin.kind === "joker").length - (kind === "joker" ? 1 : 0);
  after(() => pushToMembers("notify_checkin", checkinMessage(member.name, kind, day, today, count, settings, jokersLeft), { except: member.id }));
  revalidatePath(PATH);
  return {};
}

function checkinMessage(name: string, kind: CheckinKind, day: string, today: string, count: number, settings: Settings, jokersLeft: number) {
  const later = day !== today ? ` (nachgetragen für ${day === addDays(today, -1) ? "gestern" : WEEKDAY_NAMES[weekday(day)]})` : "";
  if (kind === "sick") return { title: `${name} ist krank`, body: `Die Woche zählt nicht als verpasst.${later}` };
  if (kind === "joker") return { title: `${name} setzt einen Joker`, body: `Noch ${jokersLeft} übrig · ${count}/${settings.perWeek} diese Woche${later}` };
  return { title: `${name} war im Gym 💪`, body: `${count}/${settings.perWeek} diese Woche${later}` };
}

export async function deleteCheckin(id: string): Promise<Result> {
  const { supabase } = await session();
  const { data } = await supabase.from("gym_checkins").select("photo_path").eq("id", id).maybeSingle<{ photo_path: string | null }>();
  const { error } = await supabase.from("gym_checkins").delete().eq("id", id);
  if (error) return { error: "Nicht gelöscht." };
  if (data?.photo_path) await supabase.storage.from(PHOTO_BUCKET).remove([data.photo_path]);
  revalidatePath(PATH);
  return {};
}

// A photo uploaded for a check-in that wasn't saved.
export async function discardPhoto(path: string) {
  const { user, supabase } = await session();
  if (typeof path !== "string" || !path.startsWith(`${user.id}/`)) return;
  await supabase.storage.from(PHOTO_BUCKET).remove([path]);
}

// --- Chat ---------------------------------------------------------------------

export async function sendMessage(text: string): Promise<Result> {
  const { supabase, member } = await session();
  if (!member) return { error: "Du bist noch nicht als Teilnehmer eingetragen." };
  const body = cleanBody(text);
  if (!body) return {};
  const { error } = await supabase.from("gym_messages").insert({ member_id: member.id, body });
  if (error) return { error: "Nicht gesendet." };
  after(() =>
    pushToMembers("notify_chat", { title: member.name, body: body.length > 160 ? `${body.slice(0, 157)}…` : body }, { except: member.id }),
  );
  revalidatePath(PATH);
  return {};
}

export async function deleteMessage(id: string): Promise<Result> {
  const { supabase } = await session();
  const { error } = await supabase.from("gym_messages").delete().eq("id", id);
  if (error) return { error: "Nicht gelöscht." };
  revalidatePath(PATH);
  return {};
}

// Adds the reaction, or takes it back when it is there already.
export async function toggleReaction(target: { checkinId?: string; messageId?: string }, emoji: string): Promise<Result> {
  const { supabase, member } = await session();
  if (!member) return { error: "Du bist noch nicht als Teilnehmer eingetragen." };
  if (!EMOJIS.includes(emoji as Emoji)) return { error: "Ungültig." };
  const column = target.checkinId ? "checkin_id" : "message_id";
  const id = target.checkinId ?? target.messageId;
  if (typeof id !== "string") return { error: "Ungültig." };

  const { data: existing } = await supabase
    .from("gym_reactions")
    .select("id")
    .eq(column, id)
    .eq("member_id", member.id)
    .eq("emoji", emoji)
    .maybeSingle<{ id: string }>();
  if (existing) {
    check(await supabase.from("gym_reactions").delete().eq("id", existing.id));
  } else {
    const { error } = await supabase.from("gym_reactions").insert({ member_id: member.id, [column]: id, emoji });
    if (error && error.code !== "23505") return { error: "Nicht gespeichert." };
    const table = target.checkinId ? "gym_checkins" : "gym_messages";
    const { data: owner } = await supabase.from(table).select("member_id").eq("id", id).maybeSingle<{ member_id: string }>();
    if (owner && owner.member_id !== member.id) {
      const what = target.checkinId ? "deinen Beweis" : "deine Nachricht";
      after(() => pushToMembers("notify_chat", { title: `${member.name} hat mit ${emoji} reagiert`, body: `auf ${what}` }, { only: [owner.member_id] }));
    }
  }
  revalidatePath(PATH);
  return {};
}

// --- Plan and notifications -------------------------------------------------

// repeat: the days become the plan for every week (and this week's own plan
// goes); otherwise they are the plan of that week only.
export async function savePlan(input: { weekStart: string; days: unknown; repeat: boolean }): Promise<Result> {
  const { supabase, member } = await session();
  if (!member) return { error: "Du bist noch nicht als Teilnehmer eingetragen." };
  if (!isDate(input.weekStart) || !isMonday(input.weekStart)) return { error: "Ungültige Woche." };
  const days = cleanDays(input.days);
  if (input.repeat) {
    check(await supabase.from("gym_prefs").upsert({ member_id: member.id, plan_days: days, updated_at: new Date().toISOString() }));
    check(await supabase.from("gym_plan_weeks").delete().eq("member_id", member.id).gte("week_start", mondayOf(todayInGermany())));
  } else {
    check(await supabase.from("gym_plan_weeks").upsert({ member_id: member.id, week_start: input.weekStart, days }));
  }
  revalidatePath(PATH);
  return {};
}

export async function savePrefs(input: Partial<Record<keyof Omit<Prefs, "planDays">, unknown>>): Promise<Result> {
  const { supabase, member } = await session();
  if (!member) return { error: "Du bist noch nicht als Teilnehmer eingetragen." };
  const row = cleanPrefsInput(input);
  check(await supabase.from("gym_prefs").upsert({ member_id: member.id, ...row, updated_at: new Date().toISOString() }));
  revalidatePath(PATH);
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
  if (error) return { error: "Nicht gespeichert." };
  revalidatePath(PATH);
  return {};
}

export async function deletePushSubscription(endpoint: string): Promise<Result> {
  const { supabase } = await session();
  check(await supabase.from("gym_push_subscriptions").delete().eq("endpoint", endpoint));
  revalidatePath(PATH);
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
  if (error) return { error: "Nicht gespeichert." };
  revalidatePath(PATH);
  return {};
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
  if (error) return { error: "Nicht gespeichert." };
  revalidatePath(PATH);
  return {};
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
  if (error) return { error: "Nicht gespeichert." };
  revalidatePath(PATH);
  return {};
}

export async function deleteMember(id: string): Promise<Result> {
  const { supabase } = await session();
  const { data: photos } = await supabase.from("gym_checkins").select("photo_path").eq("member_id", id).not("photo_path", "is", null);
  const { error } = await supabase.from("gym_members").delete().eq("id", id);
  if (error) return { error: "Nicht gelöscht." };
  const paths = ((photos ?? []) as { photo_path: string }[]).map((row) => row.photo_path);
  if (paths.length > 0) await supabase.storage.from(PHOTO_BUCKET).remove(paths);
  revalidatePath(PATH);
  return {};
}

