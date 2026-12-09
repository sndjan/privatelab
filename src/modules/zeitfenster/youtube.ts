// Server only. The YouTube Data API v3 calls of the Zeitfenster, with the
// key YOUTUBE_API_KEY. One call costs 1 unit of the free 10,000 a day; a
// channel sync takes 2 (its newest videos and their details).

const API = "https://www.googleapis.com/youtube/v3";

export class YoutubeError extends Error {}

function key() {
  const value = process.env.YOUTUBE_API_KEY;
  if (!value) throw new YoutubeError("YOUTUBE_API_KEY fehlt auf dem Server.");
  return value;
}

async function get<T>(path: string, params: Record<string, string>): Promise<T> {
  const query = new URLSearchParams({ ...params, key: key() });
  const response = await fetch(`${API}/${path}?${query}`, { cache: "no-store" });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
    throw new YoutubeError(`YouTube: ${body?.error?.message ?? response.status}`);
  }
  return response.json() as Promise<T>;
}

// "PT1H2M3S" → 3723.
export function parseDuration(iso: string) {
  const match = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso ?? "");
  if (!match) return 0;
  const [, d, h, m, s] = match.map((part) => Number(part) || 0);
  return d * 86400 + h * 3600 + m * 60 + s;
}

// A channel as typed: @handle, a youtube.com/@handle or /channel/UC… link, or a UC… id.
export function channelQuery(input: string): { forHandle: string } | { id: string } | null {
  const text = input.trim();
  const id = text.match(/(?:^|\/channel\/)(UC[\w-]{22})(?:$|[/?#])/)?.[1];
  if (id) return { id };
  const handle = text.match(/(?:^|youtube\.com\/)@([\w.-]{3,100})(?:$|[/?#])/)?.[1];
  if (handle) return { forHandle: `@${handle}` };
  return null;
}

type ChannelResponse = {
  items?: {
    id: string;
    snippet: { title: string; customUrl?: string; thumbnails?: Record<string, { url: string } | undefined> };
    contentDetails: { relatedPlaylists: { uploads: string } };
  }[];
};

// The profile picture, if it is on one of YouTube's image hosts.
function picture(thumbnails: Record<string, { url: string } | undefined> | undefined) {
  const url = (thumbnails?.medium ?? thumbnails?.default)?.url ?? null;
  return url && /^https:\/\/[A-Za-z0-9.-]+\.(ggpht|googleusercontent|ytimg)\.com\//.test(url) && url.length <= 500 ? url : null;
}

export async function findChannel(query: { forHandle: string } | { id: string }) {
  const data = await get<ChannelResponse>("channels", { part: "snippet,contentDetails", ...query });
  const item = data.items?.[0];
  if (!item) return null;
  return {
    youtubeId: item.id,
    title: item.snippet.title,
    handle: item.snippet.customUrl ?? ("forHandle" in query ? query.forHandle : null),
    uploads: item.contentDetails.relatedPlaylists.uploads,
    thumbnail: picture(item.snippet.thumbnails),
  };
}

// Profile pictures of channels (UC… ids), 50 per call: id → URL.
export async function channelThumbnails(ids: string[]) {
  const result = new Map<string, string>();
  for (let i = 0; i < ids.length; i += 50) {
    const data = await get<ChannelResponse>("channels", { part: "snippet", id: ids.slice(i, i + 50).join(","), maxResults: "50" });
    for (const item of data.items ?? []) {
      const url = picture(item.snippet.thumbnails);
      if (url) result.set(item.id, url);
    }
  }
  return result;
}

type PlaylistResponse = { items?: { contentDetails: { videoId: string } }[] };

// The ids of a playlist's newest videos (one call), newest first.
export async function playlistVideoIds(playlist: string, count: number) {
  const data = await get<PlaylistResponse>("playlistItems", { part: "contentDetails", playlistId: playlist, maxResults: String(count) });
  return (data.items ?? []).map((item) => item.contentDetails.videoId);
}

// The channel's playlist of long videos (without Shorts and live streams):
// "UULF" + the channel id without "UC". It isn't documented, so the sync
// falls back to the full uploads list ("UU…") if it is refused.
export function longVideosPlaylist(uploads: string) {
  return uploads.startsWith("UU") ? `UULF${uploads.slice(2)}` : uploads;
}

export async function channelVideoIds(uploads: string, count: number) {
  try {
    return await playlistVideoIds(longVideosPlaylist(uploads), count);
  } catch (error) {
    if (!(error instanceof YoutubeError) || error.message.includes("YOUTUBE_API_KEY")) throw error;
    return playlistVideoIds(uploads, count);
  }
}

type VideosResponse = {
  items?: {
    id: string;
    snippet: { title: string; channelTitle: string; publishedAt: string; liveBroadcastContent: string };
    contentDetails: { duration: string };
    status: { embeddable: boolean };
  }[];
};

export type VideoInfo = {
  youtubeId: string;
  title: string;
  channelTitle: string;
  durationS: number;
  publishedAt: string;
  // Can be played in the embedded player: embedding allowed, not live.
  playable: boolean;
};

// Details of up to any number of videos, 50 per call.
export async function videoDetails(ids: string[]): Promise<VideoInfo[]> {
  const result: VideoInfo[] = [];
  for (let i = 0; i < ids.length; i += 50) {
    const data = await get<VideosResponse>("videos", { part: "snippet,contentDetails,status", id: ids.slice(i, i + 50).join(",") });
    for (const item of data.items ?? []) {
      const durationS = parseDuration(item.contentDetails.duration);
      result.push({
        youtubeId: item.id,
        title: item.snippet.title,
        channelTitle: item.snippet.channelTitle,
        durationS,
        publishedAt: item.snippet.publishedAt,
        playable: item.status.embeddable !== false && item.snippet.liveBroadcastContent === "none" && durationS > 0,
      });
    }
  }
  return result;
}
