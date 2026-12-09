// Server only. The YouTube Data API v3 calls of the Zeitfenster, with the
// key YOUTUBE_API_KEY. One call costs 1 unit of the free 10,000 a day; a
// channel with 500 videos takes about 20 to load the first time.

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
  items?: { id: string; snippet: { title: string; customUrl?: string }; contentDetails: { relatedPlaylists: { uploads: string } } }[];
};

export async function findChannel(query: { forHandle: string } | { id: string }) {
  const data = await get<ChannelResponse>("channels", { part: "snippet,contentDetails", ...query });
  const item = data.items?.[0];
  if (!item) return null;
  return {
    youtubeId: item.id,
    title: item.snippet.title,
    handle: item.snippet.customUrl ?? ("forHandle" in query ? query.forHandle : null),
    uploads: item.contentDetails.relatedPlaylists.uploads,
  };
}

type PlaylistResponse = { nextPageToken?: string; items?: { contentDetails: { videoId: string } }[] };

// Video ids of a playlist, newest first. Stops at the first page whose
// videos are all known already (a later sync only looks for new ones), or
// after maxPages pages of 50.
export async function playlistVideoIds(playlist: string, known: Set<string>, maxPages = 40) {
  const ids: string[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < maxPages; page++) {
    const data = await get<PlaylistResponse>("playlistItems", {
      part: "contentDetails",
      playlistId: playlist,
      maxResults: "50",
      ...(pageToken ? { pageToken } : {}),
    });
    const pageIds = (data.items ?? []).map((item) => item.contentDetails.videoId);
    const fresh = pageIds.filter((id) => !known.has(id));
    ids.push(...fresh);
    if (fresh.length === 0 || !data.nextPageToken) break;
    pageToken = data.nextPageToken;
  }
  return ids;
}

// The channel's playlist of long videos (without Shorts and live streams):
// "UULF" + the channel id without "UC". It isn't documented, so the sync
// falls back to the full uploads list ("UU…") if it is refused.
export function longVideosPlaylist(uploads: string) {
  return uploads.startsWith("UU") ? `UULF${uploads.slice(2)}` : uploads;
}

export async function channelVideoIds(uploads: string, known: Set<string>) {
  try {
    return await playlistVideoIds(longVideosPlaylist(uploads), known);
  } catch (error) {
    if (!(error instanceof YoutubeError) || error.message.includes("YOUTUBE_API_KEY")) throw error;
    return playlistVideoIds(uploads, known);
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
