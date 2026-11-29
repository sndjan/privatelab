import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { berlinParts, challengeWeeks, checkinsByMember, isActive, memberWeek, planFor, weekday, weekOf } from "@/modules/gym/calc";
import {
  checkinColumns,
  checkinFromRow,
  defaultPrefs,
  memberColumns,
  memberFromRow,
  prefsColumns,
  prefsFromRow,
  settingsColumns,
  settingsFromRow,
  type CheckinRow,
  type MemberRow,
  type Prefs,
  type PrefsRow,
  type SettingsRow,
} from "@/modules/gym/data";
import { pushToUsers } from "@/modules/gym/push";

// Called every hour by the pg_cron job gym-notify-hourly (see
// supabase/migrations/*_gym.sql) with the Vault secret gym_notify_secret.
// Sends the reminder to everyone whose reminder hour it is (Berlin time),
// who planned the gym for today, hasn't entered anything today and hasn't
// done the week yet. Each reminder goes out once per member and day.
// `?test=1` sends it to all of them regardless of the hour.
export async function POST(request: NextRequest) {
  const admin = createAdminClient();
  const { data: ok } = await admin.rpc("gym_check_secret", { p_secret: request.headers.get("x-gym-secret") ?? "" });
  if (ok !== true) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const [settingsResult, membersResult, prefsResult, planResult, checkinsResult, logResult] = await Promise.all([
    admin.from("gym_settings").select(settingsColumns).maybeSingle<SettingsRow>(),
    admin.from("gym_members").select(memberColumns),
    admin.from("gym_prefs").select(prefsColumns),
    admin.from("gym_plan_weeks").select("member_id, week_start, days"),
    admin.from("gym_checkins").select(checkinColumns).gte("day", new Date(Date.now() - 8 * 86_400_000).toISOString().slice(0, 10)),
    admin.from("gym_notify_log").select("member_id, day, kind"),
  ]);
  if (!settingsResult.data) return NextResponse.json({ sent: [] });
  const settings = settingsFromRow(settingsResult.data);
  const now = berlinParts();
  const test = request.nextUrl.searchParams.get("test") === "1";
  const week = weekOf(challengeWeeks(settings), now.day);
  if (!week) return NextResponse.json({ sent: [] });

  const prefs: Record<string, Prefs> = {};
  for (const row of (prefsResult.data ?? []) as PrefsRow[]) prefs[row.member_id] = prefsFromRow(row);
  const planWeeks = ((planResult.data ?? []) as { member_id: string; week_start: string; days: number[] }[]).map((row) => ({
    memberId: row.member_id,
    weekStart: row.week_start,
    days: row.days,
  }));
  const byMember = checkinsByMember(((checkinsResult.data ?? []) as CheckinRow[]).map((row) => checkinFromRow(row, null)));
  const logged = new Set(((logResult.data ?? []) as { member_id: string; day: string; kind: string }[]).map((row) => `${row.member_id}|${row.day}|${row.kind}`));

  const sent: { member: string; delivered: number }[] = [];
  for (const member of ((membersResult.data ?? []) as MemberRow[]).map(memberFromRow)) {
    const pref = prefs[member.id] ?? defaultPrefs;
    if (!member.userId || !isActive(member, now.day) || !pref.notifyRemind) continue;
    if (!test && (pref.remindHour !== now.hour || logged.has(`${member.id}|${now.day}|remind`))) continue;
    if (!planFor(member.id, week.start, prefs, planWeeks).days.includes(weekday(now.day))) continue;
    const days = byMember.get(member.id);
    if (days?.has(now.day)) continue;
    const current = memberWeek(member, week, days, settings, now.day);
    if (current.count >= settings.perWeek) continue;

    const delivered = await pushToUsers([member.userId], {
      title: "Heute war Gym geplant",
      body: `Noch nichts eingetragen. Du stehst bei ${current.count}/${settings.perWeek} – vergessen einzutragen?`,
    });
    if (!test) await admin.from("gym_notify_log").insert({ member_id: member.id, day: now.day, kind: "remind" });
    sent.push({ member: member.name, delivered });
  }
  return NextResponse.json({ sent });
}
