// Server only. Sends web pushes to members of the Gym Challenge with the
// admin client (it reads other people's subscriptions, which RLS hides from
// the signed-in user). Callers decide who gets what; this file only checks
// each member's notification settings and cleans up dead subscriptions.
import webpush, { WebPushError, type PushSubscription } from "web-push";
import { createAdminClient } from "@/lib/supabase/server";

export type PushMessage = { title: string; body: string; url?: string };
type Pref = "notify_checkin" | "notify_chat" | "notify_remind";

const APP_PATH = "/m/gym";

export async function pushToUsers(userIds: string[], message: PushMessage) {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey || userIds.length === 0) return 0;
  const admin = createAdminClient();
  const [{ data: rows }, { data: owner }] = await Promise.all([
    admin.from("gym_push_subscriptions").select("endpoint, p256dh, auth").in("user_id", userIds),
    admin.from("profiles").select("email").eq("is_admin", true).limit(1).maybeSingle(),
  ]);
  const expired: string[] = [];
  let delivered = 0;
  for (const row of (rows ?? []) as { endpoint: string; p256dh: string; auth: string }[]) {
    const subscription: PushSubscription = { endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } };
    try {
      await webpush.sendNotification(subscription, JSON.stringify({ url: APP_PATH, ...message }), {
        vapidDetails: { subject: `mailto:${owner?.email ?? "admin@localhost"}`, publicKey, privateKey },
        TTL: 12 * 3600,
      });
      delivered += 1;
    } catch (error) {
      if (error instanceof WebPushError && (error.statusCode === 404 || error.statusCode === 410)) expired.push(row.endpoint);
      else console.error("Gym push failed", error);
    }
  }
  if (expired.length > 0) await admin.from("gym_push_subscriptions").delete().in("endpoint", expired);
  return delivered;
}

// Every member with an account and the setting on, except the sender (and
// only the given members, if named).
export async function pushToMembers(pref: Pref, message: PushMessage, { except, only }: { except?: string | null; only?: string[] } = {}) {
  const admin = createAdminClient();
  const [{ data: members }, { data: prefs }] = await Promise.all([
    admin.from("gym_members").select("id, user_id, left_on"),
    admin.from("gym_prefs").select(`member_id, ${pref}`),
  ]);
  const off = new Set(
    ((prefs ?? []) as unknown as Record<string, unknown>[]).filter((row) => row[pref] === false).map((row) => row.member_id as string),
  );
  const userIds = ((members ?? []) as { id: string; user_id: string | null }[])
    .filter((member) => member.user_id && member.id !== except && !off.has(member.id) && (!only || only.includes(member.id)))
    .map((member) => member.user_id as string);
  return pushToUsers(userIds, message);
}
