"use server";

import { createHash } from "node:crypto";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { DELAY_H, isStricter, parseRules, type Rules } from "./rules";

// The Pro writes: settings and rules (with their lock), presets, sessions
// and watched time. Like actions.ts, through the user's own client (RLS).

type Result = { ok: true; message: string } | { ok: false; message: string };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// A change that waits for the delay: rules, and per channel / group.
export type Pending = { rules?: Rules; channels?: Record<string, number>; groups?: Record<string, number> };

async function db() {
  const user = await getCurrentUser();
  if (!user) throw new Error("Not signed in");
  return { supabase: await createClient(), userId: user.id };
}

function check<T>({ data, error }: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (error) throw new Error(error.message);
  return data as NonNullable<T>;
}

const hashPin = (userId: string, pin: string) => createHash("sha256").update(`zeitfenster:${userId}:${pin}`).digest("hex");

type SettingsRow = { pro: boolean; rules: unknown; pending: Pending | null; pending_at: string | null; pin_hash: string | null };

// The user's settings row; created on first use.
async function settings(supabase: Awaited<ReturnType<typeof createClient>>) {
  const select = "pro, rules, pending, pending_at, pin_hash";
  const found = check(await supabase.from("zeitfenster_settings").select(select).maybeSingle()) as SettingsRow | null;
  if (found) return found;
  check(await supabase.from("zeitfenster_settings").upsert({}, { onConflict: "user_id", ignoreDuplicates: true }));
  return check(await supabase.from("zeitfenster_settings").select(select).single()) as SettingsRow;
}

// Applies a waiting change once its time has come (its channel and group
// parts too). Returns the rules in force.
async function applyDue(supabase: Awaited<ReturnType<typeof createClient>>, userId: string, row: SettingsRow): Promise<SettingsRow> {
  if (!row.pending || !row.pending_at || Date.parse(row.pending_at) > Date.now()) return row;
  const pending = row.pending;
  await Promise.all([
    ...Object.entries(pending.channels ?? {}).map(async ([id, s]) =>
      check(await supabase.from("zeitfenster_channels").update({ min_duration_s: s }).eq("id", id)),
    ),
    ...Object.entries(pending.groups ?? {}).map(async ([id, days]) =>
      check(await supabase.from("zeitfenster_groups").update({ days }).eq("id", id)),
    ),
  ]);
  const rules = pending.rules ?? row.rules;
  check(
    await supabase
      .from("zeitfenster_settings")
      .update({ rules, pending: null, pending_at: null, updated_at: new Date().toISOString() })
      .eq("user_id", userId),
  );
  return { ...row, rules, pending: null, pending_at: null };
}

export async function applyPending() {
  const { supabase, userId } = await db();
  await applyDue(supabase, userId, await settings(supabase));
}

// The switch at the top of the page, for now.
export async function setPro(pro: boolean) {
  const { supabase, userId } = await db();
  await settings(supabase);
  check(await supabase.from("zeitfenster_settings").update({ pro }).eq("user_id", userId));
}

// With a PIN lock, a change needs the PIN.
function pinOk(row: SettingsRow, userId: string, pin: string | undefined) {
  const rules = parseRules(row.rules);
  if (rules.lockMode !== "pin" || !row.pin_hash) return true;
  return typeof pin === "string" && hashPin(userId, pin) === row.pin_hash;
}

// Adds to the waiting change (and starts the delay if nothing waits yet).
async function wait(supabase: Awaited<ReturnType<typeof createClient>>, userId: string, row: SettingsRow, part: Pending): Promise<Result> {
  const pending: Pending = {
    rules: part.rules ?? row.pending?.rules,
    channels: { ...row.pending?.channels, ...part.channels },
    groups: { ...row.pending?.groups, ...part.groups },
  };
  const pendingAt = row.pending_at ?? new Date(Date.now() + DELAY_H * 3600 * 1000).toISOString();
  check(await supabase.from("zeitfenster_settings").update({ pending, pending_at: pendingAt }).eq("user_id", userId));
  return { ok: true, message: `Gespeichert. Lockerungen gelten erst nach ${DELAY_H} Stunden.` };
}

// New rules. Stricter ones apply at once; with the delay lock, looser ones
// wait 24 hours. Choosing the PIN lock needs a new 4-digit PIN.
export async function saveRules(input: Rules, pin?: string, newPin?: string): Promise<Result> {
  try {
    const { supabase, userId } = await db();
    const row = await applyDue(supabase, userId, await settings(supabase));
    if (!pinOk(row, userId, pin)) return { ok: false, message: "Falscher PIN." };
    const current = parseRules(row.rules);
    const next = parseRules(input);
    let pinHash = row.pin_hash;
    if (next.lockMode === "pin" && current.lockMode !== "pin") {
      if (!newPin || !/^\d{4}$/.test(newPin)) return { ok: false, message: "Der PIN braucht 4 Ziffern." };
      pinHash = hashPin(userId, newPin);
    }
    if (current.lockMode === "delay" && !isStricter(current, next)) return await wait(supabase, userId, row, { rules: next });
    check(
      await supabase
        .from("zeitfenster_settings")
        .update({ rules: next, pin_hash: next.lockMode === "pin" ? pinHash : null, updated_at: new Date().toISOString() })
        .eq("user_id", userId),
    );
    return { ok: true, message: "Gespeichert." };
  } catch (error) {
    console.error(error);
    return { ok: false, message: "Das hat nicht geklappt." };
  }
}

