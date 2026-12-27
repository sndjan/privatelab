"use client";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { formatEuro, parsePicture } from "./data";
import { useKegelnData } from "./store";
import { PinDiagram } from "./ui";

type Example = { picture: string; num: number; pins: number; fault?: boolean; verdict: string; why: string; tone: "yes" | "no" | "red" | "plain" };

// The pictures that decide, as on the Wurfschein (x = down, o = standing).
const examples: { title: string; tone: string; lead: string; conds: string[]; ex: Example[] }[] = [
  {
    title: "Goldener",
    tone: "text-yellow-800 dark:text-yellow-400",
    lead: "Nur wenn alle vier zutreffen:",
    conds: ["29. Wurf (der vorletzte beim Abräumen)", "Ergebnis 0", "F (Fehlwurf) steht dran", "Bild: 8 schwarz, 1 weiß"],
    ex: [
      { picture: "xxxxoxxxx", num: 29, pins: 0, fault: true, verdict: "zählt", why: "alle vier erfüllt", tone: "yes" },
      { picture: "xxxxxxxox", num: 29, pins: 1, verdict: "zählt nicht", why: "einer gefallen", tone: "no" },
      { picture: "xxxxoxxxx", num: 28, pins: 0, fault: true, verdict: "zählt nicht", why: "falscher Wurf", tone: "no" },
    ],
  },
  {
    title: "Zweier",
    tone: "text-foreground",
    lead: "Nur das Bild entscheidet:",
    conds: ["7 weiß, 2 schwarz", "egal, wo die zwei liegen", "egal, ob Volle oder Abräumen"],
    ex: [
      { picture: "xxooooooo", num: 6, pins: 2, verdict: "zählt", why: "Volle", tone: "yes" },
      { picture: "oooxooxoo", num: 19, pins: 2, verdict: "zählt", why: "Abräumen", tone: "yes" },
      { picture: "xxxooxxoo", num: 21, pins: 2, verdict: "zählt nicht", why: "Bild zeigt 5 schwarz", tone: "no" },
    ],
  },
  {
    title: "Auffällig",
    tone: "text-red-700 dark:text-red-400",
    lead: "Beim Prüfen groß und rot, kostet nichts:",
    conds: ["kompletter 0er: alle 9 weiß", "nur 1 Kegel: 1 schwarz, 8 weiß"],
    ex: [
      { picture: "ooooooooo", num: 7, pins: 0, verdict: "rot markiert", why: "kompletter 0er", tone: "red" },
      { picture: "ooooxoooo", num: 11, pins: 1, verdict: "rot markiert", why: "nur 1 Kegel", tone: "red" },
      { picture: "oooxxoooo", num: 4, pins: 2, verdict: "kein Hinweis", why: "normaler Zweier", tone: "plain" },
    ],
  },
];

const exampleTone = {
  yes: "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300",
  no: "bg-background text-red-700 dark:text-red-400",
  red: "border-red-300 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300",
  plain: "bg-background text-muted-foreground",
};

