import { useEffect, useReducer } from "preact/hooks";
import { native } from "./bridge.ts";
import { emptyLibrary } from "./defaults.ts";
import { mix } from "./lib/mix.ts";
import type { Channel, History, Library, Progress, Source, Topic, Video, Watch } from "./lib/types.ts";

// All data lives on the phone in three files. They are kept here as plain
// objects; `changed` redraws and saves the ones that were touched.

export let library: Library = emptyLibrary();
export let videos: Record<string, Video> = {};
export let history: History = { progress: {}, watches: [] };

export type Page =
  | { kind: "settings" }
  | { kind: "import" }
  | { kind: "later" }
  | { kind: "topics" }
  | { kind: "topic"; id: string }
  | { kind: "channels" }
  | { kind: "channel"; id: string }
  | { kind: "search" }
  | { kind: "history" };
export type Tab = "home" | "subs" | "stats";
export type Playing = { id: string; src: Source; next: string[]; mini: boolean; start: number };

export const ui = {
  tab: "home" as Tab,
  pages: [] as Page[],
  playing: null as Playing | null,
  // The video whose menu is open.
  menu: null as { id: string; src: Source } | null,
  addChannel: false,
  toast: null as { text: string; undo?: () => void } | null,
  sync: { running: false, done: 0, total: 0, problem: null as string | null },
};

type Part = "library" | "videos" | "history";
const listeners = new Set<() => void>();
const dirty = new Set<Part>();
let saving: ReturnType<typeof setTimeout> | undefined;
let loaded = false;

export function changed(...parts: Part[]) {
  for (const part of parts) dirty.add(part);
  if (parts.length && !saving) saving = setTimeout(flush, 1500);
  for (const listener of [...listeners]) listener();
}

export function flush() {
  clearTimeout(saving);
  saving = undefined;
  // Never write before the files were read: that would empty them.
  if (!loaded) return;
  const data = { library, videos, history };
  for (const part of dirty) {
    dirty.delete(part);
    native.save(part, data[part]).catch(() => {
      dirty.add(part);
      toast("Speichern hat nicht geklappt.");
    });
  }
}

export function useStore() {
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    const listener = () => redraw(undefined as never);
    listeners.add(listener);
    return () => void listeners.delete(listener);
  }, []);
}

export async function loadAll() {
  const [l, v, h] = await Promise.all([native.load<Library>("library"), native.load<Record<string, Video>>("videos"), native.load<History>("history")]);
  const base = emptyLibrary();
  if (l) library = { ...base, ...l, settings: { ...base.settings, ...l.settings } };
  if (v) videos = v;
  if (h) history = h;
  loaded = true;
}

// A backup holds everything but the API key.
export const backup = () =>
  JSON.stringify({ lesstube: 1, library: { ...library, settings: { ...library.settings, apiKey: "" } }, videos, history });

export function restore(text: string) {
  const data = JSON.parse(text) as { lesstube?: number; library: Library; videos: typeof videos; history: History };
  if (data.lesstube !== 1 || !Array.isArray(data.library?.later) || !Array.isArray(data.library.channels) || !Array.isArray(data.history?.watches))
    throw new Error("Das ist keine LessTube-Sicherung.");
  const base = emptyLibrary();
  library = { ...base, ...data.library, settings: { ...base.settings, ...data.library.settings, apiKey: library.settings.apiKey } };
  videos = data.videos ?? {};
  history = { progress: data.history.progress ?? {}, watches: data.history.watches };
  home.order = [];
  changed("library", "videos", "history");
}

let toastTimer: ReturnType<typeof setTimeout> | undefined;
export function toast(text: string, undo?: () => void) {
  clearTimeout(toastTimer);
  ui.toast = { text, undo };
  toastTimer = setTimeout(() => {
    ui.toast = null;
    changed();
  }, undo ? 5000 : 3000);
  changed();
}

// ---- Reading ----

