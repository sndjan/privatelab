import type { Source, Watch } from "./types.ts";

export type Range = "week" | "month" | "all";
export type Bar = { label: string; title: string; secs: number };
export type ChannelStat = { key: string; channel: string; channelId?: string; secs: number; videos: number };

const midnight = (time: number, offset = 0) => {
  const d = new Date(time);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + offset).getTime();
};
const dayKey = (time: number) => midnight(time);

// Days in a row with something watched, up to today (or yesterday, as today
// can still come).
export function streak(watches: Watch[], now: number): number {
  const days = new Set(watches.map((w) => dayKey(w.at)));
  let back = days.has(midnight(now)) ? 0 : 1;
  let count = 0;
  while (days.has(midnight(now, -back))) {
    count++;
    back++;
  }
  return count;
}

export function summarize(all: Watch[], range: Range, now: number) {
  const length = range === "week" ? 7 : range === "month" ? 30 : 0;
  const from = length ? midnight(now, -(length - 1)) : 0;
  const before = length ? midnight(now, -(2 * length - 1)) : 0;
  const watches = all.filter((w) => w.at >= from);
  const sum = (list: Watch[]) => list.reduce((total, w) => total + w.secs, 0);
  const total = sum(watches);

  const bars: Bar[] = [];
  if (length) {
    for (let i = length - 1; i >= 0; i--) {
      const start = midnight(now, -i);
      const end = midnight(now, -i + 1);
      const date = new Date(start);
      bars.push({
        label: range === "week" ? date.toLocaleDateString("de", { weekday: "short" }).slice(0, 2) : i % 7 === 0 ? `${date.getDate()}.${date.getMonth() + 1}.` : "",
        title: date.toLocaleDateString("de", { weekday: "short", day: "numeric", month: "long" }),
        secs: sum(watches.filter((w) => w.at >= start && w.at < end)),
      });
    }
  } else {
    const today = new Date(now);
    for (let i = 11; i >= 0; i--) {
      const start = new Date(today.getFullYear(), today.getMonth() - i, 1);
      const end = new Date(today.getFullYear(), today.getMonth() - i + 1, 1).getTime();
      bars.push({
        label: start.toLocaleDateString("de", { month: "narrow" }),
        title: start.toLocaleDateString("de", { month: "long", year: "numeric" }),
        secs: sum(watches.filter((w) => w.at >= start.getTime() && w.at < end)),
      });
    }
  }

  const channels = new Map<string, ChannelStat & { ids: Set<string> }>();
  const sources: Record<Source, number> = { later: 0, subs: 0, topic: 0, other: 0 };
  const hours = Array.from({ length: 24 }, () => 0);
  for (const w of watches) {
    // By name: the id isn't known for every video.
    const key = w.channel || w.channelId || "";
    const entry = channels.get(key) ?? { key, channel: w.channel, channelId: w.channelId, secs: 0, videos: 0, ids: new Set() };
    entry.secs += w.secs;
    entry.channelId ??= w.channelId;
    entry.ids.add(w.v);
    entry.videos = entry.ids.size;
    channels.set(key, entry);
    sources[w.src] += w.secs;
    hours[new Date(w.at).getHours()] += w.secs;
  }
  const first = all.length ? Math.min(...all.map((w) => w.at)) : now;
  const days = Math.max(1, Math.round((midnight(now) - Math.max(from, midnight(first))) / 86_400_000) + 1);
  return {
    total,
    // The same length of time just before, for the comparison; none for "all".
    previous: length ? sum(all.filter((w) => w.at >= before && w.at < from)) : null,
    videos: new Set(watches.map((w) => w.v)).size,
    perDay: total / days,
    bars,
    channels: [...channels.values()].sort((a, b) => b.secs - a.secs),
    sources,
    hours,
  };
}
