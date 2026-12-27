"use client";

import { CopyIcon, Grid3x3Icon, Loader2Icon, PencilIcon, PlusIcon, TrashIcon } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ViewLink as Link, useViewNavigate } from "@/lib/query/view-link";
import { cn } from "@/lib/utils";
import { deleteGame, setSeasonPaid } from "./actions";
import { displayName, formatEuro, gameSum, linesFees, nameKey, openSum, paidKey, type Game } from "./data";
import { GameEditor } from "./editor";
import { FeeTable } from "./fee-table";
import { RulesView } from "./rules";
import { SettingsView } from "./settings";
import { SheetView } from "./sheet-view";
import { isPending, PATH, useKegelnData, usePatch, useRefresh } from "./store";
import { press } from "./ui";

const tabs = [
  { id: "games", label: "Spiele" },
  { id: "season", label: "Saison" },
  { id: "rules", label: "Regeln" },
  { id: "settings", label: "Einstellungen" },
] as const;

const dateFormat = new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });
const formatDate = (date: string | null) => (date ? dateFormat.format(new Date(`${date}T12:00:00`)) : "");

export function gameTitle(game: Pick<Game, "matchday" | "opponent">) {
  return [game.matchday ? `${game.matchday}. Spieltag` : "Spiel", game.opponent && `gegen ${game.opponent}`].filter(Boolean).join(" ");
}

