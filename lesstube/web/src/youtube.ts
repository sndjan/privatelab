import { native } from "./bridge.ts";
import { type ChannelRef, channelRef, parseChannelPage, parseDuration, parseFeed, safePicture, unescapeXml } from "./lib/parse.ts";
import type { Settings, Video } from "./lib/types.ts";

// Everything that is read from YouTube. With an API key the official Data API
// is used; without one the public feeds, the channel page and oEmbed.

const API = "https://www.googleapis.com/youtube/v3";
const WEB = "https://www.youtube.com";

export class YoutubeError extends Error {
  // What to fall back from: the key is wrong or its daily quota is used up.
  key: boolean;
  constructor(message: string, key = false) {
    super(message);
    this.key = key;
  }
}
export const OFFLINE = "Keine Verbindung zu YouTube.";

async function api<T>(key: string, path: string, params: Record<string, string>): Promise<T> {
  const { status, body } = await native.fetch(`${API}/${path}?${new URLSearchParams(params)}`, key);
  if (status === 200) return JSON.parse(body) as T;
  if (status === 0) throw new YoutubeError(OFFLINE);
  let reason = "";
  try {
    reason = (JSON.parse(body) as { error: { message: string } }).error.message.replace(/<[^>]+>/g, "");
  } catch {
    /* not JSON */
  }
  throw new YoutubeError(reason || `YouTube antwortet mit ${status}.`, status === 400 || status === 403 || status === 429);
}

type Thumbs = Record<string, { url: string } | undefined>;
const picture = (thumbs?: Thumbs) => {
  const url = (thumbs?.medium ?? thumbs?.default)?.url;
  return url && safePicture(url) ? url : undefined;
};

export type ChannelInfo = { id: string; title: string; avatar?: string };
type ChannelItems = { items?: { id: string; snippet: { title: string; thumbnails?: Thumbs } }[] };

export async function findChannel(key: string, ref: ChannelRef): Promise<ChannelInfo | null> {
  if (key) {
    const data = await api<ChannelItems>(key, "channels", { part: "snippet", ...("id" in ref ? { id: ref.id } : { forHandle: ref.handle }) });
    const item = data.items?.[0];
    return item ? { id: item.id, title: item.snippet.title, avatar: picture(item.snippet.thumbnails) } : null;
  }
  const { status, body } = await native.fetch(`${WEB}/${"id" in ref ? `channel/${ref.id}` : encodeURI(ref.handle)}`);
  if (status === 0) throw new YoutubeError(OFFLINE);
  if (status === 404) return null;
  const found = parseChannelPage(body);
  if (!found) throw new YoutubeError("YouTube hat den Kanal nicht herausgegeben. Versuch es später nochmal.");
  return found;
}

// Names and pictures of many channels, 50 per call (API only).
export async function channelInfos(key: string, ids: string[]): Promise<ChannelInfo[]> {
  const result: ChannelInfo[] = [];
  for (let i = 0; i < ids.length; i += 50) {
    const data = await api<ChannelItems>(key, "channels", { part: "snippet", id: ids.slice(i, i + 50).join(","), maxResults: "50" });
    for (const item of data.items ?? []) result.push({ id: item.id, title: item.snippet.title, avatar: picture(item.snippet.thumbnails) });
  }
  return result;
}

async function feed(param: string): Promise<Video[] | null> {
  // YouTube's feeds fail now and then and work on the next try.
  for (let attempt = 0; attempt < 2; attempt++) {
    const { status, body } = await native.fetch(`${WEB}/feeds/videos.xml?${param}`);
    if (status === 0) throw new YoutubeError(OFFLINE);
    if (status === 200) return parseFeed(body).videos;
    await new Promise((resolve) => setTimeout(resolve, 600));
  }
  return null;
}

type PlaylistItems = { nextPageToken?: string; items?: { contentDetails: { videoId: string } }[] };

async function playlistPage(key: string, playlist: string, max: number) {
  const ids: string[] = [];
  let pageToken: string | undefined;
  do {
    const data: PlaylistItems = await api(key, "playlistItems", { part: "contentDetails", playlistId: playlist, maxResults: String(Math.min(50, max)), ...(pageToken && { pageToken }) });
    ids.push(...(data.items ?? []).map((item) => item.contentDetails.videoId));
    pageToken = data.nextPageToken;
  } while (pageToken && ids.length < max);
  return ids;
}