export const channelById = (id?: string) => (id ? library.channels.find((c) => c.id === id) : undefined);
export const isLater = (id: string) => library.later.some((l) => l.id === id);
export const isDone = (id: string) => history.progress[id]?.done === true;
const offered = (id: string) => videos[id] !== undefined && !videos[id].dead && !isDone(id) && !library.hidden.includes(id);

export function topicVideos(topic: Topic) {
  return [...new Set([...topic.found, ...library.channels.filter((c) => c.topics.includes(topic.id)).flatMap((c) => c.videos)])];
}

export const newest = (ids: string[]) => [...ids].sort((a, b) => (videos[b]?.at ?? 0) - (videos[a]?.at ?? 0));
export const subsFeed = () =>
  newest([...new Set(library.channels.filter((c) => c.sub).flatMap((c) => c.videos))]).filter((id) => videos[id] && !videos[id].dead && !library.hidden.includes(id));

// ---- The home feed ----

// "all", "later", "subs" or a topic id. The order stays until the next
// shuffle; videos that arrive meanwhile join at the end.
export const home = { chip: "all", order: [] as string[] };

function homeGroups() {
  const { settings, topics } = library;
  const one = (chip: string) => home.chip === chip;
  const all = one("all");
  const groups: { ids: string[]; weight: number }[] = [];
  const on = topics.filter((t) => (all ? t.on : one(t.id)));
  if (one("later") || (all && settings.homeLater)) groups.push({ ids: library.later.map((l) => l.id).filter(offered), weight: 5 });
  if (one("subs") || (all && settings.homeSubs)) groups.push({ ids: subsFeed().filter(offered), weight: 3 });
  // All topics together weigh as much as the saved videos.
  for (const topic of on) groups.push({ ids: topicVideos(topic).filter(offered), weight: 5 / on.length });
  return groups;
}

export function homeFeed() {
  const groups = homeGroups();
  const wanted = new Set(groups.flatMap((g) => g.ids));
  const kept = home.order.filter((id) => wanted.has(id));
  const known = new Set(kept);
  const fresh = groups.map((g) => ({ ...g, ids: g.ids.filter((id) => !known.has(id)) }));
  home.order = [...kept, ...mix(fresh, (id) => videos[id]?.channel)];
  return home.order;
}

export function reshuffle(chip = home.chip) {
  home.chip = chip;
  home.order = [];
  changed();
}

export function homeSource(id: string): Source {
  if (isLater(id)) return "later";
  if (library.topics.some((t) => (home.chip === "all" ? t.on : t.id === home.chip) && topicVideos(t).includes(id))) return "topic";
  return channelById(videos[id]?.channelId)?.sub ? "subs" : "other";
}

// ---- Changing ----

export function addVideos(list: Video[]) {
  for (const video of list) videos[video.id] = { ...videos[video.id], ...Object.fromEntries(Object.entries(video).filter(([, v]) => v !== undefined && v !== "")) } as Video;
}

// Saves videos to "Später ansehen"; returns how many are new.
export function saveLater(items: { id: string; added?: number }[]) {
  const have = new Set(library.later.map((l) => l.id));
  const fresh = items.filter((item) => !have.has(item.id) && have.add(item.id));
  for (const { id } of fresh) videos[id] ??= { id, title: "", channel: "" };
  library.later.push(...fresh.map((item) => ({ id: item.id, added: item.added ?? Date.now() })));
  changed("library", "videos");
  return fresh.length;
}

export function removeLater(id: string) {
  const before = library.later;
  library.later = before.filter((l) => l.id !== id);
  changed("library");
  toast("Aus „Später ansehen“ entfernt", () => {
    library.later = before;
    changed("library");
  });
}

export function setDone(id: string, done: boolean) {
  const before = history.progress[id];
  history.progress[id] = { pos: 0, dur: videos[id]?.dur ?? before?.dur ?? 0, at: Date.now(), done };
  changed("history");
  if (done)
    toast("Als gesehen markiert", () => {
      if (before) history.progress[id] = before;
      else delete history.progress[id];
      changed("history");
    });
}

