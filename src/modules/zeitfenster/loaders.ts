// Server only. What the browser cache loads for the Zeitfenster (see
// src/lib/query/data.ts).
import type { Loader } from "@/lib/query/loaders";
import { createClient } from "@/lib/supabase/server";
import type { Pending } from "./pro-actions";
import { parseRules, type Rules, type SessionRow } from "./rules";

export type Channel = {
  id: string;
  title: string;
  handle: string | null;
  thumbnail: string | null;
  favorite: boolean;
  enabled: boolean;
  groupId: string | null;
  // Shorter videos are left out (Pro).
  minDurationS: number;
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

// days: the weekdays it shows, bit 0 = Monday (Pro).
export type Group = { id: string; name: string; days: number };

export type Preset = { id: string; name: string; minutes: number; groupIds: string[] };
export type Watch = { channelId: string | null; channelTitle: string; groupName: string | null; seconds: number; watchedAt: string };

export type ProState = {
  pro: boolean;
  rules: Rules;
  // A loosening change that waits for the delay lock, and from when it applies.
  pending: Pending | null;
  pendingAt: string | null;
};

// Groups and channels in their saved order; sessions and watches of the
// last 62 days, newest first.
export type ZeitfensterState = {
  groups: Group[];
  channels: Channel[];
  videos: Video[];
  hasKey: boolean;
  settings: ProState;
  presets: Preset[];
  sessions: SessionRow[];
  watches: Watch[];
};

export const zeitfensterLoaders = {
  state: async (): Promise<ZeitfensterState> => {
    const supabase = await createClient();
    const since = new Date(Date.now() - 62 * 24 * 3600 * 1000).toISOString();
    const [
      { data: groupRows },
      { data: channelRows },
      { data: videoRows },
      { data: settingsRow },
      { data: presetRows },
      { data: sessionRows },
      { data: watchRows },
    ] = await Promise.all([
      supabase.from("zeitfenster_groups").select("id, name, days").order("position").order("created_at"),
      supabase
        .from("zeitfenster_channels")
        .select("id, title, handle, thumbnail, favorite, enabled, group_id, min_duration_s, synced_at")
        .order("position")
        .order("created_at"),
      supabase
        .from("zeitfenster_videos")
        .select("id, youtube_id, title, channel_title, channel_id, duration_s, published_at, seen_at")
        .order("published_at", { ascending: false, nullsFirst: false })
        .order("created_at", { ascending: false })
        .limit(5000),
      supabase.from("zeitfenster_settings").select("pro, rules, pending, pending_at").maybeSingle(),
      supabase.from("zeitfenster_presets").select("id, name, minutes, group_ids").order("position").order("created_at"),
      supabase
        .from("zeitfenster_sessions")
        .select("id, started_at, total_s, ended_at, group_ids, device")
        .gte("started_at", since)
        .order("started_at", { ascending: false })
        .limit(2000),
      supabase
        .from("zeitfenster_watches")
        .select("channel_id, channel_title, group_name, seconds, watched_at")
        .gte("watched_at", since)
        .order("watched_at", { ascending: false })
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
      minDurationS: row.min_duration_s,
      syncedAt: row.synced_at,
      videoCount: videos.filter((video) => video.channelId === row.id).length,
    }));
    const groups: Group[] = (groupRows ?? []).map((row) => ({ id: row.id, name: row.name, days: row.days }));
    const settings: ProState = {
      pro: settingsRow?.pro ?? false,
      rules: parseRules(settingsRow?.rules),
      pending: (settingsRow?.pending as Pending | null) ?? null,
      pendingAt: settingsRow?.pending_at ?? null,
    };
    const presets: Preset[] = (presetRows ?? []).map((row) => ({
      id: row.id,
      name: row.name,
      minutes: row.minutes,
      groupIds: row.group_ids,
    }));
    const sessions: SessionRow[] = (sessionRows ?? []).map((row) => ({
      id: row.id,
      startedAt: row.started_at,
      totalS: row.total_s,
      endedAt: row.ended_at,
      groupIds: row.group_ids,
      device: row.device,
    }));
    const watches: Watch[] = (watchRows ?? []).map((row) => ({
      channelId: row.channel_id,
      channelTitle: row.channel_title,
      groupName: row.group_name,
      seconds: row.seconds,
      watchedAt: row.watched_at,
    }));
    return { groups, channels, videos, settings, presets, sessions, watches, hasKey: Boolean(process.env.YOUTUBE_API_KEY) };
  },
} satisfies Record<string, Loader>;