// A channel's newest videos without Shorts. "UULF" + the id is its list of
// long videos; it isn't documented, so the full list is the second choice.
// With a key only the ids come back, details follow in `details`.
export async function channelVideos(key: string, channelId: string): Promise<{ ids: string[]; videos: Video[] }> {
  const rest = channelId.slice(2);
  if (key) {
    try {
      return { ids: await playlistPage(key, `UULF${rest}`, 25), videos: [] };
    } catch (error) {
      if (!(error instanceof YoutubeError) || error.key || error.message === OFFLINE) throw error;
      return { ids: await playlistPage(key, `UU${rest}`, 25), videos: [] };
    }
  }
  const videos = (await feed(`playlist_id=UULF${rest}`)) ?? (await feed(`channel_id=${channelId}`));
  if (!videos) throw new YoutubeError("YouTube liefert gerade keine Liste für diesen Kanal.");
  return { ids: videos.map((v) => v.id), videos };
}

// A public or unlisted playlist: all of it with a key, else its first 15.
export async function playlistVideos(key: string, playlist: string): Promise<{ ids: string[]; videos: Video[] }> {
  if (key) return { ids: await playlistPage(key, playlist, 2000), videos: [] };
  const videos = await feed(`playlist_id=${playlist}`);
  if (!videos) throw new YoutubeError("Die Playlist ist privat oder leer.");
  return { ids: videos.map((v) => v.id), videos };
}

type VideoItems = {
  items?: {
    id: string;
    snippet: { title: string; channelTitle: string; channelId: string; publishedAt: string; liveBroadcastContent: string };
    contentDetails: { duration: string };
    status: { embeddable: boolean };
  }[];
};

// Title, length and so on, 50 per call (API only). Ids YouTube leaves out
// are private or deleted.
export async function details(key: string, ids: string[]): Promise<Video[]> {
  const result: Video[] = [];
  for (let i = 0; i < ids.length; i += 50) {
    const part = ids.slice(i, i + 50);
    const data = await api<VideoItems>(key, "videos", { part: "snippet,contentDetails,status", id: part.join(",") });
    const items = new Map((data.items ?? []).map((item) => [item.id, item]));
    for (const id of part) {
      const item = items.get(id);
      if (!item) {
        result.push({ id, title: "", channel: "", dead: true });
        continue;
      }
      const dur = parseDuration(item.contentDetails.duration);
      result.push({
        id,
        title: item.snippet.title,
        channel: item.snippet.channelTitle,
        channelId: item.snippet.channelId,
        dur: dur || undefined,
        at: Date.parse(item.snippet.publishedAt) || undefined,
        dead: item.status.embeddable === false || item.snippet.liveBroadcastContent === "upcoming",
      });
    }
  }
  return result;
}

// Title and channel of one video without a key. Null: try again later.
export async function oembed(id: string): Promise<Video | null> {
  const { status, body } = await native.fetch(`${WEB}/oembed?format=json&url=${encodeURIComponent(`${WEB}/watch?v=${id}`)}`);
  if (status === 0) throw new YoutubeError(OFFLINE);
  // 401/403: private or not embeddable, 404/400: gone.
  if ([400, 401, 403, 404].includes(status)) return { id, title: "", channel: "", dead: true };
  if (status !== 200) return null;
  const data = JSON.parse(body) as { title: string; author_name: string; author_url?: string };
  const ref = channelRef(data.author_url ?? "");
  return { id, title: data.title, channel: data.author_name, ...(ref && ("id" in ref ? { channelId: ref.id } : { handle: ref.handle })) };
}

type SearchItems = { items?: { id: { videoId?: string }; snippet: { title: string; channelTitle: string; channelId: string; publishedAt: string } }[] };

// YouTube's search for videos of at least 4 minutes (so no Shorts). It has a
// limit of its own: 100 calls a day.
export async function search(key: string, query: string, options: { lang?: Settings["lang"]; order?: string; length?: "medium" | "long"; max?: number } = {}) {
  const data = await api<SearchItems>(key, "search", {
    part: "snippet",
    type: "video",
    q: query,
    maxResults: String(options.max ?? 50),
    order: options.order ?? "relevance",
    videoEmbeddable: "true",
    safeSearch: "moderate",
    ...(options.length && { videoDuration: options.length }),
    ...(options.lang && options.lang !== "any" && { relevanceLanguage: options.lang }),
  });
  return (data.items ?? []).flatMap((item): Video[] =>
    item.id.videoId
      ? [{ id: item.id.videoId, title: unescapeXml(item.snippet.title), channel: unescapeXml(item.snippet.channelTitle), channelId: item.snippet.channelId, at: Date.parse(item.snippet.publishedAt) || undefined }]
      : [],
  );
}
