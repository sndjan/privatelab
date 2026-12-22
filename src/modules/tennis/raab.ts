// The "Schlag den Raab" lesson: the games, the draw, and the running match.
// The match is kept in localStorage, so it survives a reload and works on a
// court without reception. Every device has its own.

export const levels = [
  { id: "easy", name: "Leicht" },
  { id: "medium", name: "Mittel" },
  { id: "hard", name: "Schwer" },
] as const;

export type Level = (typeof levels)[number]["id"];

export type RaabGame = {
  id: string;
  name: string;
  // The rules as played on "Mittel".
  rules: string;
  // What changes on the other two levels.
  easy: string;
  hard: string;
  // The coach's handicap when playing along. Missing = the coach is needed to
  // feed the balls, so the game doesn't come up then.
  trainer?: string;
  // The most players it works for, the coach included; missing = any number.
  maxPlayers?: number;
};

export const raabGames: RaabGame[] = [
  {
    id: "zwei-schlaeger",
    name: "2 Schläger, 2 Bälle",
    rules: "Jeder hat 2 Schläger mit je einem Ball drauf. Wer die meisten Ballkontakte schafft, gewinnt.",
    easy: "Nur 1 Schläger und 1 Ball.",
    hard: "Dabei gehen, stehen bleiben gilt nicht.",
    trainer: "Du tippst abwechselnd mit beiden Schlägerseiten.",
  },
  {
    id: "anschnibbeln",
    name: "Anschnibbeln",
    rules: "Trefferzonen mit 1 bis 3 Punkten. Ball anschnibbeln, die meisten Punkte gewinnen.",
    easy: "Größere Zonen, näher dran.",
    hard: "Kleinere Zonen, weiter weg.",
    trainer: "Für dich zählt nur die 3er-Zone.",
  },
  {
    id: "ausrollen",
    name: "Ausrollen",
    rules: "Ball Richtung Netz rollen. Wer am nächsten ans Netz kommt, ohne es zu berühren, gewinnt.",
    easy: "Von der T-Linie, 3 Versuche, der beste zählt.",
    hard: "Von der Grundlinie, nur 1 Versuch.",
    trainer: "Du rollst mit der schwachen Hand.",
  },
  {
    id: "huetchen-drehen",
    name: "Hütchen drehen",
    rules: "Jeder hat eine Farbe. 30 Sekunden Hütchen umdrehen. Wessen Farbe am Ende häufiger oben ist, gewinnt.",
    easy: "Weniger Hütchen, eng beieinander.",
    hard: "Hütchen weit verteilen, 45 Sekunden.",
    trainer: "Du drehst nur mit einer Hand.",
    maxPlayers: 4,
  },
  {
    id: "korb",
    name: "Der Korb",
    rules: "Ball per Aufsetzer in den Korb werfen. Wer zuerst trifft, gewinnt.",
    easy: "Nah am Korb, auch ohne Aufsetzer.",
    hard: "Weiter weg und mit der schwachen Hand werfen.",
    trainer: "Du wirfst von doppelt so weit weg.",
  },
  {
    id: "dodge-ball",
    name: "Dodge Ball",
    rules: "Du spielst Bälle auf die Spieler. Wer den meisten Bällen ausweicht, gewinnt.",
    easy: "Langsame Bälle, viel Platz zum Ausweichen.",
    hard: "Kleines Feld und Bälle schnell hintereinander.",
  },
  {
    id: "triple-touch",
    name: "Triple Touch",
    rules: "Bis 5. Ball 1x oder 2x stoppen, dann rüberspielen. Nicht vor der Markierung stoppen.",
    easy: "Bis 3, der Ball darf öfter gestoppt werden.",
    hard: "Genau 1x stoppen, dann rüberspielen.",
    trainer: "Du spielst nur mit der Rückhand.",
    maxPlayers: 2,
  },
  {
    id: "drehwurm",
    name: "Drehwurm",
    rules:
      "Kopf auf den Schläger, 10 Runden um sich selbst drehen, dann schlagen. Trefferzonen 1 bis 3 Punkte, 3 Schläge. Die meisten Punkte gewinnen.",
    easy: "Nur 5 Runden drehen.",
    hard: "Vor jedem Schlag neu drehen.",
    trainer: "Für dich zählt nur die 3er-Zone.",
  },
  {
    id: "sternlauf",
    name: "Sternlauf",
    rules: "5 Bälle in den Ecken des Kleinfelds verteilt. Einzeln holen und auf den Schläger legen. Die schnellste Zeit gewinnt.",
    easy: "Nur 3 Bälle.",
    hard: "Danach alle 5 Bälle einzeln zurückbringen.",
    trainer: "Du holst 2 Bälle mehr.",
  },
  {
    id: "falsche-hand",
    name: "Falsche Hand Schlag",
    rules: "Mit der schwachen Hand in Trefferzonen (1 bis 3 Punkte) schlagen. Die meisten Punkte gewinnen.",
    easy: "Ball selbst fallen lassen, große Zonen.",
    hard: "Von der Grundlinie, kleine Zonen.",
    trainer: "Für dich zählt nur die 3er-Zone.",
  },
  {
    id: "bouncer",
    name: "Bouncer",
    rules:
      "Du spielst aus dem Kleinfeld zu. Einmal mit dem Schläger hochtippen, dann rüberschlagen und eine Zone treffen. Trefferzonen 1 bis 3 Punkte, die meisten Punkte gewinnen.",
    easy: "Beliebig oft hochtippen, große Zonen.",
    hard: "Zweimal hochtippen, kleine Zonen.",
  },
  {
    id: "netzroller",
    name: "Netzroller",
    rules: "Wer zuerst einen Netzroller schafft, gewinnt. Ball im Netz kostet ein Leben, jeder hat 2 Leben.",
    easy: "Nah am Netz, 4 Leben.",
    hard: "Von der T-Linie, nur 1 Leben.",
    trainer: "Du spielst von der Grundlinie.",
  },
  {
    id: "punktboccia",
    name: "Punktboccia",
    rules: "Bälle in kleine Felder rollen. Grün 2 Punkte, schwarz 1 Punkt. Die meisten Punkte gewinnen.",
    easy: "Größere Felder, näher dran.",
    hard: "Weiter weg und mit der schwachen Hand rollen.",
    trainer: "Für dich zählt nur Grün.",
  },
  {
    id: "reaktion",
    name: "Reaktion",
    rules:
      "Der Spieler steht mit dem Rücken zu dir. Auf „Go“ umdrehen, der Ball kommt und muss rübergespielt werden. Trefferzonen 1 bis 3 Punkte, die meisten Punkte gewinnen.",
    easy: "„Go“ früh rufen, Hauptsache der Ball kommt rüber.",
    hard: "„Go“ erst rufen, wenn der Ball schon fliegt.",
  },
  {
    id: "gelbe-zone",
    name: "Gelbe Zone",
    rules: "Wer die meisten Bälle in die Zone spielt, gewinnt.",
    easy: "Große Zone.",
    hard: "Kleine Zone.",
    trainer: "Du spielst nur mit der Rückhand.",
  },
  {
    id: "strasse",
    name: "Straße überqueren",
    rules: "Du rollst Bälle quer durchs Feld. Wer zuerst einen rollenden Ball trifft, gewinnt.",
    easy: "Langsam rollen, näher dran.",
    hard: "Schnell rollen, weiter weg.",
  },
  {
    id: "tic-tac-toe",
    name: "Tic-Tac-Toe",
    rules:
      "Ball in eine Zone rollen. Bei einem Treffer darf man ein Hütchen ins Tic-Tac-Toe-Feld setzen. Drei in einer Reihe gewinnt.",
    easy: "Große Zone, näher dran.",
    hard: "Kleine Zone, weiter weg.",
    trainer: "Du rollst mit der schwachen Hand.",
    maxPlayers: 2,
  },
  {
    id: "aufschlag-treffer",
    name: "Aufschlag-Treffer",
    rules: "10 Aufschläge. Wer mehr ins Feld trifft, gewinnt.",
    easy: "Von der T-Linie, das ganze Feld zählt.",
    hard: "Von der Grundlinie, nur das diagonale Aufschlagfeld zählt.",
    trainer: "Du hast nur 5 Aufschläge.",
  },
  {
    id: "zeitstoppen",
    name: "Zeitstoppen",
    rules: "Handy-Stoppuhr auf 5 Sekunden schätzen. So nah wie möglich ran, wer drüber ist, hat verloren.",
    easy: "Drüber ist erlaubt, der kleinste Abstand gewinnt.",
    hard: "10 statt 5 Sekunden.",
    trainer: "Du musst 15 Sekunden treffen.",
  },
  {
    id: "stopper-laufen",
    name: "Stopper laufen",
    rules: "Du spielst einen Stoppball. Die Spieler müssen hinlaufen und ihn reinspielen. Wer mehr schafft, gewinnt.",
    easy: "Start an der T-Linie, hoher Stopp.",
    hard: "Start an der Grundlinie, flacher Stopp.",
  },
];

