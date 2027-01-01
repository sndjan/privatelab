import { TOPICS } from "./defaults.ts";
import { type ChannelRef, channelRef, playlistId, videoIds } from "./lib/parse.ts";
import { addVideos, changed, library, play, saveLater, setSub, tidy, toast, ui, upsertChannel, videos } from "./store.ts";
import { channelInfos, channelVideos, details, findChannel, OFFLINE, oembed, playlistVideos, search, YoutubeError } from "./youtube.ts";

const HOUR = 3_600_000;
const PER_TOPIC = 150;

async function pool<T>(items: T[], size: number, work: (item: T) => Promise<void>) {
  const queue = [...items];
  await Promise.all(
    Array.from({ length: Math.min(size, queue.length) }, async () => {
      for (let item = queue.shift(); item !== undefined; item = queue.shift()) await work(item);
    }),
  );
}

let again = false;
let againForce = false;

// Brings everything up to date: new channels of topics, the channels' newest
// videos, the topic searches and the titles of saved videos. A second call
// while it runs makes it run once more.
export async function sync(force = false): Promise<void> {
  if (ui.sync.running) {
    again = true;
    againForce ||= force;
    return;
  }
  ui.sync = { running: true, done: 0, total: 0, problem: null };
  changed();
  let key = library.settings.apiKey;
  const note = (error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    // A used-up or wrong key: go on with the public feeds.
    if (error instanceof YoutubeError && error.key) key = "";
    ui.sync.problem ??= message;
    return message === OFFLINE;
  };
  const step = (total = 0) => {
    if (total) ui.sync.total += total;
    else ui.sync.done++;
    changed();
  };
  let offline = false;

  try {
    // Channels of topics that are on and haven't been looked up.
    const wanted = library.topics.filter((t) => t.on).flatMap((topic) => topic.pending.map((handle) => ({ topic, handle })));
    step(wanted.length || 0);
    await pool(wanted, 4, async ({ topic, handle }) => {
      if (offline) return;
      try {
        const ref = channelRef(handle);
        const info = ref && (await findChannel(key, ref));
        if (info) upsertChannel(info, { topic: topic.id });
        topic.pending = topic.pending.filter((h) => h !== handle);
      } catch (error) {
        offline = note(error) || offline;
      }
      step();
      changed("library");
    });

    // New videos of every channel in use.
    const on = new Set(library.topics.filter((t) => t.on).map((t) => t.id));
    const due = library.channels.filter((c) => {
      const used = c.sub || c.topics.some((t) => on.has(t));
      const age = Date.now() - (c.syncedAt ?? 0);
      return used && age > (force ? 2 * 60_000 : c.sub ? HOUR : 6 * HOUR);
    });
    step(due.length || 0);
    const unknown = new Set<string>();
    await pool(due, 6, async (channel) => {
      if (offline) return;
      for (let attempt = 0; attempt < 2; attempt++) {
        const withKey = key;
        try {
          const result = await channelVideos(withKey, channel.id);
          addVideos(result.videos);
          for (const id of result.ids) if (!videos[id]?.title) unknown.add(id);
          // Keep what it had, as a feed only knows the newest 15.
          channel.videos = [...new Set([...result.ids, ...channel.videos])].slice(0, 60);
          channel.syncedAt = Date.now();
          break;
        } catch (error) {
          offline = note(error) || offline;
          if (!withKey || key) break;
        }
      }
      step();
      changed("library", "videos");
    });
    if (key && unknown.size && !offline) addVideos(await details(key, [...unknown]).catch((error) => (note(error), [])));
    // Without details (quota gone in between) an entry has no title; drop it.
    for (const channel of due) channel.videos = channel.videos.filter((id) => videos[id]?.title);

    // Pictures and names of imported channels.
    const bare = library.channels.filter((c) => !c.avatar).map((c) => c.id);
    if (key && bare.length && !offline) for (const info of await channelInfos(key, bare).catch((error) => (note(error), []))) upsertChannel(info);

    // The topic searches, twice a day, each time in another order.
    for (const topic of library.topics) {
      if (!key || offline || !topic.on || !topic.query.trim() || Date.now() - (topic.searchedAt ?? 0) < (force ? HOUR : 12 * HOUR)) continue;
      try {
        const order = ["relevance", "viewCount", "date"][Math.floor(Date.now() / (12 * HOUR)) % 3];
        const lang = library.settings.lang;
        const found = [...(await search(key, topic.query, { lang, order, length: "medium" })), ...(await search(key, topic.query, { lang, order, length: "long" }))];
        addVideos(found);
        addVideos(await details(key, found.filter((v) => !videos[v.id]?.dur).map((v) => v.id)));
        topic.found = [...new Set([...found.map((v) => v.id), ...topic.found])].slice(0, PER_TOPIC);
        topic.searchedAt = Date.now();
      } catch (error) {
        offline = note(error) || offline;
      }
      changed("library", "videos");
    }

    await nameLater();
    tidy();
  } catch (error) {
    note(error);
  }
  ui.sync.running = false;
  changed("library", "videos");
  if (again) {
    const forceNext = againForce;
    again = againForce = false;
    return sync(forceNext);
  }

  // Titles of saved links (imports come as bare ids).
  async function nameLater() {
    const ids = library.later.map((l) => l.id).filter((id) => !videos[id]?.title && !videos[id]?.dead);
    if (!ids.length || offline) return;
    step(ids.length);
    let rest = ids;
    while (key && rest.length) {
      try {
        addVideos(await details(key, rest.slice(0, 50)));
        ui.sync.done += Math.min(50, rest.length);
        rest = rest.slice(50);
        changed("videos");
      } catch (error) {
        if (note(error) || key) return;
      }
    }
    await pool(rest, 5, async (id) => {
      if (offline) return;
      try {
        const info = await oembed(id);
        if (info) addVideos([info]);
      } catch (error) {
        offline = note(error) || offline;
      }
      step();
      changed("videos");
    });
  }
}