// How the app calculates, in the team's words, with the amounts from the
// settings. Keep in step with feesOf and analyzeSheet in data.ts.
export function RulesView() {
  const { settings } = useKegelnData();
  const { rates, threshold, team } = settings;
  const rules = [
    { cents: rates.start, title: "Startgebühr", amount: formatEuro(rates.start), text: "Jeder, der gespielt hat." },
    {
      cents: rates.point,
      title: "Punkt verloren",
      amount: formatEuro(rates.point),
      text: `Bei 0 Mannschaftspunkten laut Spielbericht. Unentschieden (0,5 Punkte) kostet die Hälfte, ${formatEuro(Math.round(rates.point / 2))}.`,
    },
    {
      cents: rates.mass,
      title: "Maß",
      amount: formatEuro(rates.mass),
      text: "Wenn auf dem Spielbericht ein handschriftliches „M“ neben dem Namen steht.",
    },
    {
      cents: rates.error,
      title: "Fehler",
      amount: `${formatEuro(rates.error)} pro Fehlwurf`,
      text: "Die Fehler-Summe vom Spielbericht, alle 4 Durchgänge zusammen.",
    },
    {
      cents: rates.under,
      title: `Unter ${threshold} Kegel`,
      amount: formatEuro(rates.under),
      text: `Wenn das Gesamtergebnis unter ${threshold} liegt: ${threshold - 1} kostet, ${threshold} nicht.`,
    },
    {
      cents: rates.two,
      title: "Zweier",
      amount: `${formatEuro(rates.two)} pro Stück`,
      text: "Wenn das Kegelbild auf dem Wurfschein 7 weiße und 2 schwarze Kegel zeigt, egal wo und ob in die Vollen oder beim Abräumen.",
    },
    {
      cents: rates.golden,
      title: "Goldener",
      amount: `${formatEuro(rates.golden)} pro Stück`,
      text: "29. Wurf, Ergebnis 0 mit F (Fehlwurf), und das Bild zeigt 8 schwarze und 1 weißen Kegel.",
    },
    {
      cents: rates.conduct,
      title: "Unsportliches Verhalten",
      amount: formatEuro(rates.conduct),
      text: "Kreuzt man beim Spieler von Hand an.",
    },
    {
      cents: rates.late,
      title: "Zu spät gekommen",
      amount: formatEuro(rates.late),
      text: "Kreuzt man beim Spieler von Hand an.",
    },
  ]
    // A fee switched off in the settings (0 €) isn't charged, so it isn't listed.
    .filter((rule) => rule.cents > 0);

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>So wird gerechnet</CardTitle>
          <CardDescription>Pro Spieler und Spiel. Die Beträge stellst du in den Einstellungen ein.</CardDescription>
        </CardHeader>
        <CardContent>
          <ol className="divide-y">
            {rules.map((rule, index) => (
              <li key={rule.title} className="flex gap-3 py-3 first:pt-0 last:pb-0">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold tabular-nums">
                  {index + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <span className="font-medium">{rule.title}</span>
                    <span className="text-sm font-semibold tabular-nums">{rule.amount}</span>
                  </p>
                  <p className="mt-0.5 text-sm text-muted-foreground">{rule.text}</p>
                </div>
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>So erkennt die App Goldene und Zweier</CardTitle>
          <CardDescription>
            Sie liest das Kegelbild über jedem Wurf direkt ab: ● gefallen, ○ steht noch. Ein falsch gelesener Wurf zieht so keine weiteren
            Fehler nach sich.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {examples.map((rule) => (
            <section key={rule.title} className="space-y-3">
              <div>
                <h3 className={cn("text-base font-semibold", rule.tone)}>{rule.title}</h3>
                <p className="text-sm text-muted-foreground">{rule.lead}</p>
                <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm">
                  {rule.conds.map((cond) => (
                    <li key={cond}>{cond}</li>
                  ))}
                </ul>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {rule.ex.map((example) => (
                  <div key={example.why} className={cn("flex flex-col items-center gap-0.5 rounded-xl border px-1 py-2.5 text-center", exampleTone[example.tone])}>
                    <PinDiagram picture={parsePicture(example.picture)} className="w-12 rounded-lg border bg-background" />
                    <span className="font-mono text-[11px] text-muted-foreground">
                      {example.num} <b className="text-sm text-foreground">{example.pins}</b>
                      <b className={cn("text-foreground", !example.fault && "invisible")}>F</b>
                    </span>
                    <span className="text-xs font-bold">{example.verdict}</span>
                    <span className="text-[11px] leading-tight text-muted-foreground">{example.why}</span>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Gut zu wissen</CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="list-disc space-y-2 pl-5 text-sm text-muted-foreground">
            <li>Zweier und Goldene stehen nur auf dem Wurfschein. Ohne Wurfschein, etwa auswärts, trägst du sie von Hand ein.</li>
            <li>Gezählt werden nur unsere Spieler (Name enthält „{team}“), egal ob Heim oder Gast.</li>
            <li>
              Aushilfen zahlen nichts: Wer nicht in der Stammspieler-Liste (Einstellungen) steht, wird beim Einlesen als Aushilfe markiert. Beim
              Prüfen lässt sich das pro Spiel umstellen. Ohne Liste zahlen alle.
            </li>
            <li>
              Auswechslung: Fehler, Zweier, Goldene und Maß zahlt jeder für seine eigenen Würfe. Die allgemeinen Kosten des Blocks
              (Startgebühr, Punkt verloren, unter {threshold}) gehen nach Durchgängen: 2 zu 2 teilen sich beide, wer 3 Durchgänge gespielt hat,
              zahlt sie allein. Bei einem Wechsel mit einer Aushilfe zahlt der Stammspieler sie komplett. Unsportlich und zu spät zahlt jeder
              selbst und ganz.
            </li>
            <li>Gespeicherte Spiele behalten die Beträge, mit denen sie eingelesen wurden.</li>
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
