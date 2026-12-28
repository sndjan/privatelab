// Kegelkasse: what each player of the team pays after a match, worked out
// from the Spielbericht (and, for home matches, the Wurfscheine). Pure
// helpers, used by the browser and the server.

// Amounts in cents, so sums never round wrong.
export type Rates = {
  start: number; // Startgebühr, for everyone who played
  point: number; // Mannschaftspunkt (MP) lost; half of it for a draw
  mass: number; // Maß, marked by hand with an "M" next to the name
  error: number; // per Fehlwurf
  golden: number; // per Goldener (see analyzeSheet)
  two: number; // per Zweier ins volle Bild (see analyzeSheet)
  under: number; // total below the threshold
  conduct: number; // unsportliches Verhalten, ticked by hand
  late: number; // zu spät gekommen, ticked by hand
};

export const defaultRates: Rates = {
  start: 100,
  point: 100,
  mass: 250,
  error: 30,
  golden: 30,
  two: 50,
  under: 100,
  conduct: 500,
  late: 500,
};
export const DEFAULT_THRESHOLD = 550;
export const DEFAULT_TEAM = "Jedesheim";

export type Settings = {
  team: string;
  threshold: number;
  rates: Rates;
  // Short names for the table, by the name's key (see nameKey), e.g. "Benni".
  nicknames: Record<string, string>;
  // Stammspieler, as their names. Everyone else on a Spielbericht helps out
  // from another team (Aushilfe) and pays nothing. Empty: everyone pays.
  regulars: string[];
};

export const defaultSettings: Settings = {
  team: DEFAULT_TEAM,
  threshold: DEFAULT_THRESHOLD,
  rates: defaultRates,
  nicknames: {},
  regulars: [],
};

// Whether a player pays into the team's fund: with no Stammspieler set,
// everyone does.
export function isRegular(name: string, regulars: string[]) {
  if (regulars.length === 0) return true;
  const key = nameKey(name);
  return regulars.some((regular) => nameKey(regular) === key);
}

// One player of a match. Counts come from the documents and can be changed
// by hand before saving.
export type Line = {
  name: string; // as on the Spielbericht, "Amon, Benjamin"
  started: boolean;
  errors: number;
  total: number | null; // Gesamt (Kegel), null = unknown
  mp: number | null; // Mannschaftspunkte: 1, 0.5 or 0; null = unknown
  mass: boolean;
  twos: number;
  golden: number;
  // True once a Wurfschein was read for this player, so twos and golden
  // are known rather than 0 by default.
  sheet: boolean;
  // Penalties ticked by hand, not on any document.
  conduct: boolean;
  late: boolean;
  // Part of a substitution (Auswechslung): two players share one block.
  half: boolean;
  // Durchgänge (Sätze of 30 throws) this player threw in a substitution, 1
  // to 3. null: a game saved before this rule, where both paid half of every
  // fee (see feesOf).
  sets: number | null;
  // Aushilfe from another team: on the Spielbericht, but pays nothing.
  guest: boolean;
  // The Wurfschein as read, to show it throw by throw and correct it; empty
  // without one.
  wurfschein: SheetSet[];
};

export type Game = {
  id: string;
  playedOn: string | null; // YYYY-MM-DD
  matchday: number | null;
  season: string;
  opponent: string;
  home: boolean | null;
  threshold: number;
  rates: Rates;
  lines: Line[];
  note: string;
  createdAt: string;
};

export type Fees = Record<keyof Rates, number> & { sum: number };

export const columns: { id: keyof Rates; label: string; short: string }[] = [
  { id: "start", label: "Startgebühr", short: "Start" },
  { id: "point", label: "Punkt verloren", short: "Punkt" },
  { id: "mass", label: "Maß", short: "Maß" },
  { id: "error", label: "Fehler", short: "Fehler" },
  { id: "golden", label: "Goldener", short: "Gold." },
  { id: "two", label: "2er", short: "2er" },
  { id: "under", label: "unter", short: "unter" },
  { id: "conduct", label: "Unsportlich", short: "Unsportl." },
  { id: "late", label: "Zu spät", short: "Zu spät" },
];

const noFees: Fees = { start: 0, point: 0, mass: 0, error: 0, golden: 0, two: 0, under: 0, conduct: 0, late: 0, sum: 0 };

// Costs of the block as a whole, not of one player's throws. In a
// substitution they go by the Durchgänge played (see generalShare).
const generalFees = ["start", "point", "under"] as const;

