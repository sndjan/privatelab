"use client";

import { DicesIcon, MinusIcon, PlusIcon, RotateCcwIcon, ShuffleIcon, TrophyIcon, Undo2Icon } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { confirmDialog } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";
import {
  drawGame,
  freshMatch,
  gameById,
  getMatch,
  levels,
  maxPlayers,
  misfit,
  playGame,
  poolOf,
  raabGames,
  removeLastPlayer,
  setTrainer,
  subscribeMatch,
  undoRound,
  updateMatch,
  type Level,
  type RaabGame,
} from "./raab";

// Pauses between the names while drawing, in ms: fast first, then slower.
const ticks = Array.from({ length: 22 }, (_, i) => 50 + Math.round((i / 21) ** 3 * 300));

const levelRule = (game: RaabGame, level: Level) => (level === "medium" ? "" : game[level]);

// The "Schlag den Raab" lesson: draw a random game per round, count the
// points by hand, go on for as many rounds as there is time.
export function RaabMatch() {
  const match = useSyncExternalStore(subscribeMatch, getMatch, () => freshMatch);
  // The name that flashes by during a draw; null = no draw running.
  const [flash, setFlash] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const pool = poolOf(match);
  const round = match.rounds.length;
  const game = gameById(match.rounds.at(-1) ?? "");
  const extra = game && levelRule(game, match.level);
  const levelName = levels.find((level) => level.id === match.level)!.name;
  const spinning = flash !== null;
  const best = Math.max(match.trainer ? match.trainerScore : 0, ...match.players.map((player) => player.score));
  const started = round > 0 || best > 0;

  function draw(replace: boolean) {
    const next = drawGame(match);
    if (!next || spinning) return;
    const finish = () => {
      setFlash(null);
      updateMatch((current) => playGame(current, next.id, replace));
    };
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return finish();

    const start = Math.floor(Math.random() * pool.length);
    const step = (i: number) => {
      if (i === ticks.length) return finish();
      // The last name to flash by is the one that was drawn.
      setFlash(i === ticks.length - 1 ? next.name : pool[(start + i) % pool.length].name);
      timer.current = setTimeout(() => step(i + 1), ticks[i]);
    };
    step(0);
  }

  function setPlayer(index: number, change: Partial<{ name: string; score: number }>) {
    updateMatch((current) => ({
      ...current,
      players: current.players.map((player, i) => (i === index ? { ...player, ...change } : player)),
    }));
  }

  async function removePlayer() {
    const last = match.players.at(-1)!;
    if (last.score > 0) {
      const name = last.name || `Kind ${match.players.length}`;
      const ok = await confirmDialog({
        title: `${name} entfernen?`,
        description: "Name und Punkte gehen verloren.",
        confirmLabel: "Entfernen",
      });
      if (!ok) return;
    }
    updateMatch(removeLastPlayer);
  }

  async function restart() {
    const ok = await confirmDialog({
      title: "Neu anfangen?",
      description: "Runden und Punkte werden gelöscht. Namen, Schwierigkeit und Spieleauswahl bleiben.",
      confirmLabel: "Neu anfangen",
    });
    if (!ok) return;
    updateMatch((current) => ({
      ...current,
      players: current.players.map((player) => ({ ...player, score: 0 })),
      trainerScore: 0,
      rounds: [],
      used: [],
    }));
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <h3 className="px-1 text-sm font-medium text-muted-foreground">Kinder</h3>
          <div className="flex h-11 items-center justify-between rounded-md border bg-card">
            <Button
              variant="ghost"
              size="icon"
              className="size-10"
              aria-label="Ein Kind weniger"
              disabled={spinning || match.players.length <= 1}
              onClick={() => void removePlayer()}
            >
              <MinusIcon />
            </Button>
            <span className="font-mono text-lg" aria-live="polite">
              {match.players.length}
            </span>
            <Button
              variant="ghost"
              size="icon"
              className="size-10"
              aria-label="Ein Kind mehr"
              disabled={spinning || match.players.length >= maxPlayers}
              onClick={() => updateMatch((current) => ({ ...current, players: [...current.players, { name: "", score: 0 }] }))}
            >
              <PlusIcon />
            </Button>
          </div>
        </div>
        <div className="space-y-1.5">
          <h3 className="px-1 text-sm font-medium text-muted-foreground">Schwierigkeit</h3>
          <ToggleGroup
            type="single"
            variant="outline"
            aria-label="Schwierigkeit"
            className="w-full bg-card"
            value={match.level}
            onValueChange={(value) => value && updateMatch((current) => ({ ...current, level: value as Level }))}
          >
            {levels.map((level) => (
              <ToggleGroupItem
                key={level.id}
                value={level.id}
                className="h-11 px-1 data-[state=on]:bg-good data-[state=on]:text-good-foreground"
              >
                {level.name}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
        <label className="col-span-2 flex min-h-11 cursor-pointer items-center gap-3 rounded-md border bg-card px-3 py-2 active:bg-accent">
          <Checkbox
            checked={match.trainer}
            disabled={spinning}
            onCheckedChange={(checked) => updateMatch((current) => setTrainer(current, checked === true))}
          />
          <span className="flex min-w-0 flex-col">
            <span>Ich spiele mit</span>
            <span className="text-xs text-muted-foreground">Nur Spiele, bei denen du nicht zuspielen musst, mit Handicap für dich</span>
          </span>
        </label>
      </div>

      <section aria-label="Aktuelle Runde" className="space-y-4 rounded-xl bg-hero p-5 text-hero-foreground">
        <p className="text-sm text-hero-muted">
          {spinning ? "Welches Spiel wird es?" : round > 0 ? `Runde ${round} · ${levelName}` : "Bereit für Runde 1"}
        </p>
        <div className="flex min-h-36 flex-col justify-center gap-3" aria-live="polite" aria-busy={spinning}>
          {spinning ? (
            <p key={flash} aria-hidden className="animate-in text-center text-3xl font-semibold tracking-tight duration-75 slide-in-from-top-4">
              {flash}
            </p>
          ) : game ? (
            <>
              <h3 className="text-3xl font-semibold tracking-tight">{game.name}</h3>
              <p>{game.rules}</p>
              {extra && (
                <p className="text-hero-bar">
                  <span className="font-semibold">{levelName}:</span> {extra}
                </p>
              )}
              {match.trainer && game.trainer && (
                <p className="text-hero-bar">
                  <span className="font-semibold">Dein Handicap:</span> {game.trainer}
                </p>
              )}
            </>
          ) : (
            <p className="text-center text-lg text-hero-muted">Drück auf Auslosen und lass die Spiele durchlaufen.</p>
          )}
        </div>
        {pool.length === 0 && <p className="text-sm text-hero-muted">Kein Spiel ausgewählt. Hak unten mindestens eins an.</p>}
        <div className="flex flex-col gap-2">
          <Button
            variant="brand"
            size="lg"
            className="h-14 w-full text-base"
            disabled={spinning || pool.length === 0}
            onClick={() => draw(false)}
          >
            <DicesIcon className="size-5" />
            {round > 0 ? `Runde ${round + 1} auslosen` : "Auslosen"}
          </Button>
          {round > 0 && (
            <Button
              variant="ghost"
              className="h-11 text-hero-muted hover:bg-hero-track hover:text-hero-foreground dark:hover:bg-hero-track"
              disabled={spinning || pool.length === 0}
              onClick={() => draw(true)}
            >
              <ShuffleIcon /> Anderes Spiel für diese Runde
            </Button>
          )}
        </div>
      </section>

      <section aria-label="Punktestand" className="space-y-1.5">
        <h3 className="px-1 text-sm font-medium text-muted-foreground">Punktestand</h3>
        <ul className="divide-y overflow-hidden rounded-xl border bg-card">
          {match.players.map((player, index) => (
            <ScoreRow
              key={index}
              name={player.name || `Kind ${index + 1}`}
              score={player.score}
              leads={best > 0 && player.score === best}
              onScore={(score) => setPlayer(index, { score })}
            >
              <Input
                value={player.name}
                onChange={(event) => setPlayer(index, { name: event.target.value })}
                placeholder={`Kind ${index + 1}`}
                aria-label={`Name von Kind ${index + 1}`}
                maxLength={30}
                autoComplete="off"
                enterKeyHint="done"
                className="h-11 min-w-0 flex-1 border-0 px-2 shadow-none dark:bg-transparent"
              />
            </ScoreRow>
          ))}
          {match.trainer && (
            <ScoreRow
              name="Trainer"
              score={match.trainerScore}
              leads={best > 0 && match.trainerScore === best}
              onScore={(trainerScore) => updateMatch((current) => ({ ...current, trainerScore }))}
            >
              <span className="min-w-0 flex-1 px-2">Trainer</span>
            </ScoreRow>
          )}
        </ul>
      </section>

      {round > 0 && (
        <section aria-label="Gespielte Runden" className="space-y-1.5">
          <div className="flex items-center justify-between gap-2 px-1">
            <h3 className="text-sm font-medium text-muted-foreground">Gespielte Runden</h3>
            <Button variant="ghost" size="sm" className="text-muted-foreground" disabled={spinning} onClick={() => updateMatch(undoRound)}>
              <Undo2Icon /> Letzte zurücknehmen
            </Button>
          </div>
          <ol className="divide-y overflow-hidden rounded-xl border bg-card">
            {match.rounds
              .map((id, index) => (
                <li key={index} className="flex gap-3 px-4 py-2.5">
                  <span className="w-6 text-right font-mono text-muted-foreground">{index + 1}</span>
                  {gameById(id)?.name}
                </li>
              ))
              .reverse()}
          </ol>
        </section>
      )}

      <section aria-label="Alle Spiele" className="space-y-1.5">
        <h3 className="px-1 text-sm font-medium text-muted-foreground">
          Alle Spiele ({pool.length} von {raabGames.length} dabei)
        </h3>
        <ul className="divide-y overflow-hidden rounded-xl border bg-card">
          {raabGames.map((entry) => {
            const reason = misfit(entry, match);
            const fits = !reason;
            const on = fits && !match.off.includes(entry.id);
            const rule = levelRule(entry, match.level);
            return (
              <li key={entry.id}>
                <label className={cn("flex gap-3 px-4 py-3", fits ? "cursor-pointer active:bg-accent" : "opacity-60")}>
                  <Checkbox
                    className="mt-1"
                    checked={on}
                    disabled={spinning || !fits}
                    onCheckedChange={(checked) =>
                      updateMatch((current) => ({
                        ...current,
                        off: checked ? current.off.filter((id) => id !== entry.id) : [...current.off, entry.id],
                      }))
                    }
                  />
                  <span className="min-w-0 flex-1 space-y-0.5">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="font-medium">{entry.name}</span>
                      <span className="shrink-0 text-xs text-muted-foreground">
                        {reason || (match.rounds.includes(entry.id) && "schon gespielt")}
                      </span>
                    </span>
                    <span className="block text-sm text-muted-foreground">{entry.rules}</span>
                    {rule && (
                      <span className="block text-sm">
                        <span className="font-medium">{levelName}:</span> {rule}
                      </span>
                    )}
                    {match.trainer && entry.trainer && (
                      <span className="block text-sm">
                        <span className="font-medium">Dein Handicap:</span> {entry.trainer}
                      </span>
                    )}
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      </section>

      {started && (
        <Button variant="ghost" className="text-muted-foreground" disabled={spinning} onClick={() => void restart()}>
          <RotateCcwIcon /> Neu anfangen
        </Button>
      )}
    </div>
  );
}

// One player's line in the score: who, and the points to count by hand.
function ScoreRow({
  name,
  score,
  leads,
  onScore,
  children,
}: {
  name: string;
  score: number;
  leads: boolean;
  onScore: (score: number) => void;
  children: React.ReactNode;
}) {
  return (
    <li className="flex items-center gap-1 py-2 pr-2 pl-3">
      <TrophyIcon className={cn("size-4 shrink-0", leads ? "text-brand" : "invisible")} aria-hidden />
      {children}
      <Button
        variant="outline"
        size="icon"
        className="size-11"
        aria-label={`Ein Punkt weniger für ${name}`}
        disabled={score === 0}
        onClick={() => onScore(score - 1)}
      >
        <MinusIcon />
      </Button>
      <span className="w-12 text-center font-mono text-2xl" aria-live="polite">
        {score}
      </span>
      <Button variant="brand" size="icon" className="size-11" aria-label={`Ein Punkt mehr für ${name}`} onClick={() => onScore(score + 1)}>
        <PlusIcon />
      </Button>
    </li>
  );
}