export async function addChannel(ref: ChannelRef, patch: { sub?: boolean; topic?: string } = { sub: true }) {
  const info = await findChannel(library.settings.apiKey, ref).catch((error: unknown) => {
    // A bad key must not block adding a channel.
    if (error instanceof YoutubeError && error.key) return findChannel("", ref);
    throw error;
  });
  if (!info) throw new YoutubeError("Diesen Kanal gibt es nicht.");
  const channel = upsertChannel(info, patch);
  void sync();
  return channel;
}

// Subscribes to the channel of a video, which may not be known yet.
export async function subscribeTo(videoId: string) {
  const video = videos[videoId];
  const id = video?.channelId;
  if (!id) {
    // Known by its @name only: look the channel up first.
    if (!video?.handle) return toast("Der Kanal ist noch nicht bekannt.");
    try {
      const channel = await addChannel({ handle: video.handle });
      video.channelId = channel.id;
      changed("videos");
      toast(`${channel.title} abonniert`);
    } catch (error) {
      toast(error instanceof Error ? error.message : String(error));
    }
    return;
  }
  upsertChannel({ id, title: video.channel });
  setSub(id, true);
  void sync();
}

// Everything in a pasted or shared text: a playlist, videos or a channel.
export async function take(text: string): Promise<string> {
  const list = playlistId(text);
  if (list) {
    const result = await playlistVideos(library.settings.apiKey, list);
    addVideos(result.videos);
    const added = saveLater(result.ids.map((id) => ({ id })));
    void sync();
    return `${added} neu in „Später ansehen“`;
  }
  const ids = videoIds(text);
  if (ids.length) {
    const added = saveLater(ids.map((id) => ({ id })));
    void sync();
    return added === 0 ? "Schon in „Später ansehen“" : added === 1 ? "In „Später ansehen“ gespeichert" : `${added} neu in „Später ansehen“`;
  }
  const ref = text.split(/\s+/).map(channelRef).find((r) => r !== null);
  if (ref) return `${(await addChannel(ref)).title} abonniert`;
  throw new YoutubeError("Darin ist kein YouTube-Link.");
}

// Text shared to LessTube, or a YouTube link opened with it.
export async function receive(text: string, playNow: boolean) {
  const [id] = videoIds(text);
  if (playNow && id) {
    videos[id] ??= { id, title: "", channel: "" };
    play(id, "other");
    await oembed(id)
      .then((info) => info && addVideos([info]))
      .catch(() => {});
    return changed("videos");
  }
  await take(text).then(
    (message) => toast(message),
    (error: unknown) => toast(error instanceof Error ? error.message : String(error)),
  );
}

export const unusedTopics = () => TOPICS.filter((t) => !library.topics.some((have) => have.id === t.id));