// The module in the browser: views switch by search params, without the
// server, and render from the query cache (see index.tsx).
export function KegelnApp() {
  const searchParams = useSearchParams();
  const view = searchParams.get("view");
  const id = searchParams.get("id");
  const tab = tabs.find((entry) => entry.id === searchParams.get("tab"))?.id ?? "games";
  const { games } = useKegelnData();

  if (view === "new")
    return (
      <Page title="Neues Spiel" back={PATH} wide>
        <GameEditor />
      </Page>
    );
  const game = id ? games.find((entry) => entry.id === id) : undefined;
  if (view === "edit" && game) {
    return (
      <Page title="Spiel bearbeiten" back={`${PATH}?view=game&id=${game.id}`} wide>
        <GameEditor game={game} />
      </Page>
    );
  }
  if (view === "game" && game) return <GameView game={game} />;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <nav aria-label="Bereiche">
        <ul className="flex gap-1 rounded-lg bg-muted p-1">
          {tabs.map((entry) => (
            <li key={entry.id} className="flex-1">
              <Link
                href={entry.id === "games" ? PATH : `${PATH}?tab=${entry.id}`}
                aria-current={entry.id === tab ? "page" : undefined}
                className={cn(
                  "flex h-10 items-center justify-center rounded-md px-2 text-sm whitespace-nowrap sm:h-9 sm:px-3",
                  press,
                  entry.id === tab ? "bg-background font-medium shadow-sm" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {entry.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {tab === "games" && <GamesList />}
      {tab === "season" && <SeasonView />}
      {tab === "rules" && <RulesView />}
      {tab === "settings" && <SettingsView />}
    </div>
  );
}

function Page({ title, back, wide = false, children }: { title: string; back: string; wide?: boolean; children: React.ReactNode }) {
  return (
    <div className={cn("mx-auto space-y-4", wide ? "max-w-6xl" : "max-w-3xl")}>
      <div>
        <Link href={back} className="-ml-2 inline-flex h-10 items-center rounded-md px-2 text-sm text-muted-foreground transition-colors hover:text-foreground active:bg-muted">
          ← Zurück
        </Link>
        <h2 className="mt-1 text-xl font-semibold">{title}</h2>
      </div>
      {children}
    </div>
  );
}

function GamesList() {
  const { games, paid } = useKegelnData();
  const paidSet = useMemo(() => new Set(paid), [paid]);
  return (
    <div className="space-y-4">
      <Button asChild size="lg" className={cn("h-14 w-full text-base", press)}>
        <Link href={`${PATH}?view=new`}>
          <PlusIcon className="size-5" /> Neues Spiel einlesen
        </Link>
      </Button>
      {games.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">
          Noch keine Spiele. Fotografier nach dem Spiel den Spielbericht, dann rechnet die App aus, wer was in die Kasse zahlt.
        </p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {games.map((game) => {
            const open = openSum(game, paidSet);
            return (
              <li key={game.id}>
                <Link
                  href={`${PATH}?view=game&id=${game.id}`}
                  className="flex min-h-16 items-center gap-3 px-4 py-3 transition-colors duration-150 hover:bg-muted/50 active:bg-muted"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{gameTitle(game)}</p>
                    <p className="text-xs text-muted-foreground">
                      {[formatDate(game.playedOn), game.home === true ? "Heim" : game.home === false ? "Auswärts" : ""]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                  <div className="text-right tabular-nums">
                    <p className="font-semibold">{formatEuro(gameSum(game))}</p>
                    <p className="text-xs text-muted-foreground">
                      {isPending(game.id) ? "speichert …" : open > 0 ? `${formatEuro(open)} offen` : "bezahlt"}
                    </p>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function GameView({ game }: { game: Game }) {
  const { settings } = useKegelnData();
  const refresh = useRefresh();
  const navigate = useViewNavigate();
  const patch = usePatch();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const total = gameSum(game);
  const pending = isPending(game.id);
  const hasSheets = game.lines.some((line) => line.wurfschein.length > 0);

  // For the team chat: one line per player who owes something.
  function copy() {
    const fees = linesFees(game.lines, game.rates, game.threshold);
    const lines = game.lines
      .map((line, index) => ({ name: displayName(line.name, settings.nicknames), sum: fees[index].sum }))
      .filter((line) => line.sum > 0)
      .map((line) => `${line.name}: ${formatEuro(line.sum)}`);
    const text = [`${gameTitle(game)}${game.playedOn ? ` (${formatDate(game.playedOn)})` : ""}`, ...lines, `Gesamt: ${formatEuro(total)}`].join("\n");
    navigator.clipboard.writeText(text).then(
      () => toast.success("Kopiert"),
      () => toast.error("Kopieren hat nicht geklappt."),
    );
  }

  // Gone at once; back if the server says no.
  function remove() {
    const removed = game;
    patch((data) => ({ ...data, games: data.games.filter((entry) => entry.id !== removed.id) }));
    navigate(PATH, { replace: true });
    toast.success("Gelöscht");
    deleteGame(removed.id)
      .catch(() => {
        patch((data) => ({ ...data, games: data.games.some((entry) => entry.id === removed.id) ? data.games : [...data.games, removed] }));
        toast.error("Nicht gelöscht.");
      })
      .finally(() => void refresh());
  }

  return (
    <Page title={gameTitle(game)} back={PATH}>
      <p className="-mt-3 text-sm text-muted-foreground">
        {[formatDate(game.playedOn), game.home === true ? "Heim" : game.home === false ? "Auswärts" : "", game.season && `Saison ${game.season}`]
          .filter(Boolean)
          .join(" · ")}
      </p>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-baseline justify-between gap-2">
            <span>Kasse</span>
            <span className="tabular-nums">{formatEuro(total)}</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <FeeTable lines={game.lines} rates={game.rates} threshold={game.threshold} nicknames={settings.nicknames} />
          <p className="mt-3 text-xs text-muted-foreground">
            Wer bezahlt hat, wird für die ganze Saison abgehakt, unter{" "}
            <Link href={`${PATH}?tab=season`} className="underline underline-offset-2 hover:text-foreground">
              Saison
            </Link>
            .
          </p>
        </CardContent>
      </Card>
      <p role="status" className="flex h-5 items-center gap-1.5 text-xs text-muted-foreground">
        {pending && (
          <>
            <Loader2Icon className="size-3.5 animate-spin" /> Wird gespeichert …
          </>
        )}
      </p>
      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        <Button variant="outline" size="lg" className={press} onClick={copy}>
          <CopyIcon /> Als Text kopieren
        </Button>
        {hasSheets && (
          <Button variant="outline" size="lg" className={press} onClick={() => setSheetOpen(true)}>
            <Grid3x3Icon /> Wurfscheine
          </Button>
        )}
        {pending ? (
          <Button variant="outline" size="lg" disabled>
            <PencilIcon /> Bearbeiten
          </Button>
        ) : (
          <Button asChild variant="outline" size="lg" className={press}>
            <Link href={`${PATH}?view=edit&id=${game.id}`}>
              <PencilIcon /> Bearbeiten
            </Link>
          </Button>
        )}
        {confirmDelete ? (
          <Button variant="destructive" size="lg" className={cn("animate-in fade-in-0 zoom-in-95", press)} onClick={remove} disabled={pending}>
            <TrashIcon /> Wirklich löschen
          </Button>
        ) : (
          <Button variant="ghost" size="lg" className={press} onClick={() => setConfirmDelete(true)} disabled={pending}>
            <TrashIcon /> Löschen
          </Button>
        )}
      </div>
      {hasSheets && (
        <SheetView lines={game.lines} open={sheetOpen} onOpenChange={setSheetOpen} start={0} nicknames={settings.nicknames} />
      )}
    </Page>
  );
}

function SeasonView() {
  const { games, settings, paid } = useKegelnData();
  const patch = usePatch();
  const refresh = useRefresh();
  const paidSet = useMemo(() => new Set(paid), [paid]);
  const seasons = useMemo(() => [...new Set(games.map((game) => game.season || "ohne Saison"))].sort().reverse(), [games]);
  const [chosen, setChosen] = useState<string | null>(null);
  const season = chosen && seasons.includes(chosen) ? chosen : seasons[0];
  const inSeason = useMemo(() => games.filter((game) => (game.season || "ohne Saison") === season), [games, season]);
  // The season as stored ('' for games without one), for the "bezahlt" ticks.
  const seasonValue = inSeason[0]?.season ?? "";

  const players = useMemo(() => {
    const byKey = new Map<string, { key: string; name: string; games: number; errors: number; sum: number; paid: boolean }>();
    for (const game of inSeason) {
      const fees = linesFees(game.lines, game.rates, game.threshold);
      for (const [index, line] of game.lines.entries()) {
        // Aushilfen aren't in this team's fund.
        if (line.guest) continue;
        const key = nameKey(line.name);
        const entry = byKey.get(key) ?? { key, name: line.name, games: 0, errors: 0, sum: 0, paid: paidSet.has(paidKey(game.season, line.name)) };
        entry.games += line.started ? 1 : 0;
        entry.errors += line.errors;
        entry.sum += fees[index].sum;
        byKey.set(key, entry);
      }
    }
    return [...byKey.values()].sort((a, b) => b.sum - a.sum);
  }, [inSeason, paidSet]);

  function togglePaid(player: string, value: boolean) {
    const key = paidKey(seasonValue, player);
    patch((data) => ({ ...data, paid: value ? [...data.paid, key] : data.paid.filter((entry) => entry !== key) }));
    setSeasonPaid(seasonValue, player, value)
      .catch(() => toast.error("Nicht gespeichert."))
      .finally(() => void refresh());
  }

  if (games.length === 0) return <p className="py-8 text-center text-sm text-muted-foreground">Noch keine Spiele.</p>;
  const total = players.reduce((sum, player) => sum + player.sum, 0);
  const open = players.reduce((sum, player) => sum + (player.paid ? 0 : player.sum), 0);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Saison {season}</CardTitle>
        <CardDescription>
          {inSeason.length} {inSeason.length === 1 ? "Spiel" : "Spiele"} · {formatEuro(total)} in der Kasse
          {open > 0 && ` · ${formatEuro(open)} noch offen`}
        </CardDescription>
        {seasons.length > 1 && (
          <div className="flex flex-wrap gap-1 pt-2">
            {seasons.map((entry) => (
              <Button key={entry} size="sm" variant={entry === season ? "default" : "outline"} onClick={() => setChosen(entry)}>
                {entry}
              </Button>
            ))}
          </div>
        )}
      </CardHeader>
      <CardContent>
        <table className="w-full text-sm tabular-nums">
          <thead>
            <tr className="border-b text-xs text-muted-foreground">
              <th scope="col" className="py-2 text-left font-medium">Spieler</th>
              <th scope="col" className="hidden py-2 pl-3 text-right font-medium sm:table-cell">Spiele</th>
              <th scope="col" className="py-2 pl-3 text-right font-medium">Fehler</th>
              <th scope="col" className="py-2 pl-3 text-right font-medium">Gesamt</th>
              <th scope="col" className="py-2 pl-3 text-center font-medium">bezahlt</th>
            </tr>
          </thead>
          <tbody>
            {players.map((player) => (
              <tr key={player.key} className={`border-b last:border-0 ${player.paid ? "text-muted-foreground" : ""}`}>
                <th scope="row" className="py-2 text-left font-medium">{displayName(player.name, settings.nicknames)}</th>
                <td className="hidden py-2 pl-3 text-right whitespace-nowrap sm:table-cell">{player.games}</td>
                <td className="py-2 pl-3 text-right whitespace-nowrap">{player.errors}</td>
                <td className="py-2 pl-3 text-right whitespace-nowrap font-semibold">{formatEuro(player.sum)}</td>
                <td className="py-2 pl-3 text-center">
                  <Checkbox
                    className="size-5 align-middle"
                    checked={player.paid}
                    disabled={player.sum === 0 && !player.paid}
                    onCheckedChange={(checked) => togglePaid(player.key, checked === true)}
                    aria-label={`${displayName(player.name, settings.nicknames)} hat für die Saison bezahlt`}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </CardContent>
    </Card>
  );
}
