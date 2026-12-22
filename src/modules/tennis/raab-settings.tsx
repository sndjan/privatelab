"use client";

import { MinusIcon, PlusIcon } from "lucide-react";
import { useSyncExternalStore } from "react";
import { confirmDialog } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";
import {
  freshMatch,
  getMatch,
  levelRule,
  levels,
  maxPlayers,
  misfit,
  poolOf,
  raabGames,
  removeLastPlayer,
  setTrainer,
  subscribeMatch,
  updateMatch,
  type Level,
} from "./raab";

export const useMatch = () => useSyncExternalStore(subscribeMatch, getMatch, () => freshMatch);

export async function restartMatch() {
  const ok = await confirmDialog({
    title: "Neu anfangen?",
    description: "Runden und Punkte werden gelöscht. Namen, Schwierigkeit und Spieleauswahl bleiben.",
    confirmLabel: "Neu anfangen",
  });
  if (!ok) return false;
  updateMatch((current) => ({
    ...current,
    players: current.players.map((player) => ({ ...player, score: 0 })),
    trainerScore: 0,
    rounds: [],
    used: [],
  }));
  return true;
}

// Everything to set before a match; during it the same fields open from the
// gear icon (see raab-play.tsx).
export function RaabSettings() {
  const match = useMatch();
  const pool = poolOf(match);
  const levelName = levels.find((level) => level.id === match.level)!.name;

  async function removePlayer() {
    const last = match.players.at(-1)!;
    if (last.score > 0) {
      const ok = await confirmDialog({
        title: `${last.name || `Kind ${match.players.length}`} entfernen?`,
        description: "Name und Punkte gehen verloren.",
        confirmLabel: "Entfernen",
      });
      if (!ok) return;
    }
    updateMatch(removeLastPlayer);
  }

  return (
    <div className="min-w-0 space-y-6">
      <section aria-label="Kinder" className="space-y-1.5">
        <h3 className="px-1 text-sm font-medium text-muted-foreground">Wer spielt?</h3>
        <div className="divide-y overflow-hidden rounded-xl border bg-card">
          <div className="flex h-14 items-center gap-1 pr-2 pl-4">
            <span className="flex-1">Kinder</span>
            <Button
              variant="outline"
              size="icon"
              className="size-10"
              aria-label="Ein Kind weniger"
              disabled={match.players.length <= 1}
              onClick={() => void removePlayer()}
            >
              <MinusIcon />
            </Button>
            <span className="w-10 text-center font-mono text-lg" aria-live="polite">
              {match.players.length}
            </span>
            <Button
              variant="outline"
              size="icon"
              className="size-10"
              aria-label="Ein Kind mehr"
              disabled={match.players.length >= maxPlayers}
              onClick={() => updateMatch((current) => ({ ...current, players: [...current.players, { name: "", score: 0 }] }))}
            >
              <PlusIcon />
            </Button>
          </div>
          {match.players.map((player, index) => (
            <Input
              key={index}
              value={player.name}
              onChange={(event) => {
                const name = event.target.value;
                updateMatch((current) => ({
                  ...current,
                  players: current.players.map((entry, i) => (i === index ? { ...entry, name } : entry)),
                }));
              }}
              placeholder={`Name von Kind ${index + 1}`}
              aria-label={`Name von Kind ${index + 1}`}
              maxLength={30}
              autoComplete="off"
              enterKeyHint="done"
              className="h-12 rounded-none border-0 px-4 shadow-none focus-visible:ring-0 dark:bg-transparent"
            />
          ))}
          <label className="flex min-h-14 cursor-pointer items-center gap-3 px-4 py-2 active:bg-accent">
            <Checkbox
              checked={match.trainer}
              onCheckedChange={(checked) => updateMatch((current) => setTrainer(current, checked === true))}
            />
            <span className="flex min-w-0 flex-col">
              <span>Ich spiele mit</span>
              <span className="text-xs text-muted-foreground">Nur Spiele, bei denen du nicht zuspielen musst, mit Handicap für dich</span>
            </span>
          </label>
        </div>
      </section>

      <section aria-label="Schwierigkeit" className="space-y-1.5">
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
            <ToggleGroupItem key={level.id} value={level.id} className="h-12 data-[state=on]:bg-good data-[state=on]:text-good-foreground">
              {level.name}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </section>

      <label className="flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border bg-card px-4 py-2 active:bg-accent">
        <Checkbox
          checked={match.sound}
          onCheckedChange={(checked) => updateMatch((current) => ({ ...current, sound: checked === true }))}
        />
        Ton beim Drehen
      </label>

      <section aria-label="Alle Spiele" className="space-y-1.5">
        <h3 className="px-1 text-sm font-medium text-muted-foreground">
          Alle Spiele ({pool.length} von {raabGames.length} dabei)
        </h3>
        <ul className="divide-y overflow-hidden rounded-xl border bg-card">
          {raabGames.map((game) => {
            const reason = misfit(game, match);
            const rule = levelRule(game, match.level);
            return (
              <li key={game.id}>
                <label className={cn("flex gap-3 px-4 py-3", reason ? "opacity-60" : "cursor-pointer active:bg-accent")}>
                  <Checkbox
                    className="mt-1"
                    checked={!reason && !match.off.includes(game.id)}
                    disabled={Boolean(reason)}
                    onCheckedChange={(checked) =>
                      updateMatch((current) => ({
                        ...current,
                        off: checked ? current.off.filter((id) => id !== game.id) : [...current.off, game.id],
                      }))
                    }
                  />
                  <span className="min-w-0 flex-1 space-y-0.5">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="font-medium">{game.name}</span>
                      <span className="shrink-0 text-xs text-muted-foreground">
                        {reason || (match.rounds.includes(game.id) && "schon gespielt")}
                      </span>
                    </span>
                    <span className="block text-sm text-muted-foreground">{game.rules}</span>
                    {rule && (
                      <span className="block text-sm">
                        <span className="font-medium">{levelName}:</span> {rule}
                      </span>
                    )}
                    {match.trainer && game.trainer && (
                      <span className="block text-sm">
                        <span className="font-medium">Dein Handicap:</span> {game.trainer}
                      </span>
                    )}
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