export const gameById = (id: string) => raabGames.find((game) => game.id === id);

export const levelRule = (game: RaabGame, level: Level) => (level === "medium" ? "" : game[level]);

export const maxPlayers = 8;

export type Match = {
  // The kids. An empty name shows as "Kind 1", "Kind 2", …
  players: { name: string; score: number }[];
  // Whether the coach plays along, and the coach's points.
  trainer: boolean;
  trainerScore: number;
  level: Level;
  // Whether the wheel makes sounds.
  sound: boolean;
  // Games switched off in the list.
  off: string[];
  // The game of every round so far, the running round last.
  rounds: string[];
  // Games that don't come up again until every other one had its turn.
  used: string[];
};

export const freshMatch: Match = {
  players: [
    { name: "", score: 0 },
    { name: "", score: 0 },
  ],
  trainer: false,
  trainerScore: 0,
  level: "medium",
  sound: true,
  off: [],
  rounds: [],
  used: [],
};

// Why a game can't be played with these players; "" = it can.
export function misfit(game: RaabGame, match: Match): string {
  if (match.trainer && !game.trainer) return "du musst zuspielen";
  if (game.maxPlayers && match.players.length + (match.trainer ? 1 : 0) > game.maxPlayers) {
    return game.maxPlayers === 2 ? "nur zu zweit" : `bis ${game.maxPlayers} Personen`;
  }
  return "";
}

