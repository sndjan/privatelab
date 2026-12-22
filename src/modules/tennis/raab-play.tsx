"use client";

import { MinusIcon, PlusIcon, RotateCcwIcon, SettingsIcon, ShuffleIcon, TrophyIcon, Undo2Icon, XIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { useViewNavigate } from "@/lib/query/view-link";
import { drawGame, gameById, levelRule, levels, playGame, poolOf, undoRound, updateMatch, type RaabGame } from "./raab";
import { RaabSettings, restartMatch, useMatch } from "./raab-settings";
import { playWin, unlockSound } from "./raab-sound";
import { RaabWheel } from "./raab-wheel";

// How long the drawn name stays on the wheel before the game opens, in ms.
const HOLD = 1100;

const iconButton = "size-11 text-white/80 hover:bg-white/10 hover:text-white dark:hover:bg-white/10";

// The running match, over the whole screen: the wheel, then the drawn game
// with the score. Leaving it keeps the match.
export function RaabPlay() {
  const match = useMatch();
  const navigate = useViewNavigate();
  const [settings, setSettings] = useState(false);
  // The wheel is up for the next round; before round 1 it always is.
  const [atWheel, setAtWheel] = useState(false);
  // The game the wheel is turning to, and whether it replaces the round's game.
  const [draw, setDraw] = useState<{ game: RaabGame; replace: boolean; stopped: boolean } | null>(null);
  // Confetti only right after a draw, not when coming back to the page.
  const [party, setParty] = useState(false);
  const hold = useRef<ReturnType<typeof setTimeout>>(undefined);

  // The page behind doesn't scroll, and leaving ends the browser's fullscreen.
  useEffect(() => {
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = overflow;
      clearTimeout(hold.current);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    };
  }, []);

  const round = match.rounds.length;
  const game = gameById(match.rounds.at(-1) ?? "");
  const pool = poolOf(match);
  const showWheel = !game || atWheel || draw !== null;
  const levelName = levels.find((level) => level.id === match.level)!.name;
  const extra = game && levelRule(game, match.level);

  function spin(replace: boolean) {
    if (draw) return;
    const next = drawGame(match);
    if (!next) return;
    if (match.sound) unlockSound();
    setParty(false);
    setDraw({ game: next, replace, stopped: false });
  }

  function stopped() {
    if (!draw) return;
    setDraw({ ...draw, stopped: true });
    if (match.sound) playWin();
    navigator.vibrate?.([60, 40, 160]);
    hold.current = setTimeout(() => {
      updateMatch((current) => playGame(current, draw.game.id, draw.replace));
      setDraw(null);
      setAtWheel(false);
      setParty(true);
    }, HOLD);
  }

  return (
    <div
      role="region"
      aria-label="Schlag den Raab"
      className="fixed inset-0 z-40 flex flex-col bg-[#10231b] bg-[radial-gradient(circle_at_50%_30%,#2a7d5c,#10231b_70%)] pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] text-white"
    >
      <header className="flex items-center gap-1 px-2 py-1.5">
        <Button variant="ghost" size="icon" className={iconButton} aria-label="Spiel verlassen" onClick={() => navigate("/m/tennis?raab=1", { replace: true })}>
          <XIcon className="size-6" />
        </Button>
        <p className="flex-1 text-center text-lg font-semibold">
          Runde {showWheel && !draw?.replace ? round + 1 : round}
          <span className="font-normal text-white/70"> · {levelName}</span>
        </p>
        <Button variant="ghost" size="icon" className={iconButton} aria-label="Einstellungen" disabled={draw !== null} onClick={() => setSettings(true)}>
          <SettingsIcon className="size-6" />
        </Button>
      </header>

      <p className="sr-only" aria-live="polite">
        {draw?.stopped ? draw.game.name : ""}
      </p>

      {showWheel ? (
        <main className="flex min-h-0 flex-1 flex-col items-center justify-evenly gap-4 overflow-y-auto px-5 py-3">
          <div className={cn("w-full transition-transform duration-300", draw?.stopped && "scale-105")}>
            <RaabWheel games={pool} target={draw?.game ?? null} sound={match.sound} onStop={stopped} />
          </div>
          {pool.length > 0 ? (
            <div className="relative shrink-0">
              {!draw && <span aria-hidden className="absolute inset-2 animate-ping rounded-full bg-[#dfe94b]/50 [animation-duration:1.8s] motion-reduce:hidden" />}
              <button
                type="button"
                disabled={draw !== null}
                onClick={() => spin(false)}
                className={cn(
                  "relative size-36 cursor-pointer touch-manipulation rounded-full bg-[radial-gradient(circle_at_35%_25%,#f4fb8a,#dfe94b_45%,#b9c42b)] text-2xl font-extrabold tracking-wide text-[#16201c] shadow-[0_12px_0_#7f8717,0_20px_30px_rgb(0_0_0/0.45)] transition-[transform,box-shadow] duration-100 outline-none select-none focus-visible:ring-4 focus-visible:ring-white",
                  "active:translate-y-2.5 active:shadow-[0_2px_0_#7f8717,0_6px_12px_rgb(0_0_0/0.45)]",
                  draw && "translate-y-2.5 shadow-[0_2px_0_#7f8717,0_6px_12px_rgb(0_0_0/0.45)]",
                )}
              >
                {draw ? "…" : "DREHEN"}
              </button>
            </div>
          ) : (
            <p className="text-center text-white/80">Kein Spiel ausgewählt. Hak in den Einstellungen mindestens eins an.</p>
          )}
          {!draw && game && (
            <Button variant="ghost" className="h-11 text-white/80 hover:bg-white/10 hover:text-white dark:hover:bg-white/10" onClick={() => setAtWheel(false)}>
              Zurück zu Runde {round}
            </Button>
          )}
        </main>
      ) : (
        <>
          <main className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-5 py-4">
            <div className="mx-auto my-auto w-full max-w-xl animate-in space-y-4 text-center duration-500 zoom-in-50 fade-in motion-reduce:animate-none">
              <h2 className="text-5xl leading-tight [@media(max-height:700px)]:text-4xl font-extrabold tracking-tight text-balance text-[#dfe94b]">{game.name}</h2>
              <p className="text-xl leading-snug text-pretty [@media(max-height:700px)]:text-lg">{game.rules}</p>
              {extra && (
                <p className="rounded-xl bg-white/10 px-4 py-3 text-lg leading-snug">
                  <span className="font-semibold">{levelName}:</span> {extra}
                </p>
              )}
              {match.trainer && game.trainer && (
                <p className="rounded-xl bg-white/10 px-4 py-3 text-lg leading-snug">
                  <span className="font-semibold">Handicap Trainer:</span> {game.trainer}
                </p>
              )}
            </div>
            <Score />
          </main>
          <footer className="mx-auto flex w-full max-w-xl gap-2 px-5 pt-2 pb-4">
            <Button
              variant="ghost"
              size="icon"
              className="size-14 bg-white/10 text-white hover:bg-white/20 hover:text-white dark:hover:bg-white/20"
              aria-label="Anderes Spiel für diese Runde"
              title="Anderes Spiel für diese Runde"
              disabled={pool.length === 0}
              onClick={() => spin(true)}
            >
              <ShuffleIcon className="size-5" />
            </Button>
            <Button className="h-14 flex-1 bg-[#dfe94b] text-lg font-bold text-[#16201c] hover:bg-[#dfe94b]/90" onClick={() => setAtWheel(true)}>
              Nächste Runde
            </Button>
          </footer>
        </>
      )}

      {party && !showWheel && <Confetti key={round} />}

      <Dialog open={settings} onOpenChange={setSettings}>
        <DialogContent className="p-4">
          <DialogHeader>
            <DialogTitle>Einstellungen</DialogTitle>
            <DialogDescription>Gilt sofort, Runden und Punkte bleiben.</DialogDescription>
          </DialogHeader>
          {round > 0 && (
            <section aria-label="Gespielte Runden" className="space-y-1.5">
              <h3 className="px-1 text-sm font-medium text-muted-foreground">Gespielte Runden</h3>
              <ol className="max-h-40 divide-y overflow-y-auto rounded-xl border bg-card">
                {match.rounds
                  .map((id, index) => (
                    <li key={index} className="flex gap-3 px-4 py-2">
                      <span className="w-6 text-right font-mono text-muted-foreground">{index + 1}</span>
                      {gameById(id)?.name}
                    </li>
                  ))
                  .reverse()}
              </ol>
              <div className="flex flex-wrap gap-1">
                <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => updateMatch(undoRound)}>
                  <Undo2Icon /> Letzte zurücknehmen
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-muted-foreground"
                  onClick={() => void restartMatch().then((done) => done && setSettings(false))}
                >
                  <RotateCcwIcon /> Neu anfangen
                </Button>
              </div>
            </section>
          )}
          <RaabSettings />
        </DialogContent>
      </Dialog>
    </div>
  );
}

