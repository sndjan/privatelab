// Names, icons and categories of all modules, without their pages, so client
// components (like the header) can use them. Pages of live modules are
// attached in registry.ts. Planned modules are ideas that only exist here:
// admins see them on the dashboard, marked as not implemented.

export const categories = [
  { id: "alltag", name: "Alltag & Finanzen" },
  { id: "sammlungen", name: "Listen & Sammlungen" },
  { id: "kreativ", name: "Kreativ & Erinnerungen" },
  { id: "spiele", name: "Spiele" },
  { id: "lernen", name: "Lernen & Wissen" },
] as const;

export type CategoryId = (typeof categories)[number]["id"];

export type ModuleMeta = {
  id: string;
  name: string;
  description: string;
  icon: string;
  category: CategoryId;
  status: "live" | "planned";
};

export const moduleMeta: ModuleMeta[] = [
  // Alltag & Finanzen
  {
    id: "fire",
    name: "FIRE",
    description: "Vermögen, Sparquote und der Weg zur finanziellen Unabhängigkeit.",
    icon: "🔥",
    category: "alltag",
    status: "live",
  },
  {
    id: "packing",
    name: "Packliste",
    description: "Abhaken wie in einer Notiz: Listen für die Fahrt zwischen Zuhause und Uni, plus Inventar.",
    icon: "🧳",
    category: "alltag",
    status: "live",
  },
  {
    id: "worktime",
    name: "Arbeitszeit-Tracker",
    description: "Überstunden, Wochenübersicht und Urlaubsplanung mit Kalender-Häkchen.",
    icon: "⏱️",
    category: "alltag",
    status: "live",
  },
  {
    id: "kanzlei",
    name: "Kanzlei-Planer",
    description: "Aufträge und Aufgaben einer Steuerkanzlei, Tagesplan und Wochenvorschau mit KI, Chat für schnelle Meldungen.",
    icon: "🗂️",
    category: "alltag",
    status: "live",
  },
  {
    id: "tennis",
    name: "Tennistraining",
    description: "Trainingsstunden in 5 Minuten planen: Übungen mit Skizze, Lieblingsspiele pro Gruppe, Live-Ansicht und Ausdruck.",
    icon: "🎾",
    category: "alltag",
    status: "live",
  },
  {
    id: "waste",
    name: "Mülltrenn-Hilfe",
    description: "Foto machen, die KI sagt, in welche Tonne es gehört, nach den Regeln deines Wohnorts.",
    icon: "♻️",
    category: "alltag",
    status: "live",
  },
  {
    id: "events",
    name: "Ereignis-Tracker",
    description: "Festhalten, wann etwas passiert: krank, Fleisch gegessen, Sport … mit Kalender, Statistik und Zielen.",
    icon: "📌",
    category: "alltag",
    status: "live",
  },
  {
    id: "sport",
    name: "Sport",
    description: "Laufen, Erholung und Gym aus Garmin und Hevy, mit Wochen-Check gegen den Trainingsplan.",
    icon: "🏃",
    category: "alltag",
    status: "live",
  },
  {
    id: "weight",
    name: "Gewicht-Challenge",
    description: "Gemeinsam ab- oder zunehmen: Gewicht, Körperwerte und Maße für alle eintragen, mit Rangliste und Verlauf.",
    icon: "⚖️",
    category: "alltag",
    status: "live",
  },
  {
    id: "gym",
    name: "Gym Challenge",
    description: "3× pro Woche ins Gym, ein Jahr lang: Foto als Beweis, Wochenboard, Chat mit Reaktionen, Erinnerungen und Statistik.",
    icon: "🏋️",
    category: "alltag",
    status: "live",
  },
  {
    id: "fokus",
    name: "Fokusküche",
    description: "Fokus-Timer, der nebenbei ein Menü kocht: 3 × 45 Minuten, dazwischen 15 Minuten Tee.",
    icon: "🍳",
    category: "alltag",
    status: "live",
  },
  {
    id: "zeitfenster",
    name: "TimeYourTube",
    description: "Zeit für YouTube wählen, und du siehst nur Videos aus deiner Liste, die noch hineinpassen.",
    icon: "⏳",
    category: "alltag",
    status: "live",
  },
  {
    id: "pomodoro",
    name: "Pomodoro",
    description: "Schlichter Pomodoro-Timer mit eigenen Zeiten, 20-20-20-, Trink- und Lüft-Erinnerung und Mini-Fenster.",
    icon: "🍅",
    category: "alltag",
    status: "live",
  },
  {
    id: "kegeln",
    name: "Kegelkasse",
    description: "Spielbericht und Wurfschein abfotografieren: Fehler, Zweier, Goldene und Maß werden zur Tabelle, wer was in die Kasse zahlt.",
    icon: "🎳",
    category: "alltag",
    status: "live",
  },
  {
    id: "tvb",
    name: "TV Bellenberg",
    description: "Prototyp der neuen Vereinsseite des Tennisvereins: Startseite, Mannschaften, Verein und ein Admin-Bereich für News.",
    icon: "🏟️",
    category: "alltag",
    status: "live",
  },
  {
    id: "health",
    name: "Gesundheit-Dashboard",
    description: "Schlaf, Sport, Gewicht und andere Gesundheitswerte im Überblick.",
    icon: "❤️",
    category: "alltag",
    status: "planned",
  },
  {
    id: "challenges",
    name: "Challenges",
    description: "Raum mit Freunden öffnen und gegeneinander antreten, z. B. 3× pro Woche Gym, sonst Spende.",
    icon: "🏆",
    category: "alltag",
    status: "planned",
  },

  // Listen & Sammlungen
  {
    id: "books",
    name: "Bücherregal",
    description: "Leseliste, Fortschritt, Bewertungen und Zitate.",
    icon: "📚",
    category: "sammlungen",
    status: "planned",
  },
  {
    id: "gifts",
    name: "Geschenke-Liste",
    description: "Geschenkideen für andere: für wen, zu welchem Anlass, schon besorgt?",
    icon: "🎁",
    category: "sammlungen",
    status: "planned",
  },
  {
    id: "wishlist",
    name: "Wunsch-Liste",
    description: "Link einfügen, die KI füllt Preis und Bild aus. Teilen per Link: Gäste reservieren ohne Anmeldung.",
    icon: "⭐",
    category: "sammlungen",
    status: "live",
  },
  {
    id: "games",
    name: "Spielesammlung",
    description: "Welche Spiele ich habe, mit wem ich sie gespielt habe und wie sie mir gefallen.",
    icon: "🎲",
    category: "sammlungen",
    status: "planned",
  },
  {
    id: "coding-projects",
    name: "Coding-Projekte",
    description: "Ideen und laufende Programmierprojekte mit Status und Links.",
    icon: "💻",
    category: "sammlungen",
    status: "planned",
  },

  // Kreativ & Erinnerungen
  {
    id: "visionboard",
    name: "Visionboard",
    description: "Ziele und Träume als Board aus Bildern und Notizen.",
    icon: "🌄",
    category: "kreativ",
    status: "planned",
  },
  {
    id: "journal",
    name: "Digital Journal",
    description: "Ein digitales Tagebuch mit einem Eintrag pro Tag.",
    icon: "📓",
    category: "kreativ",
    status: "planned",
  },
  {
    id: "daily-collage",
    name: "Daily Images to Collage",
    description: "Jeden Tag ein Bild, daraus wird nach und nach eine Collage.",
    icon: "🖼️",
    category: "kreativ",
    status: "planned",
  },

  // Spiele
  {
    id: "nochmal",
    name: "Noch-mal-Blätter",
    description: "Eigene Spielblätter für das Würfelspiel „Noch mal!“ generieren, von Hand anpassen und ausdrucken, klein oder groß.",
    icon: "🎲",
    category: "spiele",
    status: "live",
  },
  {
    id: "crossword",
    name: "Kreuzworträtsel",
    description: "Kleine Kreuzworträtsel mit persönlichen Begriffen, jedes hinter einem geheimen Link, mit QR-Codes zum Ausdrucken.",
    icon: "🧩",
    category: "spiele",
    status: "live",
  },
  {
    id: "games-olympics",
    name: "Spiele-Olympiade",
    description: "Turnier mit Freunden: Disziplinen, Teams, Punkte und Rangliste.",
    icon: "🏅",
    category: "spiele",
    status: "planned",
  },
  {
    id: "escape-room",
    name: "Escape Room Website",
    description: "Ein Escape Room im Browser: Rätsel lösen, Raum für Raum.",
    icon: "🔐",
    category: "spiele",
    status: "planned",
  },
  {
    id: "enigma",
    name: "Enigma",
    description: "Ein Rätsel- und Verschlüsselungsspiel rund um die Enigma.",
    icon: "⚙️",
    category: "spiele",
    status: "planned",
  },
  {
    id: "easy-to-hard",
    name: "Easy to Hard Game",
    description: "Ein Spiel, bei dem die Fragen von leicht nach schwer immer härter werden.",
    icon: "📈",
    category: "spiele",
    status: "planned",
  },
  {
    id: "hitster-countries",
    name: "Hitster mit Ländern",
    description: "Wie Hitster, nur mit Ländern statt Songs: richtig einordnen und Karten sammeln.",
    icon: "🌍",
    category: "spiele",
    status: "planned",
  },
  {
    id: "guess-the-fame",
    name: "Guess the Fame",
    description: "Berühmte Personen erraten.",
    icon: "🌟",
    category: "spiele",
    status: "planned",
  },
  {
    id: "coding-clicker",
    name: "Coding Clicker",
    description: "Ein Clicker-Spiel, bei dem man nach und nach die Seite freischaltet.",
    icon: "🖱️",
    category: "spiele",
    status: "planned",
  },

  // Lernen & Wissen
  {
    id: "thesis",
    name: "Bachelorarbeit",
    description: "Thema, Phasen, To-dos mit Deadline, Arbeitslog, Quellen in APA 7 und BibLaTeX, Besprechungsprotokolle.",
    icon: "🎓",
    category: "lernen",
    status: "live",
  },
  {
    id: "anki-generator",
    name: "AI Anki Generator",
    description: "Karteikarten für Anki per KI aus Texten und Notizen erzeugen.",
    icon: "🧠",
    category: "lernen",
    status: "planned",
  },
  {
    id: "city-history",
    name: "History of City / Reisefakten",
    description: "Geschichte und spannende Fakten zu Städten, zum Beispiel für Reisen.",
    icon: "🏛️",
    category: "lernen",
    status: "planned",
  },
];