// Share of the block's general costs for one player of a substitution:
// with an Aushilfe as partner the Stammspieler pays all of them; between two
// Stammspieler 2 Durchgänge each split them, and 3 against 1 pays all.
export function generalShare(line: Pick<Line, "sets">, partner: Pick<Line, "guest"> | null) {
  if (partner?.guest) return 1;
  const sets = line.sets ?? 2;
  return sets >= 3 ? 1 : sets === 2 ? 0.5 : 0;
}

// The partner of every player in a substitution: the players marked as
// ausgewechselt pair up in order, starter first, as on the Spielbericht.
export function partnersOf(lines: Line[]): (number | null)[] {
  const partners: (number | null)[] = lines.map(() => null);
  let open: number | null = null;
  lines.forEach((line, index) => {
    if (!line.half) return;
    if (open === null) {
      open = index;
      return;
    }
    partners[open] = index;
    partners[index] = open;
    open = null;
  });
  return partners;
}

// Fees of every player of a game, in order.
export function linesFees(lines: Line[], rates: Rates, threshold: number): Fees[] {
  const partners = partnersOf(lines);
  return lines.map((line, index) => {
    const partner = partners[index];
    return feesOf(line, rates, threshold, partner === null ? null : lines[partner]);
  });
}

export function feesOf(line: Line, rates: Rates, threshold: number, partner: Line | null = null): Fees {
  // An Aushilfe isn't a member of this team's fund.
  if (line.guest) return { ...noFees };
  const played = line.started;
  const full = {
    start: played ? rates.start : 0,
    // A draw (0,5 MP) costs half a lost point.
    point: !played || line.mp === null || line.mp >= 1 ? 0 : line.mp >= 0.5 ? Math.round(rates.point / 2) : rates.point,
    mass: line.mass ? rates.mass : 0,
    error: Math.max(0, line.errors) * rates.error,
    golden: Math.max(0, line.golden) * rates.golden,
    two: Math.max(0, line.twos) * rates.two,
    under: played && line.total !== null && line.total < threshold ? rates.under : 0,
  };
  let shared = full;
  if (line.half && line.sets === null) {
    // Saved before the Durchgänge rule: both paid half of everything.
    shared = Object.fromEntries(Object.entries(full).map(([key, cents]) => [key, Math.round(cents / 2)])) as typeof full;
  } else if (line.half) {
    // Fehler, 2er, Goldene and Maß belong to the player's own throws; the
    // block's general costs go by the Durchgänge.
    const share = generalShare(line, partner);
    shared = { ...full };
    for (const key of generalFees) shared[key] = Math.round(full[key] * share);
  }
  // Penalties are personal: not shared with a substitute, due even without playing.
  const fees = { ...shared, conduct: line.conduct ? rates.conduct : 0, late: line.late ? rates.late : 0 };
  return { ...fees, sum: Object.values(fees).reduce((a, b) => a + b, 0) };
}

// "2 von 4 Durchgängen" for a player of a substitution; long or short.
export function swapLabel(line: Pick<Line, "half" | "sets">, short = false) {
  if (!line.half) return "";
  if (line.sets === null) return short ? "½" : "ausgewechselt, halbe Kosten";
  return short ? `${line.sets}/4 Durchg.` : `Wechsel, ${line.sets} von 4 Durchgängen`;
}

export const gameSum = (game: Pick<Game, "lines" | "rates" | "threshold">) =>
  linesFees(game.lines, game.rates, game.threshold).reduce((sum, fees) => sum + fees.sum, 0);

// "bezahlt" counts for a whole season: one tick per player and season, kept
// as a set of paidKey values (season '' = games without a season).
export const paidKey = (season: string, name: string) => `${season}\n${nameKey(name)}`;

export const openSum = (game: Pick<Game, "lines" | "rates" | "threshold" | "season">, paid: ReadonlySet<string>) =>
  linesFees(game.lines, game.rates, game.threshold)
    .filter((_, index) => !paid.has(paidKey(game.season, game.lines[index].name)))
    .reduce((sum, fees) => sum + fees.sum, 0);

const euro = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });
export const formatEuro = (cents: number) => euro.format(cents / 100);

// "0,30" or "1" → cents; null for anything else.
export function parseEuro(value: string): number | null {
  const clean = value.replace(/€/g, "").replace(/\s/g, "").replace(",", ".");
  if (!/^\d+(\.\d{0,2})?$/.test(clean)) return null;
  return Math.round(Number(clean) * 100);
}

export const centsToInput = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");

// --- Names ----------------------------------------------------------------------

