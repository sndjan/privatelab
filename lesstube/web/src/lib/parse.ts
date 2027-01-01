import type { Video } from "./types.ts";

const ID = /^[\w-]{11}$/;

// The video id from a YouTube link, or a bare id.
export function videoId(input: string): string | null {
  const text = input.trim();
  if (ID.test(text)) return text;
  return text.match(/(?:[?&]v=|youtu\.be\/|\/live\/|\/embed\/|\/shorts\/)([\w-]{11})(?![\w-])/)?.[1] ?? null;
}

// Every video linked in a text, each once, in order.
export function videoIds(text: string): string[] {
  const found = text.matchAll(/(?:youtube(?:-nocookie)?\.com\/(?:watch\?[^\s"'<>]*?v=|live\/|embed\/|shorts\/)|youtu\.be\/)([\w-]{11})(?![\w-])/g);
  const ids = [...found].map((m) => m[1]);
  for (const line of text.split(/\r?\n/)) if (/^[\w-]{11}$/.test(line.trim()) && /[\d_A-Z-]/.test(line)) ids.push(line.trim());
  return [...new Set(ids)];
}

export function playlistId(text: string): string | null {
  return text.match(/youtube\.com\/playlist\?[^\s]*?list=([\w-]{2,60})/)?.[1] ?? null;
}

export type ChannelRef = { id: string } | { handle: string };

// A channel as typed or shared: @handle, a channel link or a UC… id.
export function channelRef(input: string): ChannelRef | null {
  const text = input.trim();
  const id = text.match(/(?:^|\/channel\/)(UC[\w-]{22})(?:$|[/?#\s])/)?.[1];
  if (id) return { id };
  const handle = text.match(/(?:^|youtube\.com\/)@([\p{L}\p{N}_.·-]{2,100})(?:$|[/?#\s])/u)?.[1];
  return handle ? { handle: `@${handle}` } : null;
}

// "PT1H2M3S" → 3723.
export function parseDuration(iso: string): number {
  const match = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso ?? "");
  if (!match) return 0;
  const [, d, h, m, s] = match.map((part) => Number(part) || 0);
  return d * 86400 + h * 3600 + m * 60 + s;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
export const unescapeXml = (text: string) =>
  text.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (all, dec, hex, name) =>
    dec ? String.fromCodePoint(Number(dec)) : hex ? String.fromCodePoint(parseInt(hex, 16)) : (ENTITIES[name] ?? all),
  );

// The videos of a channel or playlist feed, without Shorts.
export function parseFeed(xml: string): { title: string; videos: Video[] } {
  const [head, ...entries] = xml.split("<entry>");
  const tag = (text: string, name: string) => unescapeXml(text.match(new RegExp(`<${name}>([^<]*)</${name}>`))?.[1] ?? "").trim();
  const videos: Video[] = [];
  for (const entry of entries) {
    const id = tag(entry, "yt:videoId");
    if (!ID.test(id) || /href="[^"]*\/shorts\//.test(entry)) continue;
    videos.push({
      id,
      title: tag(entry, "title"),
      channel: tag(entry, "name"),
      channelId: tag(entry, "yt:channelId") || undefined,
      at: Date.parse(tag(entry, "published")) || undefined,
    });
  }
  return { title: tag(head, "name") || tag(head, "title"), videos };
}

// Id, name and picture from a channel's page (used without an API key).
export function parseChannelPage(html: string): { id: string; title: string; avatar?: string } | null {
  const id =
    html.match(/<link rel="canonical" href="https:\/\/www\.youtube\.com\/channel\/(UC[\w-]{22})"/)?.[1] ??
    html.match(/"externalId":"(UC[\w-]{22})"/)?.[1];
  if (!id) return null;
  const meta = (name: string) => html.match(new RegExp(`<meta property="og:${name}" content="([^"]*)"`))?.[1];
  const avatar = meta("image");
  return { id, title: unescapeXml(meta("title") ?? "") || id, avatar: avatar && safePicture(avatar) ? avatar : undefined };
}

export const safePicture = (url: string) => /^https:\/\/[\w.-]+\.(ggpht|googleusercontent|ytimg)\.com\//.test(url);