export function hide(id: string) {
  library.hidden = [...library.hidden, id].slice(-3000);
  changed("library");
  toast("Wird nicht mehr vorgeschlagen", () => {
    library.hidden = library.hidden.filter((h) => h !== id);
    changed("library");
  });
}

export function upsertChannel(info: { id: string; title: string; avatar?: string }, patch: { sub?: boolean; topic?: string } = {}): Channel {
  let channel = channelById(info.id);
  if (!channel) {
    channel = { id: info.id, title: info.title, avatar: info.avatar, sub: false, topics: [], videos: [] };
    library.channels.push(channel);
  }
  channel.avatar = info.avatar ?? channel.avatar;
  if (info.title && info.title !== info.id) channel.title = info.title;
  if (patch.sub !== undefined) channel.sub = patch.sub;
  if (patch.topic && !channel.topics.includes(patch.topic)) channel.topics.push(patch.topic);
  changed("library");
  return channel;
}

export function setSub(id: string, sub: boolean) {
  const channel = channelById(id);
  if (!channel) return;
  channel.sub = sub;
  changed("library");
  toast(sub ? `${channel.title} abonniert` : `${channel.title} nicht mehr abonniert`, sub ? undefined : () => setSub(id, true));
}

// Forgets videos nothing points to any more, so the file stays small.
export function tidy() {
  const keep = new Set([
    ...library.later.map((l) => l.id),
    ...library.channels.flatMap((c) => c.videos),
    ...library.topics.flatMap((t) => t.found),
    ...Object.keys(history.progress),
    ...(ui.playing ? [ui.playing.id, ...ui.playing.next] : []),
  ]);
  for (const id of Object.keys(videos)) if (!keep.has(id)) delete videos[id];
}

// ---- Watching ----

let session: Watch | null = null;
// Adds watched seconds to the running session.
export function watched(id: string, src: Source, secs: number, progress: Omit<Progress, "at">) {
  const video = videos[id];
  if (!session || session.v !== id) {
    session = { v: id, title: video?.title ?? "", channel: video?.channel ?? "", channelId: video?.channelId, src, at: Date.now(), secs: 0 };
  }
  if (session.secs === 0 && secs > 0) history.watches.push(session);
  session.secs += secs;
  // A link opened from elsewhere gets its title a moment later.
  if (!session.channel && video) Object.assign(session, { title: video.title, channel: video.channel, channelId: video.channelId });
  const done = history.progress[id]?.done || progress.done;
  history.progress[id] = { ...progress, at: Date.now(), done };
  if (video && progress.dur > 0 && !video.dur) {
    video.dur = Math.round(progress.dur);
    changed("videos");
  }
  changed("history");
}

export function play(id: string, src: Source, context: string[] = []) {
  session = null;
  const video = videos[id];
  if (video?.channel && !video.channelId) video.channelId = library.channels.find((c) => c.title === video.channel)?.id;
  const from = context.indexOf(id);
  const next = [...context.slice(from + 1), ...context.slice(0, Math.max(0, from))].filter((n) => n !== id && offered(n)).slice(0, 15);
  const p = history.progress[id];
  ui.playing = { id, src, next, mini: false, start: p && !p.done && p.pos > 10 && p.pos < p.dur * 0.95 ? Math.floor(p.pos) : 0 };
  ui.menu = null;
  changed();
}

// ---- Moving around ----

export function open(page: Page) {
  ui.pages = [...ui.pages, page];
  if (ui.playing) ui.playing.mini = true;
  ui.menu = null;
  changed();
}

// One step back. False when there is nothing left to close.
export function back() {
  if (ui.menu) ui.menu = null;
  else if (ui.addChannel) ui.addChannel = false;
  else if (ui.playing && !ui.playing.mini) ui.playing.mini = true;
  else if (ui.pages.length) ui.pages = ui.pages.slice(0, -1);
  else if (ui.tab !== "home") ui.tab = "home";
  else return false;
  changed();
  return true;
}
