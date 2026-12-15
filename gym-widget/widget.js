// Gym Challenge: 3 trainings a week (Mon to Sun). Tick today, see the week, open the app for the photo check-in.
const GOAL = 3, APP = "https://privatelab-seven.vercel.app/m/gym";
const M = Modifier, P = ColorProvider, { Normal, SemiBold, Bold } = FontWeight, center = Alignment.CenterHorizontally, middle = Alignment.CenterVertically, gap = Arrangement.spacedBy;
const K = { ground: P("#BDEFD8", "#0D3D2F"), ink: P("#0B3B2D", "#FFFFFF"), soft: P("#3B6C5B", "#B6C5C1"), line: P("#79AB97", "#69877E"), accent: P("#0B5A41", "#8FE6BF"), onAccent: P("#FFFFFF", "#0D3D2F"), track: P("#9FD0BB", "#365E52"),
  band: P("#0B5A41", "#175844"), onBand: P("#FFFFFF", "#FFFFFF"), softOnBand: P("#B6CEC6", "#B9CDC7"), markOnBand: P("#BDEFD8", "#8FE6BF"), onMate: P("#0B3B2D", "#0D3D2F"), trackOnBand: P("#3A7A64", "#3B7A65") };
// On the ground, or on the band once it covers the words.
const GROUND = { ink: K.ink, soft: K.soft, mark: K.accent, onMark: K.onAccent, track: K.track, line: K.line };
const BAND = { ink: K.onBand, soft: K.softOnBand, mark: K.markOnBand, onMark: K.onMate, track: K.trackOnBand, line: K.softOnBand };
const SHORT = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"], LETTER = ["M", "D", "M", "D", "F", "S", "S"];
const LONG = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"];

// DATES, from start.js
const DAY = 86400000;
const dayAt = (year, month, day) => Date.UTC(year, month - 1, day) / DAY;
const FORMATS = new Map(), formatOf = (locale, options) => { const key = locale + JSON.stringify(options); if (!FORMATS.has(key)) FORMATS.set(key, new Intl.DateTimeFormat(locale, options)); return FORMATS.get(key); };
const dayOf = (when, zone) => {
  if (typeof when === "string" && /^\d{4}-\d{2}-\d{2}([T ][\d:.]+)?$/.test(when)) return dayAt(+when.slice(0, 4), +when.slice(5, 7), +when.slice(8, 10));
  if (typeof when === "number" && Math.abs(when) < 1e7) return when;
  const date = new Date(typeof when === "number" && when >= 1e9 && when < 4e9 ? when * 1000 : when ?? NaN), p = {};
  if (isNaN(date)) return NaN;
  for (const { type, value } of formatOf("en-US", { timeZone: zone, year: "numeric", month: "numeric", day: "numeric" }).formatToParts(date)) p[type] = +value;
  return dayAt(p.year, p.month, p.day);
};
const partsOf = day => { const d = new Date(day * DAY); return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, n: d.getUTCDate(), weekday: d.getUTCDay() }; };
const daysFrom = (first, n) => Array.from({ length: n }, (_, i) => first + i);
const weekOf = (day, firstWeekday = 0) => daysFrom(day - (partsOf(day).weekday - firstWeekday + 7) % 7, 7);
const START = dayAt(2026, 1, 5), END = dayAt(2026, 12, 27), WEEKS = Math.floor((END - START) / 7) + 1;

// SYSTEM, from parts.js
const edge = ctx => (ctx.width < 150 || ctx.height < 130 ? 16 : 20);
const say = (text, size, weight, color, m = M, more) => Text(String(text), m, { fontSize: size, fontWeight: weight, color, letterSpacing: 0, maxLines: 1, overflow: TextOverflow.Ellipsis, ...(more?.maxLines > 1 && size < 20 ? { lineHeight: size * 1.3 } : {}), ...more });
const heroSize = (value, room, most = 34) => [48, 34, 28].find(s => s <= most && [...String(value)].reduce((w, c) => w + (/[a-z .,:]/.test(c) ? 0.52 : c > '⹿' ? 1 : 0.6), 0) * s <= room * 0.92) ?? 20;
const midnights = (now, n = 3) => Array.from({ length: n }, (_, i) => { const d = new Date(now); return { at: new Date(d.getFullYear(), d.getMonth(), d.getDate() + i + 1).getTime() + 1000, state: {} }; });

