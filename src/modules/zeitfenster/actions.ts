"use server";

import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { channelQuery, channelThumbnails, channelVideoIds, findChannel, videoDetails, YoutubeError, type VideoInfo } from "./youtube";
import { youtubeId } from "@/lib/youtube-id";

// All writes go through the user's own Supabase client, so RLS enforces
// ownership and access to the 'zeitfenster' module. Nothing revalidates the
// page: the browser refreshes its cache after each action.

// Channels are looked up again at most this often when the page opens.
const SYNC_EVERY_MS = 6 * 60 * 60 * 1000;
// Shorts are left out of channels: anything this short or shorter.
const SHORT_S = 60;
// Of each channel only its newest videos are kept.
const PER_CHANNEL = 25;
// The groups a user starts with; new channels go into the first one.
const DEFAULT_GROUPS = ["Wissen", "Entertainment"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Result = { ok: true; message: string } | { ok: false; message: string };

async function db() {
  const user = await getCurrentUser();
  if (!user) throw new Error("Not signed in");
  return createClient();
}

function check<T>({ data, error }: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (error) throw new Error(error.message);
  return data as NonNullable<T>;
}

function failure(error: unknown): Result {
  if (error instanceof YoutubeError) return { ok: false, message: error.message };
  console.error(error);
  return { ok: false, message: "Das hat nicht geklappt." };
}

const row = (video: VideoInfo, channelId: string | null) => ({
  youtube_id: video.youtubeId,
  title: video.title.slice(0, 300) || "Ohne Titel",
  channel_title: video.channelTitle.slice(0, 200),
  duration_s: video.durationS,
  published_at: video.publishedAt || null,
  channel_id: channelId,
});

type Db = Awaited<ReturnType<typeof db>>;

// The user's groups in order. A user without any gets the default ones, and
// channels they already have go into the first.
async function ensureGroups(supabase: Db) {
  const groups = check(await supabase.from("zeitfenster_groups").select("id, name").order("position"));
  if (groups.length > 0) return groups;
  check(
    await supabase.from("zeitfenster_groups").upsert(
      DEFAULT_GROUPS.map((name, position) => ({ name, position })),
      { onConflict: "user_id,name", ignoreDuplicates: true },
    ),
  );
  const created = check(await supabase.from("zeitfenster_groups").select("id, name").order("position"));
  if (created[0]) check(await supabase.from("zeitfenster_channels").update({ group_id: created[0].id }).is("group_id", null));
  return created;
}

// A video link or a channel (@handle, channel link). Channels load their
// newest long videos right away; a new channel goes into the group of that
// name, else into the first group.
export async function addSource(input: string, group?: string): Promise<Result> {
  try {
    const supabase = await db();
    const text = input.trim().slice(0, 300);

    const videoId = youtubeId(text);
    if (videoId) {
      const [video] = await videoDetails([videoId]);
      if (!video) return { ok: false, message: "Dieses Video gibt es nicht (mehr)." };
      if (!video.playable) return { ok: false, message: "Dieses Video lässt sich nicht einbetten oder ist ein Livestream." };
      check(
        await supabase.from("zeitfenster_videos").upsert(row(video, null), { onConflict: "user_id,youtube_id", ignoreDuplicates: true }),
      );
      return { ok: true, message: `„${video.title}“ ist in deiner Liste.` };
    }

    const query = channelQuery(text);
    if (!query) return { ok: false, message: "Das ist weder ein Video-Link noch ein Kanal (@name)." };
    const channel = await findChannel(query);
    if (!channel) return { ok: false, message: "Diesen Kanal gibt es nicht." };
    const groups = await ensureGroups(supabase);
    const saved = check(
      await supabase
        .from("zeitfenster_channels")
        .upsert(
          {
            youtube_id: channel.youtubeId,
            title: channel.title.slice(0, 200),
            handle: channel.handle,
            uploads_playlist: channel.uploads,
            thumbnail: channel.thumbnail,
            enabled: true,
          },
          { onConflict: "user_id,youtube_id" },
        )
        .select("id, group_id")
        .single(),
    );
    const target = groups.find((g) => g.name === group) ?? groups[0];
    if (!saved.group_id && target) {
      // At the end of the group.
      const last = check(
        await supabase
          .from("zeitfenster_channels")
          .select("position")
          .eq("group_id", target.id)
          .order("position", { ascending: false })
          .limit(1),
      );
      check(
        await supabase
          .from("zeitfenster_channels")
          .update({ group_id: target.id, position: (last[0]?.position ?? -1) + 1 })
          .eq("id", saved.id),
      );
    }
    const added = await syncOne(saved.id);
    return { ok: true, message: `${channel.title}: ${added} ${added === 1 ? "Video" : "Videos"} geladen.` };
  } catch (error) {
    return failure(error);
  }
}

// Keeps the channel's newest videos: saves the new ones and removes those
// that are no longer among them. Returns how many are new.
async function syncOne(channelId: string) {
  const supabase = await db();
  const channel = check(await supabase.from("zeitfenster_channels").select("id, uploads_playlist").eq("id", channelId).single());
  const knownRows = check(await supabase.from("zeitfenster_videos").select("id, youtube_id").eq("channel_id", channelId));
  const known = new Set(knownRows.map((video) => video.youtube_id));
  const latest = new Set(await channelVideoIds(channel.uploads_playlist, PER_CHANNEL));
  const videos = (await videoDetails([...latest].filter((id) => !known.has(id)))).filter(
    (video) => video.playable && video.durationS > SHORT_S,
  );
  if (videos.length > 0) {
    check(
      await supabase.from("zeitfenster_videos").upsert(
        videos.map((video) => row(video, channelId)),
        { onConflict: "user_id,youtube_id", ignoreDuplicates: true },
      ),
    );
  }
  const old = knownRows.filter((video) => !latest.has(video.youtube_id)).map((video) => video.id);
  if (latest.size > 0 && old.length > 0) check(await supabase.from("zeitfenster_videos").delete().in("id", old));
  check(await supabase.from("zeitfenster_channels").update({ synced_at: new Date().toISOString() }).eq("id", channelId));
  return videos.length;
}

// Called when the page opens: channels not looked up for a while (all of
// them with force) get their new videos.
export async function syncChannels(force = false): Promise<Result & { added: number }> {
  try {
    const supabase = await db();
    await ensureGroups(supabase);
    const channels = check(await supabase.from("zeitfenster_channels").select("id, synced_at").eq("enabled", true));
    const due = channels.filter((channel) => force || !channel.synced_at || Date.now() - Date.parse(channel.synced_at) > SYNC_EVERY_MS);
    // Profile pictures for channels added before there were any (along
    // with a sync, so not on every page open).
    const missing =
      due.length === 0 ? [] : check(await supabase.from("zeitfenster_channels").select("id, youtube_id").is("thumbnail", null));
    if (missing.length > 0) {
      const urls = await channelThumbnails(missing.map((c) => c.youtube_id));
      await Promise.all(
        missing.flatMap((c) => {
          const url = urls.get(c.youtube_id);
          return url ? [supabase.from("zeitfenster_channels").update({ thumbnail: url }).eq("id", c.id)] : [];
        }),
      );
    }
    let added = 0;
    for (const channel of due) added += await syncOne(channel.id);
    return { ok: true, added, message: added ? `${added} neue ${added === 1 ? "Video" : "Videos"}.` : "Nichts Neues." };
  } catch (error) {
    return { ...failure(error), added: 0 };
  }
}

export async function setChannelEnabled(id: string, enabled: boolean) {
  const supabase = await db();
  check(await supabase.from("zeitfenster_channels").update({ enabled }).eq("id", id));
}

export async function setChannelFavorite(id: string, favorite: boolean) {
  const supabase = await db();
  check(await supabase.from("zeitfenster_channels").update({ favorite }).eq("id", id));
}

// Deletes the channel and its videos.
export async function deleteChannel(id: string) {
  const supabase = await db();
  check(await supabase.from("zeitfenster_channels").delete().eq("id", id));
}

export async function setSeen(id: string, seen: boolean) {
  const supabase = await db();
  check(
    await supabase
      .from("zeitfenster_videos")
      .update({ seen_at: seen ? new Date().toISOString() : null })
      .eq("id", id),
  );
}

export async function deleteVideo(id: string) {
  const supabase = await db();
  check(await supabase.from("zeitfenster_videos").delete().eq("id", id));
}

const groupName = (name: string) => {
  const text = name.trim().slice(0, 40);
  if (!text) throw new Error("Empty group name");
  return text;
};

export async function createGroup(name: string): Promise<Result> {
  const supabase = await db();
  const groups = check(await supabase.from("zeitfenster_groups").select("position").order("position", { ascending: false }).limit(1));
  const { error } = await supabase.from("zeitfenster_groups").insert({ name: groupName(name), position: (groups[0]?.position ?? -1) + 1 });
  if (error) return { ok: false, message: error.code === "23505" ? "Diese Gruppe gibt es schon." : "Das hat nicht geklappt." };
  return { ok: true, message: "Gruppe angelegt." };
}

export async function renameGroup(id: string, name: string): Promise<Result> {
  const supabase = await db();
  const { error } = await supabase
    .from("zeitfenster_groups")
    .update({ name: groupName(name) })
    .eq("id", id);
  if (error) return { ok: false, message: error.code === "23505" ? "Diese Gruppe gibt es schon." : "Das hat nicht geklappt." };
  return { ok: true, message: "Umbenannt." };
}

// Its channels are left without a group.
export async function deleteGroup(id: string) {
  const supabase = await db();
  check(await supabase.from("zeitfenster_groups").delete().eq("id", id));
}

// Saves the order of the groups and, for each group (null: no group), the
// channels in it in order.
export async function saveLayout(groupIds: string[], columns: { groupId: string | null; channelIds: string[] }[]) {
  const supabase = await db();
  const ids = [...groupIds, ...columns.flatMap((c) => [...c.channelIds, ...(c.groupId ? [c.groupId] : [])])];
  if (!ids.every((id) => UUID.test(id))) throw new Error("Invalid id");
  await Promise.all([
    ...groupIds.map(async (id, position) => check(await supabase.from("zeitfenster_groups").update({ position }).eq("id", id))),
    ...columns.flatMap((column) =>
      column.channelIds.map(async (id, position) =>
        check(await supabase.from("zeitfenster_channels").update({ group_id: column.groupId, position }).eq("id", id)),
      ),
    ),
  ]);
}