// The same person is "Amon, Benjamin" on the Spielbericht and "AMON, BENJAMIN"
// (or "Benjamin Amon") on the Wurfschein: compare the sorted name parts.
export function nameKey(name: string) {
  return name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/ß/g, "ss")
    .split(/[^a-z]+/)
    .filter(Boolean)
    .sort()
    .join(" ");
}

export function displayName(name: string, nicknames: Record<string, string>) {
  return nicknames[nameKey(name)]?.trim() || name;
}

// The index of the line a Wurfschein's name belongs to, or -1. Falls back to
// the surname alone when only one line has it.
export function matchLine(lines: Pick<Line, "name">[], name: string) {
  const key = nameKey(name);
  const exact = lines.findIndex((line) => nameKey(line.name) === key);
  if (exact >= 0) return exact;
  const parts = new Set(key.split(" "));
  const candidates = lines
    .map((line, index) => ({ index, shared: nameKey(line.name).split(" ").filter((part) => parts.has(part)).length }))
    .filter((entry) => entry.shared > 0)
    .sort((a, b) => b.shared - a.shared);
  if (candidates.length === 1 || (candidates.length > 1 && candidates[0].shared > candidates[1].shared)) return candidates[0].index;
  return -1;
}

// --- Wurfschein -----------------------------------------------------------------

// One throw as printed: the bold result, whether it is marked F (Fehlwurf),
// and the pin picture above it: 9 characters, row by row from the top (rows of
// 1, 2, 3, 2, 1 pins, each left to right), "x" for a filled circle (pin down)
// and "o" for an empty one (still standing). In the Abräumen the pins knocked
// earlier in the same picture are filled too. null = not read.
export type Throw = { pins: number; fault: boolean; picture: string | null };

// One Satz (Durchgang) of 30 throws: 15 in die Vollen, then 15 Abräumen, with
// the sums printed in its header for checking.
export type SheetSet = {
  throws: Throw[];
  volle: number | null;
  abraeumer: number | null;
  gesamt: number | null;
  fehlwurf: number | null;
};

// Where each of the 9 pins sits in the diamond, in picture order: col from
// -2 (left) to 2 (right), row from 0 (top) to 4 (bottom).
export const PIN_SPOTS = [
  { col: 0, row: 0 },
  { col: -1, row: 1 },
  { col: 1, row: 1 },
  { col: -2, row: 2 },
  { col: 0, row: 2 },
  { col: 2, row: 2 },
  { col: -1, row: 3 },
  { col: 1, row: 3 },
  { col: 0, row: 4 },
] as const;

// "xxoo…" → true for every pin down; null unless it is 9 x/o.
export function parsePicture(picture: string | null | undefined): boolean[] | null {
  const clean = String(picture ?? "").toLowerCase().replace(/[^xo]/g, "");
  return clean.length === 9 ? [...clean].map((char) => char === "x") : null;
}

export const pictureOf = (down: boolean[]) => down.map((pin) => (pin ? "x" : "o")).join("");

export type ThrowCheck = {
  index: number; // 0–29, throw number − 1
  pins: number;
  fault: boolean;
  picture: boolean[] | null; // after the throw, true = down
  before: boolean[] | null; // the picture the throw was made at
  down: number | null; // filled circles after the throw
  // What fell by the picture; differs from pins when one of them was misread.
  byPicture: number | null;
  mismatch: boolean;
  two: boolean;
  golden: boolean;
  // Throw 29 with 8 down and 1 standing that is still no Goldener.
  nearGolden: boolean;
  // A complete 0 (all 9 standing) or a single pin at the full picture.
  odd: "zero" | "one" | null;
};

export type SetCheck = {
  throws: ThrowCheck[];
  volle: number; // the read results added up
  abraeumer: number;
  faults: number;
  warnings: string[];
};

const allUp = () => Array<boolean>(9).fill(false);