widget = {
  initialState: { log: {} }, refreshMinutes: 720,
  timeline(ctx) { return midnights(ctx.now); },   // a new week starts empty on Monday, with no tap
  actions: {
    today(ctx) {
      const today = dayOf(ctx.now, ctx.timeZone), log = { ...ctx.state.log };
      if (log[today]) delete log[today]; else log[today] = 1;
      ctx.state.log = Object.fromEntries(Object.entries(log).filter(([d]) => +d >= today - 60));
    },
  },
  render(ctx) {
    const W = ctx.width, H = ctx.height, E = edge(ctx), f = ctx.size, s = ctx.state, fs = Math.min(ctx.fontScale, 1.5);
    const today = dayOf(ctx.now, ctx.timeZone), days = weekOf(today, 1), done = d => !!s.log[d];
    const n = days.filter(done).length, full = n >= GOAL, left = GOAL - n, mine = done(today);
    const week = Math.min(WEEKS, Math.floor((today - START) / 7) + 1), over = today > END, rest = END - today;
    const narrow = f === "small" || f === "tall" || H < 160, c = full ? BAND : GROUND;
    const words = full ? (narrow ? n + " von " + GOAL : "Woche geschafft") : left + (narrow ? " offen" : left === 1 ? " Training offen" : " Trainings offen");
    // The head: the subject, then what is left this week ("2 offen"), on day 1 "3 offen".
    const head = (room, m = M) => Column(m, { verticalArrangement: gap(4) }, say(narrow ? "Gym" : "Gym Challenge", 15, Normal, c.soft),
      say(words, heroSize(words, room), Bold, c.ink, M, { maxLines: 2 }));
    // The week: a mark for each day, Monday first; trained days hold a check, today has a ring.
    const marks = sz => Row(M.fillMaxWidth(), { horizontalArrangement: Arrangement.SpaceBetween }, days.map((d, i) => {
      const on = done(d), now = d === today, ring = now && !on ? M.size(sz).border(2, c.mark, CircleShape) : M.size(sz).background(on ? c.mark : c.track, CircleShape);
      return Column(M.semantics({ contentDescription: LONG[i] + (on ? ", trainiert" : d > today ? "" : ", kein Training") }), { horizontalAlignment: center, verticalArrangement: gap(4) },
        say(narrow ? LETTER[i] : SHORT[i], 13, now ? SemiBold : Normal, now ? c.ink : c.soft),
        Box(ring, { contentAlignment: Alignment.Center }, on && sz >= 16 ? Icon("check", M.size(Math.round(sz * 0.6)), { tint: c.onMark, bold: true }) : null));
    }));
    // The whole challenge as weeks: those gone, this one lit, those to come.
    const weeks = () => Column(M.fillMaxWidth(), { verticalArrangement: gap(8) },
      say(over ? "Challenge vorbei" : "Woche " + week + " von " + WEEKS + (rest === 0 ? ", letzter Tag" : ", noch " + rest + (rest === 1 ? " Tag" : " Tage")), 13, Normal, c.soft, M, { maxLines: 2 }),
      Dots(M.fillMaxWidth().semantics({ contentDescription: over ? "Challenge vorbei" : "Woche " + week + " von " + WEEKS }), { data: daysFrom(1, WEEKS).map(i => (over || i < week ? 0.45 : i === week ? 1 : 0)), columns: 17, gap: 0.3, color: c.mark, empty: c.track }));
    // The controls stand on the band: tick today (tap again to take it back); the camera opens the app for the photo check-in.
    const main = (m, h, room, k) => mine
      ? OutlinedButton(m.height(h), { onClick: action("today"), shape: CircleShape, border: BorderStroke(1, k.line), colors: ButtonDefaults.outlinedButtonColors({ contentColor: k.ink }), contentPadding: PaddingValues({ horizontal: room >= 120 ? 12 : 0 }) },
        room >= 120 ? say("Rückgängig", 15, FontWeight.Medium) : Icon("arrowBendUpLeft", M.size(20), { bold: true, contentDescription: "Heute rückgängig" }))
      : Button(m.height(h), { onClick: action("today"), shape: CircleShape, colors: ButtonDefaults.buttonColors({ containerColor: k.mark, contentColor: k.onMark }), contentPadding: PaddingValues({ horizontal: room >= 90 ? 14 : 0 }) },
        room >= 90 ? say("Abhaken", 15, SemiBold) : Icon("check", M.size(20), { bold: true, contentDescription: "Heute abhaken" }));
    const cam = (h, k) => OutlinedButton(M.size(h), { onClick: openUrl(APP), shape: CircleShape, border: BorderStroke(1, k.line), colors: ButtonDefaults.outlinedButtonColors({ contentColor: k.ink }), contentPadding: PaddingValues(0) }, Icon("camera", M.size(20), { bold: true, contentDescription: "Foto-Check-in in der App" }));
    const level = { contentDescription: Math.min(n, GOAL) + " von " + GOAL + " Trainings diese Woche" };
    const root = (bandH, ...kids) => Surface({ color: K.ground, contentColor: K.ink }, Box(M.fillMaxSize(),
      Box(M.fillMaxWidth().height(bandH).align(Alignment.BottomCenter).background(K.band).semantics(level)), Column(M.fillMaxSize(), kids)));

    // Low wide: 1 row; the band rises from the bottom edge and fills all at 3.
    if (f === "wide" && H < 160) {
      const room = W >= 360 ? 120 : 56;
      return root(full ? H : 6 + 14 * n / GOAL, Row(M.fillMaxSize().padding({ start: E, end: 12 }), { verticalAlignment: middle, horizontalArrangement: gap(10) },
        head(W - E - 12 - room - 50 - 20, M.weight(1)), main(M.width(room), 40, room, c), cam(40, c)));
    }
    // The other cells: the head on the ground, the band rises from the buttons to the head in 3 steps, and fills all at 3.
    const FOOT = 72, heroH = Math.round(heroSize(words, W - 2 * E) * 1.25);
    const showMarks = f !== "small" && H >= 200, showWeeks = f === "large" && H >= 400, sz = f === "large" ? 28 : f === "wide" ? 20 : 12;
    const top = E + (19 + 4 + heroH) * fs + (showMarks ? 12 + (19 + 4) * fs + sz : 0) + (showWeeks ? 12 + 38 * fs + 8 + 60 : 0) + 8;
    const bandH = full ? H : FOOT + Math.max(0, H - FOOT - top) * n / GOAL;
    return root(bandH,
      Column(M.fillMaxWidth().padding({ horizontal: E, top: E }), { verticalArrangement: gap(12) }, head(W - 2 * E), showMarks ? marks(sz) : null, showWeeks ? weeks() : null),
      Spacer(M.weight(1)),
      Row(M.fillMaxWidth().padding({ horizontal: 16, bottom: 16 }), { horizontalArrangement: gap(8) }, main(M.weight(1), 40, W - 32 - 48, BAND), cam(40, BAND)));
  },
};
