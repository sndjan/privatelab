import assert from "node:assert/strict";
import { test } from "node:test";
import { deflateRawSync } from "node:zlib";
import { mix } from "../src/lib/mix.ts";
import { channelRef, parseChannelPage, parseFeed, playlistId, videoId, videoIds } from "../src/lib/parse.ts";
import { streak, summarize } from "../src/lib/stats.ts";
import { readTakeout } from "../src/lib/takeout.ts";
import type { Watch } from "../src/lib/types.ts";

test("video links", () => {
  assert.equal(videoId("https://youtu.be/dQw4w9WgXcQ?si=abc"), "dQw4w9WgXcQ");
  assert.equal(videoId("https://m.youtube.com/watch?list=WL&v=dQw4w9WgXcQ&t=3"), "dQw4w9WgXcQ");
  assert.equal(videoId("hallo"), null);
  assert.deepEqual(
    videoIds("a https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=WL&index=1\nhttps://youtu.be/aaaaaaaaaa1 https://youtu.be/dQw4w9WgXcQ\nbbbbbbbbb-2\nVideotitel\nirgendetwas"),
    ["dQw4w9WgXcQ", "aaaaaaaaaa1", "bbbbbbbbb-2"],
  );
  assert.equal(playlistId("https://youtube.com/playlist?list=PLabc_123&si=x"), "PLabc_123");
});

test("channels", () => {
  assert.deepEqual(channelRef("https://youtube.com/@Veritasium?si=x"), { handle: "@Veritasium" });
  assert.deepEqual(channelRef("@über_uns"), { handle: "@über_uns" });
  assert.deepEqual(channelRef("https://www.youtube.com/channel/UCsXVk37bltHxD1rDPwtNM8Q"), { id: "UCsXVk37bltHxD1rDPwtNM8Q" });
  assert.equal(channelRef("https://youtu.be/dQw4w9WgXcQ"), null);
  const page = parseChannelPage('<meta property="og:title" content="A &amp; B"><meta property="og:image" content="https://yt3.googleusercontent.com/x=s900"><link rel="canonical" href="https://www.youtube.com/channel/UCsXVk37bltHxD1rDPwtNM8Q">');
  assert.deepEqual(page, { id: "UCsXVk37bltHxD1rDPwtNM8Q", title: "A & B", avatar: "https://yt3.googleusercontent.com/x=s900" });
});

test("feed without Shorts", () => {
  const entry = (id: string, path: string) =>
    `<entry><yt:videoId>${id}</yt:videoId><yt:channelId>UCsXVk37bltHxD1rDPwtNM8Q</yt:channelId><title>T &quot;x&quot; &#39;</title><link rel="alternate" href="https://www.youtube.com/${path}${id}"/><author><name>K</name></author><published>2026-12-01T10:00:00+00:00</published></entry>`;
  const feed = parseFeed(`<feed><title>K</title>${entry("aaaaaaaaaa1", "watch?v=")}${entry("aaaaaaaaaa2", "shorts/")}</feed>`);
  assert.equal(feed.videos.length, 1);
  assert.equal(feed.videos[0].title, "T \"x\" '");
  assert.equal(feed.videos[0].at, Date.parse("2026-12-01T10:00:00Z"));
});

// A minimal ZIP like Takeout's.
function zip(files: Record<string, string>) {
  const parts: Buffer[] = [];
  const dir: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const data = deflateRawSync(Buffer.from(text));
    const n = Buffer.from(name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(n.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt16LE(n.length, 28);
    central.writeUInt32LE(offset, 42);
    parts.push(local, n, data);
    dir.push(central, n);
    offset += 30 + n.length + data.length;
  }
  const d = Buffer.concat(dir);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt32LE(d.length, 12);
  end.writeUInt32LE(offset, 16);
  return new Blob([Buffer.concat([...parts, d, end])]);
}

test("takeout zip", async () => {
  const blob = zip({
    "Takeout/YouTube/Playlists/Später ansehen-Videos.csv": "Video-ID,Zeitstempel\r\ndQw4w9WgXcQ,2026-01-02T10:00:00+00:00\r\naaaaaaaaaa1,2026-01-03T10:00:00+00:00\r\n",
    "Takeout/YouTube/Playlists/Musik-Videos.csv": "Video-ID,Zeitstempel\nbbbbbbbbbb1, 2023-05-01 10:00:00 UTC\n",
    "Takeout/YouTube/Abos/Abos.csv": 'Kanal-ID,Kanal-URL,Kanaltitel\nUCsXVk37bltHxD1rDPwtNM8Q,http://www.youtube.com/channel/UCsXVk37bltHxD1rDPwtNM8Q,"Wissen, kurz"\n',
  });
  const result = await readTakeout([{ name: "takeout.zip", blob }]);
  assert.deepEqual(result.lists.map((l) => [l.name, l.later, l.ids.length]), [["Später ansehen", true, 2], ["Musik", false, 1]]);
  assert.deepEqual(result.channels, [{ id: "UCsXVk37bltHxD1rDPwtNM8Q", title: "Wissen, kurz" }]);
  const csv = await readTakeout([{ name: "Watch later-videos.csv", blob: new Blob(["Video ID,Time\ndQw4w9WgXcQ,2026-01-02T10:00:00+00:00"]) }]);
  assert.equal(csv.lists[0].later, true);
});

test("mix keeps every video once and gives small groups their share", () => {
  const big = Array.from({ length: 900 }, (_, i) => `l${i}`);
  const small = Array.from({ length: 40 }, (_, i) => `t${i}`);
  const order = mix([{ ids: big, weight: 1 }, { ids: [...small, "l1"], weight: 1 }], (id) => id.slice(-1));
  assert.equal(order.length, 940);
  assert.equal(new Set(order).size, 940);
  const early = order.slice(0, 40).filter((id) => id.startsWith("t")).length;
  assert.ok(early > 5 && early < 35, String(early));
  assert.ok(order.slice(0, 200).every((id, i) => i === 0 || id.slice(-1) !== order[i - 1].slice(-1)));
});

test("stats", () => {
  const now = new Date(2026, 11, 31, 20).getTime();
  const day = (back: number, secs: number, channel: string, v = "x"): Watch => ({ v, title: v, channel, src: "later", at: new Date(2026, 11, 31 - back, 12).getTime(), secs });
  const watches = [day(0, 600, "A"), day(1, 300, "B", "y"), day(1, 60, "A", "z"), day(3, 60, "B"), day(8, 120, "A")];
  const week = summarize(watches, "week", now);
  assert.equal(week.total, 1020);
  assert.equal(week.previous, 120);
  assert.equal(week.bars.length, 7);
  assert.equal(week.bars[6].secs, 600);
  assert.equal(week.channels[0].channel, "A");
  assert.equal(week.channels[0].videos, 2);
  assert.equal(week.hours[12], 1020);
  assert.equal(streak(watches, now), 2);
  assert.equal(summarize(watches, "all", now).bars[11].secs, 1140);
  assert.equal(summarize([], "all", now).total, 0);
});
