// Plays the built app through in Chromium with a stand-in for the Android
// side and for YouTube: `npm run build && node test/ui.mjs [screenshot folder]`.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { extname, join } from "node:path";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const shots = process.argv[2];
const HOST = "https://de.sndjan.lesstube";
const dist = new URL("../dist/", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2" };

const names = ["Zwei Minuten Papers", "Kurz Erklärt", "Physik Kanal", "Kartenhaus", "Nordlicht Doku"];
const titles = ["Wie neuronale Netze wirklich lernen", "Warum der Himmel nachts dunkel ist", "Das seltsamste Experiment der Quantenphysik und was es für uns bedeutet", "Ein Tag im Leben eines Gletschers", "So entsteht ein Mikrochip"];
const vid = (c, v) => `v${c}x${v}`.padEnd(11, "0");
const cid = (c) => `UC${String(c).padStart(22, "0")}`;

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 393, height: 800 }, deviceScaleFactor: shots ? 2 : 1, hasTouch: true, isMobile: true });
const page = await context.newPage();
page.setDefaultTimeout(6000);
const problems = [];
page.on("pageerror", (e) => problems.push(String(e)));
page.on("console", (m) => m.type() === "error" && problems.push(m.text()));

const handles = [];
await page.exposeFunction("fakeFetch", (url) => {
  const u = new URL(url);
  if (u.pathname.startsWith("/@")) {
    if (!handles.includes(u.pathname)) handles.push(u.pathname);
    const c = handles.indexOf(u.pathname);
    return { status: 200, body: `<meta property="og:title" content="${names[c % 5]}${c > 4 ? ` ${c}` : ""}"><link rel="canonical" href="https://www.youtube.com/channel/${cid(c)}">` };
  }
  if (u.pathname === "/feeds/videos.xml") {
    const id = u.searchParams.get("playlist_id");
    const c = Number(id.slice(4));
    const entries = [0, 1, 2, 3, 4].map((v) => `<entry><yt:videoId>${vid(c, v)}</yt:videoId><yt:channelId>${cid(c)}</yt:channelId><title>${titles[(c + v) % 5]}</title><link rel="alternate" href="https://www.youtube.com/watch?v=x"/><author><name>${names[c % 5]}</name></author><published>${new Date(Date.now() - (c + v * 9) * 5 * 3600e3).toISOString()}</published></entry>`);
    return { status: 200, body: `<feed>${entries.join("")}</feed>` };
  }
  if (u.pathname === "/oembed") {
    const id = new URL(u.searchParams.get("url")).searchParams.get("v");
    return id === "dead0000000" ? { status: 404, body: "" } : { status: 200, body: JSON.stringify({ title: `Gespeichertes Video ${id.slice(-2)}`, author_name: "Nordlicht Doku", author_url: "https://www.youtube.com/@nord" }) };
  }
  return { status: 404, body: "" };
});
await page.addInitScript(() => {
  const port = {
    onmessage: null,
    async postMessage(text) {
      const m = JSON.parse(text);
      (window.ops ??= []).push(m);
      const reply = (extra) => port.onmessage({ data: JSON.stringify({ id: m.id, ok: true, ...extra }) });
      if (m.op === "load") reply({ body: localStorage.getItem(m.name) ?? "" });
      else if (m.op === "save") (localStorage.setItem(m.name, m.text), reply({}));
      else if (m.op === "fetch") reply(await window.fakeFetch(m.url));
      else reply({});
    },
  };
  window.LessTubeNative = port;
  window.fromAndroid = (event) => port.onmessage({ data: JSON.stringify(event) });
});
const PLAYER = `<body style="margin:0;background:linear-gradient(120deg,#274a6b,#7a4a2c)"><script>
  let t = Number(new URLSearchParams(location.search).get("start") ?? 0), on = false;
  const tell = (m) => parent.postMessage(JSON.stringify(m), "*");
  addEventListener("message", (e) => { const m = JSON.parse(e.data);
    if (m.event === "listening") { on = true; tell({ event: "infoDelivery", info: { playerState: 1, currentTime: t, duration: 60 } }); }
    if (m.test === "end") tell({ event: "onStateChange", info: 0 });
    if (m.test === "error") tell({ event: "onError", info: 150 }); });
  setInterval(() => on && tell({ event: "infoDelivery", info: { currentTime: ++t } }), 1000);
</script>`;
await context.route("**/*", (route) => {
  const url = new URL(route.request().url());
  if (url.origin === HOST) {
    const file = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
    return route.fulfill({ body: readFileSync(join(dist, file)), contentType: TYPES[extname(file)] });
  }
  if (url.hostname === "i.ytimg.com") {
    const n = [...url.pathname].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
    return route.fulfill({ contentType: "image/svg+xml", body: `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="hsl(${n % 360} 45% 42%)"/><stop offset="1" stop-color="hsl(${(n + 70) % 360} 50% 18%)"/></linearGradient></defs><rect width="480" height="360" fill="url(#g)"/><circle cx="${100 + (n % 280)}" cy="180" r="70" fill="#fff3"/></svg>` });
  }
  if (url.pathname.startsWith("/embed/")) {
    assert.equal(route.request().headers().referer, `${HOST}/`, "the player gets the app id as its referrer");
    return route.fulfill({ contentType: "text/html", body: PLAYER });
  }
  return route.abort();
});