// Zweier: the picture shows 7 standing and 2 down, wherever and whenever.
// Goldener: throw 29, a 0, marked F, picture 8 down and 1 standing.
// Both come from the picture alone, so one misread result doesn't throw off
// the rest of the Satz. Without a picture they fall back to counting the
// pins standing from the results.
export function checkSet(set: SheetSet): SetCheck {
  const throws: ThrowCheck[] = [];
  const warnings: string[] = [];
  let previous: boolean[] | null = allUp();
  let standing = 9; // from the results, for throws without a picture
  set.throws.forEach((entry, index) => {
    const fresh = index <= 15 || (previous !== null && previous.every(Boolean));
    if (index < 15 || standing === 0 || index === 15) standing = 9;
    const before = fresh ? allUp() : previous;
    const picture = parsePicture(entry.picture);
    const down = picture ? picture.filter(Boolean).length : null;
    const downBefore = before ? before.filter(Boolean).length : null;
    const byPicture = picture && downBefore !== null ? down! - downBefore : null;
    // Pins down before the throw stay down.
    const keeps = !picture || !before || before.every((pin, k) => !pin || picture[k]);
    const mismatch = (byPicture !== null && byPicture !== entry.pins) || !keeps || (entry.fault && entry.pins > 0);
    const two = down !== null ? down === 2 : standing === 9 && entry.pins === 2;
    const golden = index === 28 && entry.pins === 0 && entry.fault && (down !== null ? down === 8 : standing === 1);
    const odd = down === 0 ? "zero" : down === 1 ? "one" : null;
    throws.push({
      index,
      pins: entry.pins,
      fault: entry.fault,
      picture,
      before,
      down,
      byPicture,
      mismatch,
      two,
      golden,
      nearGolden: index === 28 && !golden && (down !== null ? down === 8 : standing - entry.pins === 1),
      odd,
    });
    standing = index < 15 ? 9 : Math.max(0, standing - entry.pins);
    previous = picture;
  });
  const volle = set.throws.slice(0, 15).reduce((sum, entry) => sum + entry.pins, 0);
  const abraeumer = set.throws.slice(15, 30).reduce((sum, entry) => sum + entry.pins, 0);
  const faults = set.throws.filter((entry) => entry.fault).length;
  if (set.throws.length !== 30) warnings.push(`${set.throws.length} statt 30 Würfe gelesen.`);
  if (set.volle !== null && set.volle !== volle) warnings.push(`Volle ergeben ${volle}, auf dem Zettel steht ${set.volle}.`);
  if (set.abraeumer !== null && set.abraeumer !== abraeumer) warnings.push(`Abräumer ergeben ${abraeumer}, auf dem Zettel steht ${set.abraeumer}.`);
  const mismatches = throws.filter((entry) => entry.mismatch).length;
  if (mismatches > 0) warnings.push(`${mismatches === 1 ? "1 Wurf passt" : `${mismatches} Würfe passen`} nicht zum Kegelbild.`);
  return { throws, volle, abraeumer, faults, warnings };
}

export type SheetResult = {
  twos: number;
  golden: number;
  // Where they happened, e.g. "Satz 3, Wurf 6", for checking against the paper.
  twoAt: string[];
  goldenAt: string[];
  oddAt: { at: string; kind: "zero" | "one" }[];
  mismatches: number;
  warnings: string[];
};

export function analyzeSheet(sets: SheetSet[]): SheetResult {
  const result: SheetResult = { twos: 0, golden: 0, twoAt: [], goldenAt: [], oddAt: [], mismatches: 0, warnings: [] };
  sets.forEach((set, index) => {
    const label = `Satz ${index + 1}`;
    const check = checkSet(set);
    for (const entry of check.throws) {
      const at = `${label}, Wurf ${entry.index + 1}`;
      if (entry.two) {
        result.twos += 1;
        result.twoAt.push(at);
      }
      if (entry.golden) {
        result.golden += 1;
        result.goldenAt.push(at);
      }
      if (entry.odd) result.oddAt.push({ at, kind: entry.odd });
      if (entry.mismatch) result.mismatches += 1;
    }
    result.warnings.push(...check.warnings.map((warning) => `${label}: ${warning}`));
  });
  return result;
}

// --- Reading results ------------------------------------------------------------

// What the AI reads from a Spielbericht, already checked (see ai.ts).
export type ReportPlayer = {
  name: string;
  sets: { volle: number; abr: number; fe: number; ges: number; sp: number }[];
  errors: number;
  total: number;
  mp: number | null;
  mass: boolean;
  substitute: boolean;
  // For a substitute: the Satz (2 to 4) they came in at; null if unknown.
  enteredSet: number | null;
};

export type Report = {
  season: string;
  matchday: number | null;
  date: string | null;
  home: string;
  guest: string;
  ourSide: "home" | "guest" | "unknown";
  players: ReportPlayer[];
  warnings: string[];
};

export type ThrowSheet = { name: string; sets: SheetSet[] };