// Taking back a waiting change is always allowed: it only keeps things strict.
export async function cancelPending() {
  const { supabase, userId } = await db();
  check(await supabase.from("zeitfenster_settings").update({ pending: null, pending_at: null }).eq("user_id", userId));
}

// Leaves out the channel's videos shorter than this (0: none).
export async function setChannelMinDuration(id: string, seconds: number, pin?: string): Promise<Result> {
  try {
    if (!UUID.test(id) || !Number.isInteger(seconds) || seconds < 0 || seconds > 7200) throw new Error("Invalid input");
    const { supabase, userId } = await db();
    const row = await applyDue(supabase, userId, await settings(supabase));
    if (!pinOk(row, userId, pin)) return { ok: false, message: "Falscher PIN." };
    const channel = check(await supabase.from("zeitfenster_channels").select("min_duration_s").eq("id", id).single());
    // A higher minimum leaves out more: stricter.
    if (parseRules(row.rules).lockMode === "delay" && seconds < channel.min_duration_s)
      return await wait(supabase, userId, row, { channels: { [id]: seconds } });
    check(await supabase.from("zeitfenster_channels").update({ min_duration_s: seconds }).eq("id", id));
    return { ok: true, message: "Gespeichert." };
  } catch (error) {
    console.error(error);
    return { ok: false, message: "Das hat nicht geklappt." };
  }
}

// The weekdays a group shows (bit 0 = Monday).
export async function setGroupDays(id: string, days: number, pin?: string): Promise<Result> {
  try {
    if (!UUID.test(id) || !Number.isInteger(days) || days < 0 || days > 127) throw new Error("Invalid input");
    const { supabase, userId } = await db();
    const row = await applyDue(supabase, userId, await settings(supabase));
    if (!pinOk(row, userId, pin)) return { ok: false, message: "Falscher PIN." };
    const group = check(await supabase.from("zeitfenster_groups").select("days").eq("id", id).single());
    // Fewer days: stricter.
    if (parseRules(row.rules).lockMode === "delay" && (days & ~group.days) !== 0)
      return await wait(supabase, userId, row, { groups: { [id]: days } });
    check(await supabase.from("zeitfenster_groups").update({ days }).eq("id", id));
    return { ok: true, message: "Gespeichert." };
  } catch (error) {
    console.error(error);
    return { ok: false, message: "Das hat nicht geklappt." };
  }
}

export async function createPreset(name: string, minutes: number, groupIds: string[]): Promise<Result> {
  const text = name.trim().slice(0, 40);
  if (!text) return { ok: false, message: "Gib dem Preset einen Namen." };
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 60 || !groupIds.every((id) => UUID.test(id))) throw new Error("Invalid input");
  const { supabase } = await db();
  const last = check(await supabase.from("zeitfenster_presets").select("position").order("position", { ascending: false }).limit(1));
  check(
    await supabase
      .from("zeitfenster_presets")
      .insert({ name: text, minutes, group_ids: groupIds, position: (last[0]?.position ?? -1) + 1 }),
  );
  return { ok: true, message: "Preset gespeichert." };
}

export async function deletePreset(id: string) {
  const { supabase } = await db();
  check(await supabase.from("zeitfenster_presets").delete().eq("id", id));
}

// A countdown starts: saved, so every device sees it.
export async function startSession(totalS: number, groupIds: string[] | null, device: string) {
  if (!Number.isInteger(totalS) || totalS < 60 || totalS > 3600) throw new Error("Invalid length");
  if (groupIds && !groupIds.every((id) => UUID.test(id))) throw new Error("Invalid groups");
  const { supabase } = await db();
  return check(
    await supabase
      .from("zeitfenster_sessions")
      .insert({ total_s: totalS, group_ids: groupIds, device: device.slice(0, 60) })
      .select("id, started_at")
      .single(),
  );
}

export async function endSession(id: string) {
  const { supabase } = await db();
  check(await supabase.from("zeitfenster_sessions").update({ ended_at: new Date().toISOString() }).eq("id", id).is("ended_at", null));
}

// A video was watched for this many seconds (for the statistics).
export async function recordWatch(videoId: string, seconds: number) {
  if (!UUID.test(videoId) || !Number.isFinite(seconds) || seconds < 1) return;
  const { supabase } = await db();
  const video = check(await supabase.from("zeitfenster_videos").select("channel_id, channel_title, duration_s").eq("id", videoId).single());
  let groupName: string | null = null;
  if (video.channel_id) {
    const channel = check(await supabase.from("zeitfenster_channels").select("group_id").eq("id", video.channel_id).single());
    if (channel.group_id)
      groupName = check(await supabase.from("zeitfenster_groups").select("name").eq("id", channel.group_id).single()).name;
  }
  check(
    await supabase.from("zeitfenster_watches").insert({
      channel_id: video.channel_id,
      channel_title: video.channel_title,
      group_name: groupName,
      seconds: Math.min(Math.round(seconds), video.duration_s, 43200),
    }),
  );
}
