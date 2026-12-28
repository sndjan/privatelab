"use client";

import { CheckIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { centsToInput, cleanRegulars, columns, nameKey, parseEuro, type Rates } from "./data";
import { useKegelnData, useSaveSettings } from "./store";
import { Knob, press } from "./ui";

// Team name, threshold, amounts, the Stammspieler and short names. Amounts
// only apply to games read from now on; saved games keep theirs. Saving
// shows at once and is undone if the server says no.
export function SettingsView() {
  const { settings, games } = useKegelnData();
  const saveSettings = useSaveSettings();
  const [team, setTeam] = useState(settings.team);
  const [threshold, setThreshold] = useState(String(settings.threshold));
  const [rates, setRates] = useState<Record<keyof Rates, string>>(
    () => Object.fromEntries(columns.map((column) => [column.id, centsToInput(settings.rates[column.id])])) as Record<keyof Rates, string>,
  );
  const [nicknames, setNicknames] = useState(settings.nicknames);
  const [regulars, setRegulars] = useState<string[]>(settings.regulars);
  // Names typed in here before they played.
  const [added, setAdded] = useState<string[]>([]);
  const [newName, setNewName] = useState("");

  // Everyone who appears in a saved game or on the list, once.
  const players = useMemo(() => {
    const byKey = new Map<string, { name: string; games: number; guest: number }>();
    for (const game of games) {
      for (const line of game.lines) {
        const key = nameKey(line.name);
        const entry = byKey.get(key) ?? { name: line.name, games: 0, guest: 0 };
        entry.games += 1;
        if (line.guest) entry.guest += 1;
        byKey.set(key, entry);
      }
    }
    for (const name of [...settings.regulars, ...added]) {
      const key = nameKey(name);
      if (key && !byKey.has(key)) byKey.set(key, { name, games: 0, guest: 0 });
    }
    return [...byKey.entries()].sort((a, b) => a[1].name.localeCompare(b[1].name, "de"));
  }, [games, settings.regulars, added]);

  const regularKeys = new Set(regulars.map(nameKey));
  const regularCount = players.filter(([key]) => regularKeys.has(key)).length;

  const parsed = Object.fromEntries(columns.map((column) => [column.id, parseEuro(rates[column.id])])) as Record<keyof Rates, number | null>;
  const thresholdValue = Number(threshold);
  const valid =
    team.trim() && Number.isInteger(thresholdValue) && thresholdValue > 0 && Object.values(parsed).every((value) => value !== null);

  function toggle(name: string, on: boolean) {
    const key = nameKey(name);
    setRegulars((current) => (on ? cleanRegulars([...current, name]) : current.filter((entry) => nameKey(entry) !== key)));
  }

  function add() {
    const name = newName.trim();
    if (!nameKey(name)) return;
    setAdded((current) => [...current, name]);
    toggle(name, true);
    setNewName("");
  }

  function save() {
    if (!valid) return;
    saveSettings({
      team: team.trim(),
      threshold: thresholdValue,
      rates: parsed as Rates,
      nicknames,
      regulars: cleanRegulars(regulars),
    });
  }

  return (
    <div className="space-y-6 pb-24 sm:pb-0">
      <Card className="gap-4 overflow-hidden pb-0">
        <CardHeader>
          <CardTitle>Spieler der Ersten</CardTitle>
          <CardDescription>
            Nur Stammspieler zahlen in die Kasse. Wer nicht angehakt ist, gilt beim Einlesen automatisch als Aushilfe. Beim Prüfen eines Spiels
            lässt sich das für dieses Spiel ändern. Ist niemand angehakt, zahlen alle.
          </CardDescription>
          <p className="pt-1 text-sm font-medium tabular-nums">
            {regulars.length === 0 ? "Noch keine Liste: alle zahlen" : `${regularCount} Stammspieler · ${players.length - regularCount} Aushilfen`}
          </p>
        </CardHeader>
        <CardContent className="px-0">
          {players.length > 0 && (
            <ul className="divide-y border-t">
              {players.map(([key, player]) => {
                const on = regularKeys.has(key);
                const shown = regulars.length === 0 || on;
                return (
                  <li
                    key={key}
                    className={cn(
                      "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 px-4 py-2.5 transition-colors duration-200 sm:grid-cols-[minmax(0,1fr)_12rem_auto] sm:px-6",
                      !shown && "bg-sky-50/60 dark:bg-sky-950/20",
                    )}
                  >
                    <div className="min-w-0">
                      <p className={cn("truncate font-medium", !shown && "text-muted-foreground")}>{player.name}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {player.games === 0 ? "noch kein Spiel" : player.games === 1 ? "1 Spiel" : `${player.games} Spiele`}
                        {player.guest > 0 && ` · ${player.guest}× als Aushilfe`}
                      </p>
                    </div>
                    <Input
                      value={nicknames[key] ?? ""}
                      maxLength={40}
                      placeholder="Spitzname"
                      aria-label={`Spitzname von ${player.name}`}
                      className="col-span-2 row-start-2 h-10 sm:col-span-1 sm:row-start-auto"
                      onChange={(event) => setNicknames({ ...nicknames, [key]: event.target.value })}
                    />
                    <button
                      type="button"
                      role="switch"
                      aria-checked={on}
                      aria-label={`${player.name} ist Stammspieler`}
                      onClick={() => toggle(player.name, !on)}
                      className={cn("col-start-2 row-start-1 flex w-[4.5rem] cursor-pointer flex-col items-center gap-1 py-1 sm:col-start-3", press)}
                    >
                      <Knob on={on} />
                      <span className={cn("text-[11px] font-semibold", on ? "text-foreground" : "text-sky-800 dark:text-sky-400")}>
                        {on ? "Stamm" : regulars.length === 0 ? "–" : "Aushilfe"}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <form
            className="flex items-end gap-2 border-t px-4 py-4 sm:px-6"
            onSubmit={(event) => {
              event.preventDefault();
              add();
            }}
          >
            <Label className="flex flex-1 flex-col items-stretch gap-1.5 text-xs text-muted-foreground">
              Neuer Stammspieler
              <Input value={newName} maxLength={80} placeholder="Nachname, Vorname" className="h-11" onChange={(event) => setNewName(event.target.value)} />
            </Label>
            <Button type="submit" variant="outline" size="lg" className={cn("h-11", press)} disabled={!newName.trim()}>
              Hinzufügen
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Mannschaft und Beträge</CardTitle>
          <CardDescription>Neue Beträge gelten für Spiele, die du ab jetzt einliest. Gespeicherte Spiele behalten ihre.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Label className="flex flex-col items-stretch gap-1.5">
            Unsere Mannschaft heißt (Teil des Namens genügt)
            <Input value={team} maxLength={80} className="h-11 sm:h-9" onChange={(event) => setTeam(event.target.value)} />
          </Label>
          <Label className="flex flex-col items-stretch gap-1.5">
            Kostet extra, wenn jemand weniger Kegel hat als
            <Input
              type="number"
              inputMode="numeric"
              min={1}
              max={1199}
              value={threshold}
              className="h-11 sm:h-9"
              onChange={(event) => setThreshold(event.target.value)}
            />
          </Label>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {columns.map((column) => (
              <Label key={column.id} className="flex flex-col items-stretch gap-1.5 text-sm">
                {column.id === "under"
                  ? `unter ${threshold || "…"}`
                  : column.id === "error"
                    ? "pro Fehler"
                    : column.id === "two"
                      ? "pro 2er"
                      : column.id === "golden"
                        ? "pro Goldenem"
                        : column.id === "conduct"
                          ? "Unsportlich"
                          : column.id === "late"
                            ? "Zu spät"
                            : column.label}
                <div className="relative">
                  <Input
                    inputMode="decimal"
                    value={rates[column.id]}
                    aria-invalid={parsed[column.id] === null}
                    className="h-11 pr-7 tabular-nums sm:h-9"
                    onChange={(event) => setRates({ ...rates, [column.id]: event.target.value })}
                  />
                  <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-sm text-muted-foreground">€</span>
                </div>
              </Label>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">0 € blendet die Spalte in der Tabelle aus.</p>
        </CardContent>
      </Card>

      <div className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur sm:static sm:border-0 sm:bg-transparent sm:p-0 sm:backdrop-blur-none">
        <Button size="lg" onClick={save} disabled={!valid} className={cn("h-12 w-full rounded-xl text-base sm:h-11 sm:w-auto sm:rounded-md sm:text-sm", press)}>
          <CheckIcon /> Einstellungen speichern
        </Button>
      </div>
    </div>
  );
}