const shot = async (name) => shots && (await page.waitForTimeout(350), await page.screenshot({ path: join(shots, `${name}.png`) }));
const tab = (name) => page.locator(".bar button", { hasText: name }).click();
const stored = (name) => page.evaluate((n) => JSON.parse(localStorage.getItem(n)), name);
const android = (event) => page.evaluate((e) => window.fromAndroid(e), event);

// First start: topics fill the home page by themselves.
await page.goto(HOST + "/");
await page.locator("#tab-home .card").first().waitFor();
await page.waitForFunction(() => !document.querySelector(".sync"));
await shot("1-start");

// Import a Takeout CSV and the subscriptions.
await page.getByText("Jetzt laden").click();
await shot("2-import");
const ids = Array.from({ length: 30 }, (_, i) => `later00000${String(i).padStart(2, "0")}`.slice(-11));
await page.locator(".buttons input[type=file]").setInputFiles([
  { name: "Später ansehen-Videos.csv", mimeType: "text/csv", buffer: Buffer.from(`Video-ID,Zeit\n${[...ids, "dead0000000"].map((id) => `${id},2026-10-02T10:00:00+00:00`).join("\n")}`) },
  { name: "Abos.csv", mimeType: "text/csv", buffer: Buffer.from(`Kanal-ID,Kanal-URL,Kanaltitel\n${[20, 21, 22, 23].map((c) => `${cid(c)},http://x,${names[c % 5]}`).join("\n")}`) },
]);
await page.getByText("31 Videos").waitFor();
await shot("3-import-gefunden");
await page.getByRole("button", { name: "Übernehmen" }).click();
await page.getByText("Fertig: 31 neue Videos und 4 neue Abos").waitFor();
await android({ event: "back" });
await page.waitForFunction(() => !document.querySelector(".page") && !document.querySelector(".sync"));

// Home mixes saved videos and topics, in a new order each time.
const order = () => page.locator("#tab-home .card-title b").allTextContents();
await page.locator(".chip.mix").click();
const first = await order();
await page.locator(".chip.mix").click();
const second = await order();
assert.notDeepEqual(first, second);
const tags = await page.locator("#tab-home .card em").allTextContents();
assert.ok(tags.includes("Später ansehen") && tags.some((t) => t !== "Später ansehen"), tags.join());
await shot("4-start-gemischt");
await page.locator(".chip", { hasText: "Später ansehen" }).click();
assert.ok((await order()).every((t) => t.startsWith("Gespeichertes Video")));
await page.waitForFunction(() => JSON.parse(localStorage.getItem("videos") ?? "{}").dead0000000?.dead === true);

// Subscriptions, newest first.
await tab("Abos");
await page.locator("#tab-subs .card").first().waitFor();
await shot("5-abos");

// Watching counts time, survives minimising, resumes and ends.
await page.locator("#tab-subs .card-thumb").first().click();
await page.waitForTimeout(3500);
await shot("6-player");
await android({ event: "back" });
await page.locator(".player.mini").waitFor();
await shot("7-mini");
await page.locator(".mini-open").click();
await page.locator(".player:not(.mini)").waitFor();
assert.equal(page.frames().filter((f) => f.url().includes("/embed/")).length, 1);
const player = () => page.locator(".screen iframe");
await player().evaluate((f) => f.contentWindow.postMessage('{"test":"end"}', "*"));
await page.getByText("Zu Ende geschaut").waitFor();
await shot("8-ende");
await page.getByRole("button", { name: "Nächstes Video" }).click();
await page.waitForTimeout(500);
await player().evaluate((f) => f.contentWindow.postMessage('{"test":"error"}', "*"));
await page.getByText("nur auf YouTube").waitFor();
await page.setViewportSize({ width: 800, height: 393 });
await page.getByRole("button", { name: "Nochmal" }).click();
const box = await page.locator(".screen").boundingBox();
assert.deepEqual([box.width, box.height], [800, 393]);
await page.setViewportSize({ width: 393, height: 800 });
await page.getByLabel("Schließen").click();
await page.waitForTimeout(1700);
const history = await stored("history");
assert.ok(history.watches[0].secs >= 2 && history.watches[0].secs <= 6, JSON.stringify(history.watches));
assert.equal(Object.values(history.progress).filter((p) => p.done).length, 1);

// Sharing from YouTube.
await android({ event: "text", text: "Schau mal https://youtu.be/shared00001?si=x", play: false });
await page.getByText("In „Später ansehen“ gespeichert").waitFor();
await android({ event: "text", text: "https://youtube.com/@NeuerKanal?si=x", play: false });
await page.getByText("abonniert").first().waitFor();

// The menu, and undo.
await tab("Start");
await page.locator("#tab-home .more").first().click();
await shot("9-menue");
const title = await page.locator(".sheet-title").textContent();
await page.getByText("Schon gesehen").click();
assert.ok(!(await order()).slice(0, 3).includes(title));
await page.getByText("Rückgängig").click();

// Statistics over a made-up past, and a restart.
await page.waitForTimeout(1700);
await page.evaluate(({ names, cids }) => {
  const h = JSON.parse(localStorage.getItem("history"));
  const src = ["later", "subs", "topic", "later", "other"];
  h.watches = [];
  for (let d = 70; d >= 0; d--)
    for (let n = 0; n < 1 + ((d * 7) % 4); n++) {
      const c = (d + n * n) % 5;
      h.watches.push({ v: `s${d}-${n}`, title: "x", channel: names[c], channelId: cids[c], src: src[(d + n) % 5], at: new Date().setHours(-24 * d + [8, 13, 20, 21][n], 10), secs: 300 + ((d * 131 + n * 577) % 1500) });
    }
  localStorage.setItem("history", JSON.stringify(h));
}, { names, cids: [0, 1, 2, 3, 4].map(cid) });
await page.reload();
await page.locator("#tab-home .card").first().waitFor();
assert.equal((await stored("library")).later.length, 32);
await tab("Statistik");
await page.locator("#tab-stats .bars button").nth(3).click();
await shot("10-statistik");
await page.locator("#tab-stats .scroller").evaluate((el) => el.scrollTo(0, 620));
await shot("11-statistik-unten");
await page.getByText("30 Tage").click();
await page.locator("#tab-stats .scroller").evaluate((el) => el.scrollTo(0, 0));
await shot("12-statistik-monat");
await page.getByText("12 Monate").click();
await page.getByText("Verlauf").click();
await page.locator(".row").first().waitFor();
await android({ event: "back" });

// Settings, topics, search.
await page.locator("#tab-stats").getByLabel("Einstellungen").click();
await shot("13-einstellungen");
await page.getByText("Themen", { exact: true }).last().click();
await shot("14-themen");
await page.getByLabel("Name des Themas").fill("Kochen");
await page.getByText("Anlegen").click();
await shot("15-thema");
await page.getByLabel("Kanal", { exact: true }).fill("@koch");
await page.getByRole("button", { name: "Hinzufügen" }).click();
await page.locator(".page .split-line").first().waitFor();
for (let i = 0; i < 3; i++) await android({ event: "back" });
await page.locator("#tab-stats").getByLabel("Suchen").click();
await page.getByLabel("Suchen", { exact: true }).last().fill("gletscher");
await page.locator(".page .row").first().waitFor();
await shot("16-suche");
for (let i = 0; i < 2; i++) await android({ event: "back" });
assert.equal(await page.locator("#tab-home").isVisible(), true);
await android({ event: "back" });
assert.ok(await page.evaluate(() => window.ops.some((o) => o.op === "exit")));
assert.deepEqual(problems, []);
console.log("ok");
await browser.close();
