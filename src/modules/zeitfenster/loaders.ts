// Server only. What the browser cache loads for the Zeitfenster (see
// src/lib/query/data.ts).
import type { Loader } from "@/lib/query/loaders";
import { createClient } from "@/lib/supabase/server";

export type Channel = {
  id: string;
  title: string;
  handle: string | null;
  thumbnail: string | null;
  favorite: boolean;
  enabled: boolean;
  groupId: string | null;
  syncedAt: string | null;
  videoCount: number;
};

export type Video = {
  id: string;
  youtubeId: string;
  title: string;
  channelTitle: string;
  channelId: string | null;
  durationS: number;
  publishedAt: string | null;
  seen: boolean;
};

export type Group = { id: string; name: string };

// Groups and channels in their saved order.
export type ZeitfensterState = { groups: Group[]; channels: Channel[]; videos: Video[]; hasKey: boolean };

export const zeitfensterLoaders = {
  state: async (): Promise<ZeitfensterState> => {
    const supabase = await createClient();
    const [{ data: groupRows }, { data: channelRows }, { data: videoRows }] = await Promise.all([
      supabase.from("zeitfenster_groups").select("id, name").order("position").order("created_at"),
      supabase
        .from("zeitfenster_channels")
        .select("id, title, handle, thumbnail, favorite, enabled, group_id, synced_at")
        .order("position")
        .order("created_at"),
      supabase
        .from("zeitfenster_videos")
        .select("id, youtube_id, title, channel_title, channel_id, duration_s, published_at, seen_at")
        .order("published_at", { ascending: false, nullsFirst: false })
        .order("created_at", { ascending: false })
        .limit(5000),
    ]);
    const videos: Video[] = (videoRows ?? []).map((row) => ({
      id: row.id,
      youtubeId: row.youtube_id,
      title: row.title,
      channelTitle: row.channel_title,
      channelId: row.channel_id,
      durationS: row.duration_s,
      publishedAt: row.published_at,
      seen: row.seen_at !== null,
    }));
    const channels: Channel[] = (channelRows ?? []).map((row) => ({
      id: row.id,
      title: row.title,
      handle: row.handle,
      thumbnail: row.thumbnail,
      favorite: row.favorite,
      enabled: row.enabled,
      groupId: row.group_id,
      syncedAt: row.synced_at,
      videoCount: videos.filter((video) => video.channelId === row.id).length,
    }));
    const groups: Group[] = (groupRows ?? []).map((row) => ({ id: row.id, name: row.name }));
    return { groups, channels, videos, hasKey: Boolean(process.env.YOUTUBE_API_KEY) };
  },
} satisfies Record<string, Loader>;