// One kid alone needs the coach as an opponent …
export function removeLastPlayer(match: Match): Match {
  const players = match.players.slice(0, -1);
  return players.length ? { ...match, players, trainer: match.trainer || players.length === 1 } : match;
}

// … and without the coach there have to be two.
export function setTrainer(match: Match, trainer: boolean): Match {
  const players = !trainer && match.players.length === 1 ? [...match.players, { name: "", score: 0 }] : match.players;
  return { ...match, players, trainer };
}

// The games that can come up with these players.
export const poolOf = (match: Match) => raabGames.filter((game) => !misfit(game, match) && !match.off.includes(game.id));

// A random game nobody had yet. Once all had their turn, all are back in,
// just not the same one twice in a row. null = no game fits.
export function drawGame(match: Match, random: () => number = Math.random): RaabGame | null {
  const pool = poolOf(match);
  const fresh = pool.filter((game) => !match.used.includes(game.id));
  const others = pool.filter((game) => game.id !== match.rounds.at(-1));
  const from = fresh.length ? fresh : others.length ? others : pool;
  return from[Math.floor(random() * from.length)] ?? null;
}

// Puts a drawn game on as the next round, or instead of the running one.
export function playGame(match: Match, id: string, replace: boolean): Match {
  const pool = poolOf(match).map((game) => game.id);
  const allUsed = pool.every((entry) => match.used.includes(entry));
  const used = allUsed ? match.used.filter((entry) => !pool.includes(entry)) : match.used;
  return {
    ...match,
    rounds: [...(replace ? match.rounds.slice(0, -1) : match.rounds), id],
    used: [...used, id],
  };
}

export function undoRound(match: Match): Match {
  const last = match.rounds.at(-1);
  return { ...match, rounds: match.rounds.slice(0, -1), used: match.used.filter((id) => id !== last) };
}

// --- Storage --------------------------------------------------------------------

const KEY = "tennis-raab";

function parseMatch(raw: string | null): Match {
  try {
    const value = (JSON.parse(raw ?? "null") ?? {}) as Partial<Match>;
    const ids = (list: unknown) =>
      Array.isArray(list) ? list.filter((id): id is string => typeof id === "string" && Boolean(gameById(id))) : [];
    const points = (score: unknown) => (Number.isInteger(score) ? Math.max(0, score as number) : 0);
    const players = (Array.isArray(value.players) ? value.players : []).slice(0, maxPlayers).map((player) => ({
      name: typeof player?.name === "string" ? player.name.slice(0, 30) : "",
      score: points(player?.score),
    }));
    const trainer = value.trainer === true;
    return {
      players: players.length >= (trainer ? 1 : 2) ? players : freshMatch.players,
      trainer,
      trainerScore: points(value.trainerScore),
      level: levels.find((level) => level.id === value.level)?.id ?? freshMatch.level,
      sound: value.sound !== false,
      off: ids(value.off),
      rounds: ids(value.rounds),
      used: ids(value.used),
    };
  } catch {
    return freshMatch;
  }
}

let match: Match | null = null;
const listeners = new Set<() => void>();

function changed() {
  for (const listener of listeners) listener();
}

export function getMatch(): Match {
  if (!match) {
    let raw = null;
    try {
      raw = localStorage.getItem(KEY);
    } catch {
      // Storage blocked: the match lasts until the page is closed.
    }
    match = parseMatch(raw);
  }
  return match;
}

export function updateMatch(change: (match: Match) => Match) {
  match = change(getMatch());
  try {
    localStorage.setItem(KEY, JSON.stringify(match));
  } catch {
    // See getMatch.
  }
  changed();
}

export function subscribeMatch(listener: () => void) {
  // Changed in another tab: read it again.
  const onStorage = (event: StorageEvent) => {
    if (event.key !== KEY) return;
    match = null;
    listener();
  };
  listeners.add(listener);
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}