// A substitute shares the block of the player before them: both keep the
// block's Kegel and Mannschaftspunkt, the Fehler go to whoever threw the
// Satz, and the Durchgänge decide the general costs (see feesOf). Unknown
// when they came in: after 2 Durchgänge. Anyone not among the Stammspieler
// is an Aushilfe and pays nothing.
export function linesFromReport(report: Report, regulars: string[] = []): Line[] {
  const lines: Line[] = [];
  let previous: ReportPlayer | null = null;
  for (const player of report.players) {
    const starter = lines.at(-1);
    if (player.substitute && starter && previous && !starter.half) {
      const entered = player.enteredSet !== null && player.enteredSet >= 2 && player.enteredSet <= 4 ? player.enteredSet : 3;
      const starterSets = entered - 1;
      const blockErrors = starter.errors;
      const starterErrors =
        previous.sets.length === 4 ? previous.sets.slice(0, starterSets).reduce((sum, set) => sum + set.fe, 0) : blockErrors;
      starter.half = true;
      starter.sets = starterSets;
      starter.errors = Math.min(blockErrors, starterErrors);
      lines.push({
        ...starter,
        name: player.name,
        mass: player.mass,
        errors: Math.max(0, blockErrors - starterErrors),
        sets: 4 - starterSets,
        guest: !isRegular(player.name, regulars),
      });
      previous = null;
      continue;
    }
    previous = player;
    lines.push({
      name: player.name,
      started: true,
      errors: player.errors,
      total: player.total,
      mp: player.mp,
      mass: player.mass,
      twos: 0,
      golden: 0,
      sheet: false,
      conduct: false,
      late: false,
      half: false,
      sets: null,
      guest: !isRegular(player.name, regulars),
      wurfschein: [],
    });
  }
  return lines;
}

export const emptyLine = (name = ""): Line => ({
  name,
  started: true,
  errors: 0,
  total: null,
  mp: null,
  mass: false,
  twos: 0,
  golden: 0,
  sheet: false,
  conduct: false,
  late: false,
  half: false,
  sets: null,
  guest: false,
  wurfschein: [],
});

// Season from a date: from July on it is the next season, "2026-27".
export function seasonOf(date: string | null) {
  const day = date ? new Date(`${date}T12:00:00`) : new Date();
  const year = day.getFullYear();
  const start = day.getMonth() >= 6 ? year : year - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, "0")}`;
}

export function cleanRates(input: Partial<Rates> | null | undefined): Rates {
  const rates = { ...defaultRates };
  for (const key of Object.keys(defaultRates) as (keyof Rates)[]) {
    const value = Math.round(Number(input?.[key]));
    if (Number.isFinite(value) && value >= 0 && value <= 100_00) rates[key] = value;
  }
  return rates;
}

const count = (value: unknown, max: number) => Math.max(0, Math.min(max, Math.round(Number(value) || 0)));

export function cleanLine(input: Partial<Line>): Line {
  const total = input.total === null || input.total === undefined || String(input.total) === "" ? null : count(input.total, 1200);
  const mp = input.mp === null || input.mp === undefined ? null : [0, 0.5, 1].includes(Number(input.mp)) ? Number(input.mp) : null;
  return {
    name: String(input.name ?? "").trim().slice(0, 80),
    started: input.started !== false,
    errors: count(input.errors, 99),
    total,
    mp,
    mass: input.mass === true,
    twos: count(input.twos, 99),
    golden: count(input.golden, 9),
    sheet: input.sheet === true,
    conduct: input.conduct === true,
    late: input.late === true,
    half: input.half === true,
    sets: input.half === true && [1, 2, 3].includes(Number(input.sets)) ? Number(input.sets) : null,
    guest: input.guest === true,
    wurfschein: cleanSheet(input.wurfschein),
  };
}

const nullableCount = (value: unknown, max: number) =>
  value === null || value === undefined || value === "" ? null : count(value, max);

export function cleanSheet(input: unknown): SheetSet[] {
  if (!Array.isArray(input)) return [];
  return input.slice(0, 4).map((raw) => {
    const set = (raw ?? {}) as Partial<Record<keyof SheetSet, unknown>>;
    const throws = (Array.isArray(set.throws) ? set.throws : []).slice(0, 30).map((value) => {
      const entry = (value ?? {}) as Partial<Record<keyof Throw, unknown>>;
      const picture = parsePicture(typeof entry.picture === "string" ? entry.picture : null);
      return { pins: count(entry.pins, 9), fault: entry.fault === true, picture: picture ? pictureOf(picture) : null };
    });
    return {
      throws,
      volle: nullableCount(set.volle, 135),
      abraeumer: nullableCount(set.abraeumer, 135),
      gesamt: nullableCount(set.gesamt, 270),
      fehlwurf: nullableCount(set.fehlwurf, 30),
    };
  });
}

export function cleanRegulars(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of input.slice(0, 60)) {
    const name = String(value ?? "").trim().slice(0, 80);
    const key = nameKey(name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out;
}