// Points counted by hand, one tile per player.
function Score() {
  const match = useMatch();
  const rows = [
    ...match.players.map((player, index) => ({
      name: player.name || `Kind ${index + 1}`,
      score: player.score,
      save: (score: number) =>
        updateMatch((current) => ({
          ...current,
          players: current.players.map((entry, i) => (i === index ? { ...entry, score } : entry)),
        })),
    })),
    ...(match.trainer
      ? [{ name: "Trainer", score: match.trainerScore, save: (trainerScore: number) => updateMatch((current) => ({ ...current, trainerScore })) }]
      : []),
  ];
  const best = Math.max(...rows.map((row) => row.score));

  return (
    <ul aria-label="Punktestand" className="mx-auto grid w-full max-w-xl shrink-0 grid-cols-2 gap-2">
      {rows.map((row, index) => {
        const leads = best > 0 && row.score === best;
        return (
          <li key={index} className={cn("rounded-2xl border-2 bg-black/25 p-2.5", leads ? "border-[#dfe94b]" : "border-transparent")}>
            <p className="flex items-center justify-center gap-1.5 font-medium">
              {leads && <TrophyIcon className="size-4 shrink-0 text-[#dfe94b]" aria-hidden />}
              <span className="truncate">{row.name}</span>
            </p>
            <div className="flex items-center justify-between">
              <Button
                variant="ghost"
                size="icon"
                className={iconButton}
                aria-label={`Ein Punkt weniger für ${row.name}`}
                disabled={row.score === 0}
                onClick={() => row.save(row.score - 1)}
              >
                <MinusIcon />
              </Button>
              <span key={row.score} className="animate-in font-mono text-4xl font-bold duration-200 zoom-in-150" aria-live="polite">
                {row.score}
              </span>
              <Button
                size="icon"
                className="size-11 bg-white text-[#16201c] hover:bg-white/90"
                aria-label={`Ein Punkt mehr für ${row.name}`}
                onClick={() => row.save(row.score + 1)}
              >
                <PlusIcon />
              </Button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

const confettiColors = ["#dfe94b", "#ffffff", "#5cc398", "#f0976a", "#6db3f2"];

function Confetti() {
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!box.current || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const { clientWidth: width, clientHeight: height } = box.current;
    const running = [...box.current.children].map((piece) => {
      const x = (Math.random() - 0.5) * width * 1.3;
      const up = -height * (0.15 + Math.random() * 0.35);
      const turn = (Math.random() - 0.5) * 1400;
      return piece.animate(
        [
          { transform: "translate(0, 0) rotate(0)", opacity: 1, easing: "cubic-bezier(0.1, 0.7, 0.4, 1)" },
          { transform: `translate(${x * 0.8}px, ${up}px) rotate(${turn / 2}deg)`, opacity: 1, offset: 0.35, easing: "ease-in" },
          { transform: `translate(${x}px, ${height * 0.7}px) rotate(${turn}deg)`, opacity: 0 },
        ],
        { duration: 1800 + Math.random() * 1000, fill: "forwards" },
      );
    });
    return () => running.forEach((animation) => animation.cancel());
  }, []);

  return (
    <div ref={box} aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      {Array.from({ length: 70 }, (_, i) => (
        <span
          key={i}
          className="absolute top-[45%] left-1/2 h-3.5 w-2 opacity-0"
          style={{ backgroundColor: confettiColors[i % confettiColors.length] }}
        />
      ))}
    </div>
  );
}
