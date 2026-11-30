// Server only. What the browser cache loads for the Gym Challenge (see
// src/lib/query/data.ts). Every view reads the same data: the setup, all
// members with their plans, every check-in, the chat and the reactions; the
// photo URLs come separately.
import type { Loader } from "@/lib/query/loaders";
import { createClient } from "@/lib/supabase/server";
import {
  checkinColumns,
  checkinFromRow,
  defaultPrefs,
  memberColumns,
  memberFromRow,
  messageColumns,
  messageFromRow,
  PHOTO_BUCKET,
  prefsColumns,
  prefsFromRow,
  reactionColumns,
  reactionFromRow,
  settingsColumns,
  settingsFromRow,
  type CheckinRow,
  type MemberRow,
  type MessageRow,
  type Prefs,
  type PrefsRow,
  type ReactionRow,
  type SettingsRow,
} from "./data";

// Photo URLs are signed in their own query (below), so the chat itself
// loads fast and polling it doesn't sign every photo again.
const PHOTO_URL_SECONDS = 24 * 3600;

export const gymLoaders = {
  all: async (_params, user) => {
    const supabase = await createClient();
    const [settings, members, prefs, planWeeks, checkins, messages, reactions, pushes] = await Promise.all([
      supabase.from("gym_settings").select(settingsColumns).maybeSingle<SettingsRow>(),
      supabase.from("gym_members").select(memberColumns).order("position").order("created_at"),
      supabase.from("gym_prefs").select(prefsColumns),
      supabase.from("gym_plan_weeks").select("member_id, week_start, days"),
      supabase.from("gym_checkins").select(checkinColumns).order("created_at"),
      supabase.from("gym_messages").select(messageColumns).order("created_at"),
      supabase.from("gym_reactions").select(reactionColumns).order("created_at"),
      supabase.from("gym_push_subscriptions").select("endpoint"),
    ]);

    const checkinRows = (checkins.data ?? []) as CheckinRow[];

    const memberList = ((members.data ?? []) as MemberRow[]).map(memberFromRow);
    const prefsByMember: Record<string, Prefs> = {};
    for (const member of memberList) prefsByMember[member.id] = defaultPrefs;
    for (const row of (prefs.data ?? []) as PrefsRow[]) prefsByMember[row.member_id] = prefsFromRow(row);

    // Admins link members to accounts: everyone with access to the module.
    let accounts: { id: string; email: string }[] = [];
    if (user.isAdmin) {
      const [{ data: access }, { data: profiles }] = await Promise.all([
        supabase.from("module_access").select("user_id").eq("module_id", "gym"),
        supabase.from("profiles").select("id, email, is_admin").order("email"),
      ]);
      const allowed = new Set((access ?? []).map((row) => row.user_id as string));
      accounts = (profiles ?? [])
        .filter((profile) => profile.is_admin || allowed.has(profile.id as string))
        .map((profile) => ({ id: profile.id as string, email: profile.email as string }));
    }

    return {
      me: {
        userId: user.id,
        isAdmin: user.isAdmin,
        memberId: memberList.find((member) => member.userId === user.id)?.id ?? null,
      },
      settings: settings.data ? settingsFromRow(settings.data) : null,
      members: memberList,
      prefs: prefsByMember,
      planWeeks: ((planWeeks.data ?? []) as { member_id: string; week_start: string; days: number[] }[]).map((row) => ({
        memberId: row.member_id,
        weekStart: row.week_start,
        days: [...row.days].sort(),
      })),
      checkins: checkinRows.map((row) => checkinFromRow(row, null)),
      messages: ((messages.data ?? []) as MessageRow[]).map(messageFromRow),
      reactions: ((reactions.data ?? []) as ReactionRow[]).map(reactionFromRow),
      pushEndpoints: ((pushes.data ?? []) as { endpoint: string }[]).map((row) => row.endpoint),
      accounts,
    };
  },

  // Signed URLs of every photo, by storage path (valid for a day; the
  // browser keeps them for 12 hours and asks again when a new photo shows up).
  photos: async () => {
    const supabase = await createClient();
    const { data } = await supabase.from("gym_checkins").select("photo_path").not("photo_path", "is", null);
    const paths = ((data ?? []) as { photo_path: string }[]).map((row) => row.photo_path);
    const urls: Record<string, string> = {};
    if (paths.length > 0) {
      const { data: signed } = await supabase.storage.from(PHOTO_BUCKET).createSignedUrls(paths, PHOTO_URL_SECONDS);
      for (const entry of signed ?? []) if (entry.path && entry.signedUrl) urls[entry.path] = entry.signedUrl;
    }
    return urls;
  },
} satisfies Record<string, Loader>;
