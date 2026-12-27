"use client";

import {
  CameraIcon,
  CheckIcon,
  ChevronRightIcon,
  FileUpIcon,
  ImageIcon,
  Loader2Icon,
  MoreHorizontalIcon,
  PlusIcon,
  TrashIcon,
  TriangleAlertIcon,
  UserPlusIcon,
} from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useViewNavigate } from "@/lib/query/view-link";
import { cn } from "@/lib/utils";
import { saveGame, scanReport, scanThrowSheets } from "./actions";
import {
  analyzeSheet,
  checkSet,
  cleanLine,
  cleanRegulars,
  displayName,
  emptyLine,
  formatEuro,
  generalShare,
  linesFees,
  linesFromReport,
  matchLine,
  partnersOf,
  seasonOf,
  swapLabel,
  type Game,
  type Line,
} from "./data";
import { FeeTable } from "./fee-table";
import { prepareFile } from "./image";
import { SheetView, type Correction } from "./sheet-view";
import { isPending, PATH, sortGames, useKegelnData, usePatch, useRefresh, useSaveSettings } from "./store";
import { PinDiagram, press, Segmented, Sheet, Stepper, Switch } from "./ui";

type Draft = Omit<Game, "id" | "createdAt"> & { id: string | null };

const mpOptions = [
  { value: 1, label: "gewonnen" },
  { value: 0.5, label: "unentsch." },
  { value: 0, label: "verloren" },
] as const;
const mpText = (mp: number | null) => mpOptions.find((option) => option.value === mp)?.label ?? "Punkt ?";

// Twos and Goldene of a line, counted again from its Wurfschein.
function recount(line: Line): Line {
  if (line.wurfschein.length === 0) return line;
  const result = analyzeSheet(line.wurfschein);
  return { ...line, twos: result.twos, golden: result.golden, sheet: true };
}

// A new game from the Spielbericht (and optionally the Wurfscheine), or an
// existing one to change. Everything read can be corrected before saving;
// saving shows the game at once and confirms with the server behind it.
export function GameEditor({ game }: { game?: Game }) {
  const { settings, games } = useKegelnData();
  const navigate = useViewNavigate();
  const patch = usePatch();
  const refresh = useRefresh();
  const saveSettings = useSaveSettings();
  const [draft, setDraft] = useState<Draft>(() =>
    game
      ? { ...game, id: game.id }
      : {
          id: null,
          playedOn: null,
          matchday: null,
          season: seasonOf(null),
          opponent: "",
          home: null,
          threshold: settings.threshold,
          rates: settings.rates,
          lines: [],
          note: "",
        },
  );
  const [warnings, setWarnings] = useState<string[]>([]);
  // Players marked as Aushilfe because they aren't on the Stammspieler list.
  const [autoGuests, setAutoGuests] = useState<string[]>([]);
  const [busy, setBusy] = useState<null | "report" | "sheets">(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The player in the sheet; kept while it slides away after closing.
  const [editing, setEditingState] = useState<{ index: number; open: boolean } | null>(null);
  const setEditing = (index: number | null) => setEditingState((current) => (index === null ? (current ? { ...current, open: false } : null) : { index, open: true }));
  const [sheetFor, setSheetFor] = useState<number | null>(null);
  const hasLines = draft.lines.length > 0;
  const total = linesFees(draft.lines, draft.rates, draft.threshold).reduce((sum, fees) => sum + fees.sum, 0);

  const setLine = (index: number, change: Partial<Line>) =>
    setDraft((current) => ({ ...current, lines: current.lines.map((line, i) => (i === index ? { ...line, ...change } : line)) }));

  async function readReport(file: File | undefined) {
    if (!file) return;
    setError(null);
    setBusy("report");
    try {
      const prepared = await prepareFile(file);
      const data = new FormData();
      data.set("file", prepared.blob, prepared.name);
      const result = await scanReport(data).catch(() => ({ error: "Das Auslesen hat nicht geklappt. Bitte noch einmal versuchen." }));
      if (result.error !== undefined) {
        setError(result.error);
        return;
      }
      const { report } = result;
      const ours = report.ourSide;
      const lines = linesFromReport(report, settings.regulars);
      setDraft((current) => ({
        ...current,
        playedOn: report.date ?? current.playedOn,
        matchday: report.matchday ?? current.matchday,
        season: report.season || seasonOf(report.date),
        opponent: ours === "home" ? report.guest : ours === "guest" ? report.home : current.opponent,
        home: ours === "home" ? true : ours === "guest" ? false : current.home,
        lines,
      }));
      setAutoGuests(lines.filter((line) => line.guest).map((line) => line.name));
      setWarnings(report.warnings);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Die Datei konnte nicht gelesen werden.");
    } finally {
      setBusy(null);
    }
  }

  // Several files may come at once (one photo per player); each is read on
  // its own and matched to the players by name.
  async function readSheets(files: File[]) {
    if (files.length === 0) return;
    setError(null);
    setBusy("sheets");
    setProgress({ done: 0, total: files.length });
    const problems: string[] = [];
    // By player name, applied at the end to whatever the lines are then, so
    // edits made while reading stay.
    const found: Record<string, Line["wurfschein"]> = {};
    try {
      for (const [index, file] of files.entries()) {
        try {
          const prepared = await prepareFile(file);
          const data = new FormData();
          data.set("file", prepared.blob, prepared.name);
          const result = await scanThrowSheets(data).catch(() => ({ error: "Ein Wurfschein konnte nicht gelesen werden." }));
          if (result.error !== undefined) {
            problems.push(result.error);
            continue;
          }
          for (const sheet of result.sheets) {
            const match = matchLine(draft.lines, sheet.name);
            if (match < 0) {
              problems.push(`Der Wurfschein von „${sheet.name || "?"}“ passt zu keinem Spieler.`);
              continue;
            }
            found[draft.lines[match].name] = sheet.sets;
          }
        } catch (problem) {
          problems.push(problem instanceof Error ? problem.message : "Eine Datei konnte nicht gelesen werden.");
        } finally {
          setProgress({ done: index + 1, total: files.length });
        }
      }
    } finally {
      setDraft((current) => ({
        ...current,
        lines: current.lines.map((line) => (found[line.name] ? recount({ ...line, wurfschein: found[line.name] }) : line)),
      }));
      setBusy(null);
      setProgress(null);
      if (problems.length > 0) setError(problems.join(" "));
    }
  }

  function correct(change: Correction) {
    setDraft((current) => ({
      ...current,
      lines: current.lines.map((line, i) => {
        if (i !== change.line) return line;
        const wurfschein = line.wurfschein.map((set, s) =>
          s !== change.set
            ? set
            : { ...set, throws: set.throws.map((entry, t) => (t === change.throw ? { pins: change.pins, fault: change.fault, picture: change.picture } : entry)) },
        );
        return recount({ ...line, wurfschein });
      }),
    }));
    toast.success("Korrigiert, neu gezählt");
  }

  function makeRegular(name: string) {
    setDraft((current) => ({ ...current, lines: current.lines.map((line) => (line.name === name ? { ...line, guest: false } : line)) }));
    setAutoGuests((current) => current.filter((entry) => entry !== name));
    saveSettings({ ...settings, regulars: cleanRegulars([...settings.regulars, name]) }, { quiet: true });
    toast.success(`${displayName(name, settings.nicknames)} ist jetzt Stammspieler`);
  }

  function save() {
    const lines = draft.lines.map(cleanLine).filter((line) => line.name);
    if (lines.length === 0) {
      setError("Mindestens ein Spieler fehlt.");
      return;
    }
    const id = draft.id ?? `tmp-${crypto.randomUUID()}`;
    const before = draft.id ? games.find((entry) => entry.id === draft.id) : undefined;
    const optimistic: Game = { ...draft, id, lines, createdAt: before?.createdAt ?? new Date().toISOString() };
    patch((data) => ({ ...data, games: sortGames([...data.games.filter((entry) => entry.id !== id), optimistic]) }));
    navigate(`${PATH}?view=game&id=${id}`, { replace: true });
    toast.success("Gespeichert");

    const input = { ...draft, id: draft.id, lines };
    const persist = () => {
      saveGame(input)
        .then((result) => {
          if (result.error !== undefined) throw new Error(result.error);
          if (result.id !== id) {
            patch((data) => ({ ...data, games: data.games.map((entry) => (entry.id === id ? { ...entry, id: result.id } : entry)) }));
            if (new URLSearchParams(window.location.search).get("id") === id) navigate(`${PATH}?view=game&id=${result.id}`, { replace: true, scroll: false });
          }
          void refresh();
        })
        .catch((problem: unknown) => {
          // Keeps the game on screen and offers to try again; reverting an
          // edit puts the old version back.
          if (before) patch((data) => ({ ...data, games: data.games.map((entry) => (entry.id === id ? before : entry)) }));
          toast.error(problem instanceof Error && problem.message ? `Nicht gespeichert: ${problem.message}` : "Nicht gespeichert.", {
            duration: Infinity,
            action: { label: "Nochmal", onClick: persist },
          });
        });
    };
    persist();
  }

  // Everything the Wurfscheine say, per player.
  const sheetChecks = useMemo(
    () =>
      draft.lines.map((line) => ({
        line,
        sets: line.wurfschein.map(checkSet),
      })),
    [draft.lines],
  );
  const hasSheets = sheetChecks.some((entry) => entry.sets.length > 0);
  const odd = sheetChecks.flatMap((entry, lineIndex) =>
    entry.sets.flatMap((set, setIndex) =>
      set.throws.filter((t) => t.odd).map((t) => ({ lineIndex, name: entry.line.name, setIndex, check: t })),
    ),
  );
  const guestsShown = draft.lines.filter((line) => line.guest && autoGuests.includes(line.name));

  return (
    <div className="space-y-4 pb-28 sm:pb-0">
      <div className="grid gap-4 md:grid-cols-2">
        <UploadCard
          step="1"
          title="Spielbericht"
          done={hasLines}
          description={`Foto oder PDF. Die KI liest für jeden Spieler von „${settings.team}“ Fehler, Kegel, Mannschaftspunkt und ein handschriftliches „M“ als Maß.`}
        >
          <UploadButtons
            busy={busy === "report"}
            disabled={busy !== null}
            busyText="Liest den Spielbericht … etwa eine halbe Minute."
            onFiles={(files) => void readReport(files[0])}
            again={hasLines}
          />
        </UploadCard>
        <UploadCard
          step="2"
          title="Wurfscheine (optional)"
          done={hasSheets}
          description="Für Zweier, Goldene und auffällige Würfe. Ein Foto pro Spieler oder eine PDF mit allen."
        >
          <UploadButtons
            multiple
            busy={busy === "sheets"}
            disabled={busy !== null || !hasLines}
            busyText={progress ? `Liest die Wurfscheine … ${progress.done} von ${progress.total} fertig.` : "Liest die Wurfscheine …"}
            idleText={hasLines ? undefined : "Erst den Spielbericht einlesen oder unten Spieler eintragen."}
            onFiles={(files) => void readSheets(files)}
          />
        </UploadCard>
      </div>

      {error && (
        <Alert variant="destructive" className="animate-in fade-in-0 slide-in-from-top-1">
          <TriangleAlertIcon />
          <AlertTitle>Das hat nicht ganz geklappt</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {warnings.length > 0 && (
        <Alert className="animate-in fade-in-0 slide-in-from-top-1">
          <TriangleAlertIcon />
          <AlertTitle>Bitte prüfen</AlertTitle>
          <AlertDescription>
            <ul className="list-disc pl-4">
              {warnings.map((warning, index) => (
                <li key={index}>{warning}</li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}

      {odd.length > 0 && (
        <section aria-labelledby="odd" className="rounded-2xl bg-red-700 p-4 text-white animate-in fade-in-0 sm:p-5">
          <h2 id="odd" className="flex items-center gap-2 text-lg font-bold">
            <TriangleAlertIcon className="size-5" />
            {odd.length === 1 ? "1 auffälliger Wurf" : `${odd.length} auffällige Würfe`}
          </h2>
          <p className="mt-1 text-sm text-red-100">Ein kompletter 0er (alle 9 weiß) oder nur 1 Kegel aufs volle Bild. Kostet nichts extra.</p>
          <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {odd.map((entry) => (
              <li key={`${entry.lineIndex}-${entry.setIndex}-${entry.check.index}`}>
                <button
                  type="button"
                  onClick={() => setSheetFor(entry.lineIndex)}
                  className={cn("flex h-16 w-full cursor-pointer items-center gap-3 rounded-xl bg-background px-2 text-left text-foreground", press)}
                >
                  <PinDiagram picture={entry.check.picture} className="w-12 shrink-0 rounded-lg border-2 border-red-700" />
                  <span className="min-w-0">
                    <span className="block font-bold">{entry.check.odd === "zero" ? "Kompletter 0er" : "Nur 1 Kegel"}</span>
                    <span className="block truncate text-[13px] text-muted-foreground">
                      {displayName(entry.name, settings.nicknames)} · Satz {entry.setIndex + 1}, Wurf {entry.check.index + 1}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {guestsShown.length > 0 && (
        <section aria-labelledby="guests" className="rounded-2xl border bg-card p-4 animate-in fade-in-0">
          <h2 id="guests" className="flex items-center gap-2 font-semibold">
            <UserPlusIcon className="size-4 text-sky-800 dark:text-sky-400" />
            {guestsShown.length === 1 ? "1 Aushilfe erkannt" : `${guestsShown.length} Aushilfen erkannt`}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">Nicht in der Stammspieler-Liste, deshalb zahlen sie nichts.</p>
          <ul className="mt-2 divide-y">
            {guestsShown.map((line) => (
              <li key={line.name} className="flex min-h-12 items-center gap-3 py-1.5">
                <span className="min-w-0 flex-1 truncate font-medium">{displayName(line.name, settings.nicknames)}</span>
                <Button variant="outline" size="sm" className={cn("h-10", press)} onClick={() => makeRegular(line.name)}>
                  Ist Stammspieler
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Card className="gap-4 py-4 sm:py-6">
        <CardHeader className="px-4 sm:px-6">
          <CardTitle>Spiel</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-3 px-4 sm:grid-cols-4 sm:px-6">
          <Field label="Spieltag">
            <Input
              type="number"
              inputMode="numeric"
              min={1}
              max={99}
              className="h-11 sm:h-9"
              value={draft.matchday ?? ""}
              onChange={(event) => setDraft({ ...draft, matchday: event.target.value ? Number(event.target.value) : null })}
            />
          </Field>
          <Field label="Datum">
            <Input
              type="date"
              className="h-11 sm:h-9"
              value={draft.playedOn ?? ""}
              onChange={(event) =>
                setDraft({ ...draft, playedOn: event.target.value || null, season: draft.season || seasonOf(event.target.value || null) })
              }
            />
          </Field>
          <Field label="Gegner" className="col-span-2">
            <Input className="h-11 sm:h-9" value={draft.opponent} maxLength={120} onChange={(event) => setDraft({ ...draft, opponent: event.target.value })} />
          </Field>
          <Field label="Saison" className="col-span-2 sm:col-span-1">
            <Input
              className="h-11 sm:h-9"
              value={draft.season}
              maxLength={20}
              placeholder="2026-27"
              onChange={(event) => setDraft({ ...draft, season: event.target.value })}
            />
          </Field>
          <div className="col-span-2 flex flex-col justify-end sm:col-span-1">
            <Segmented
              label="Heim oder Auswärts"
              value={draft.home === null ? null : draft.home ? "home" : "away"}
              onChange={(value) => setDraft({ ...draft, home: value === "home" })}
              options={[
                { value: "home", label: "Heim", tone: "dark" },
                { value: "away", label: "Auswärts", tone: "dark" },
              ]}
            />
          </div>
        </CardContent>
      </Card>

      <div className="flex flex-col gap-4">
        <section aria-labelledby="players" className="min-w-0">
          <div className="flex items-baseline justify-between px-1 pb-2">
            <h2 id="players" className="text-lg font-semibold">
              Spieler
            </h2>
            <span className="text-xs text-muted-foreground md:hidden">Tippen zum Bearbeiten</span>
            <span className="hidden text-xs text-muted-foreground md:inline">Mit dem Zettel vergleichen, falsch Gelesenes korrigieren</span>
          </div>
          {hasLines && (
            <>
              <PlayerList lines={draft.lines} draft={draft} nicknames={settings.nicknames} onOpen={setEditing} />
              <PlayerTable lines={draft.lines} draft={draft} onChange={setLine} onMore={setEditing} />
            </>
          )}
          <Button
            type="button"
            variant="outline"
            className={cn("mt-2 h-11 w-full border-dashed md:w-auto", press)}
            onClick={() => {
              setDraft((current) => ({ ...current, lines: [...current.lines, emptyLine()] }));
              setEditing(draft.lines.length);
            }}
          >
            <PlusIcon /> Spieler hinzufügen
          </Button>
        </section>
        {hasSheets && (
          <Findings checks={sheetChecks} nicknames={settings.nicknames} onOpen={(index) => setSheetFor(index)} />
        )}
      </div>

      {hasLines && (
        <Card className="gap-4 py-4 sm:py-6">
          <CardHeader className="px-4 sm:px-6">
            <CardTitle className="flex items-baseline justify-between">
              <span>Kasse</span>
              <span className="tabular-nums">{formatEuro(total)}</span>
            </CardTitle>
            <CardDescription>
              Mit den Beträgen aus den Einstellungen{draft.id ? " (wie beim Anlegen des Spiels)" : ""}. Aushilfen zahlen nichts.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 px-4 sm:px-6">
            <FeeTable lines={draft.lines} rates={draft.rates} threshold={draft.threshold} nicknames={settings.nicknames} />
            <div className="hidden flex-wrap gap-2 sm:flex">
              <Button size="lg" className={press} onClick={save} disabled={busy !== null}>
                <CheckIcon /> Speichern
              </Button>
              <Button size="lg" variant="ghost" className={press} onClick={() => navigate(draft.id && !isPending(draft.id) ? `${PATH}?view=game&id=${draft.id}` : PATH)}>
                Abbrechen
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {hasLines && (
        <div className="fixed inset-x-0 bottom-0 z-40 flex items-center gap-3 border-t bg-background/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur sm:hidden">
          <div className="min-w-0 flex-1">
            <p className="text-xs text-muted-foreground">Kasse gesamt</p>
            <p className="text-lg leading-tight font-bold tabular-nums">{formatEuro(total)}</p>
          </div>
          <Button size="lg" className={cn("h-12 rounded-xl px-7 text-base", press)} onClick={save} disabled={busy !== null}>
            Speichern
          </Button>
        </div>
      )}

      <PlayerSheet
        index={editing?.index ?? null}
        open={editing?.open ?? false}
        draft={draft}
        nicknames={settings.nicknames}
        onClose={() => setEditing(null)}
        onChange={setLine}
        onRemove={(index) => {
          setEditingState(null);
          setDraft((current) => ({ ...current, lines: current.lines.filter((_, i) => i !== index) }));
        }}
        onSheet={(index) => {
          setEditing(null);
          setSheetFor(index);
        }}
      />
      {hasSheets && (
        <SheetView
          key={sheetFor ?? "closed"}
          lines={draft.lines}
          open={sheetFor !== null}
          onOpenChange={(open) => !open && setSheetFor(null)}
          start={sheetFor ?? 0}
          nicknames={settings.nicknames}
          onCorrect={correct}
        />
      )}
    </div>
  );
}

function Field({ label, className, children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <Label className={cn("flex flex-col items-stretch gap-1.5 text-xs text-muted-foreground", className)}>
      {label}
      {children}
    </Label>
  );
}

function UploadCard({
  step,
  title,
  description,
  done,
  children,
}: {
  step: string;
  title: string;
  description: string;
  done: boolean;
  children: React.ReactNode;
}) {
  return (
    <Card className="gap-3 py-4 sm:py-5">
      <CardHeader className="px-4 sm:px-5">
        <CardTitle className="flex items-center gap-2">
          <span
            className={cn(
              "flex size-6 items-center justify-center rounded-full text-xs font-bold transition-colors duration-300",
              done ? "bg-emerald-700 text-white" : "bg-muted text-foreground",
            )}
          >
            {done ? <CheckIcon className="size-3.5" /> : step}
          </span>
          {title}
        </CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="px-4 sm:px-5">{children}</CardContent>
    </Card>
  );
}

// The buttons stay where they are while reading, only disabled, with the
// status in a line of its own below, so nothing moves.
function UploadButtons({
  onFiles,
  busy,
  disabled,
  busyText,
  idleText,
  multiple = false,
  again = false,
}: {
  onFiles: (files: File[]) => void;
  busy: boolean;
  disabled: boolean;
  busyText: string;
  idleText?: string;
  multiple?: boolean;
  again?: boolean;
}) {
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const pdf = useRef<HTMLInputElement>(null);
  const take = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (files.length > 0) onFiles(files);
  };
  // Three inputs, because a picker that takes images and PDFs at once opens
  // the file manager on Android instead of the gallery.
  return (
    <div className="space-y-2">
      <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden" onChange={take} />
      <input ref={gallery} type="file" accept="image/*" multiple={multiple} className="hidden" onChange={take} />
      <input ref={pdf} type="file" accept="application/pdf" multiple={multiple} className="hidden" onChange={take} />
      <div className="grid grid-cols-3 gap-2">
        <Button
          size="lg"
          variant={again ? "outline" : "default"}
          disabled={disabled}
          className={cn("h-16 flex-col gap-1 px-1 text-xs sm:h-11 sm:flex-row sm:gap-2 sm:text-sm", press)}
          onClick={() => camera.current?.click()}
        >
          {busy ? <Loader2Icon className="animate-spin" /> : <CameraIcon />} {again ? "Neu fotografieren" : "Foto"}
        </Button>
        <Button
          size="lg"
          variant="outline"
          disabled={disabled}
          className={cn("h-16 flex-col gap-1 px-1 text-xs sm:h-11 sm:flex-row sm:gap-2 sm:text-sm", press)}
          onClick={() => gallery.current?.click()}
        >
          <ImageIcon /> Galerie
        </Button>
        <Button
          size="lg"
          variant="outline"
          disabled={disabled}
          className={cn("h-16 flex-col gap-1 px-1 text-xs sm:h-11 sm:flex-row sm:gap-2 sm:text-sm", press)}
          onClick={() => pdf.current?.click()}
        >
          <FileUpIcon /> PDF
        </Button>
      </div>
      <p role="status" className={cn("min-h-5 text-sm text-muted-foreground", busy && "animate-pulse")}>
        {busy ? busyText : (idleText ?? "")}
      </p>
    </div>
  );
}

// What sticks out on a player's Wurfschein, for the badge in the list.
function flagOf(line: Line): { text: string; tone: string } | null {
  if (line.guest) return { text: "Aushilfe", tone: "bg-sky-800 text-white" };
  let odd: "zero" | "one" | null = null;
  let mismatch = false;
  for (const set of line.wurfschein) {
    for (const entry of checkSet(set).throws) {
      odd = odd ?? entry.odd;
      mismatch = mismatch || entry.mismatch;
    }
  }
  if (odd) return { text: odd === "zero" ? "0er!" : "1er!", tone: "bg-red-700 text-white" };
  if (mismatch) return { text: "prüfen", tone: "bg-amber-600 text-white" };
  return null;
}

function summaryOf(line: Line) {
  return [
    `${line.errors} Fehler`,
    `${line.total ?? "?"} Kegel`,
    mpText(line.mp),
    line.twos ? `${line.twos}× 2er` : "",
    line.golden ? `${line.golden}× Gold.` : "",
    line.mass ? "Maß" : "",
    swapLabel(line, true),
  ]
    .filter(Boolean)
    .join(" · ");
}

// Phone: one short row per player, a tap opens the sheet to edit.
function PlayerList({
  lines,
  draft,
  nicknames,
  onOpen,
}: {
  lines: Line[];
  draft: Draft;
  nicknames: Record<string, string>;
  onOpen: (index: number) => void;
}) {
  const fees = linesFees(lines, draft.rates, draft.threshold);
  return (
    <ul className="divide-y overflow-hidden rounded-2xl border bg-card md:hidden">
      {lines.map((line, index) => {
        const flag = flagOf(line);
        const sum = fees[index].sum;
        return (
          <li key={index}>
            <button
              type="button"
              onClick={() => onOpen(index)}
              className={cn(
                "flex h-[68px] w-full cursor-pointer items-center gap-2.5 pr-2 pl-3.5 text-left transition-colors duration-150 active:bg-muted",
                line.guest ? "bg-sky-50/60 dark:bg-sky-950/20" : flag?.text.endsWith("!") ? "bg-red-50/70 dark:bg-red-950/20" : "",
              )}
            >
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5 font-medium">
                  <span className={cn("truncate", line.guest && "text-muted-foreground", !line.name && "text-muted-foreground italic")}>
                    {line.name ? displayName(line.name, nicknames) : "Name fehlt"}
                  </span>
                  {flag && <span className={cn("shrink-0 rounded-full px-1.5 py-px text-[11px] font-bold", flag.tone)}>{flag.text}</span>}
                </span>
                <span className="mt-0.5 block truncate text-[13px] text-muted-foreground tabular-nums">{summaryOf(line)}</span>
              </span>
              <span className="w-[4.5rem] shrink-0 text-right font-semibold tabular-nums">{formatEuro(sum)}</span>
              <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground/70" />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

const cellInput =
  "h-9 w-full min-w-0 rounded-md border bg-background px-2 text-sm tabular-nums outline-none transition-[border-color,box-shadow] focus:border-ring focus:ring-[3px] focus:ring-ring/40";

function NumberCell({ value, onChange, label, max = 99, className }: { value: number | null; onChange: (value: number | null) => void; label: string; max?: number; className?: string }) {
  return (
    <input
      aria-label={label}
      inputMode="numeric"
      value={value ?? ""}
      onFocus={(event) => event.target.select()}
      onChange={(event) => {
        const digits = event.target.value.replace(/\D/g, "");
        onChange(digits === "" ? null : Math.min(max, Number(digits)));
      }}
      className={cn(cellInput, className)}
    />
  );
}

// From md on: the table, edited in place.
function PlayerTable({
  lines,
  draft,
  onChange,
  onMore,
}: {
  lines: Line[];
  draft: Draft;
  onChange: (index: number, change: Partial<Line>) => void;
  onMore: (index: number) => void;
}) {
  const fees = linesFees(lines, draft.rates, draft.threshold);
  return (
    <div className="hidden overflow-x-auto rounded-2xl border bg-card md:block">
      <table className="w-full min-w-[760px] border-separate border-spacing-0 text-sm">
        <thead>
          <tr className="text-left text-xs text-muted-foreground [&>th]:border-b [&>th]:bg-muted/40 [&>th]:px-2 [&>th]:py-2.5 [&>th]:font-medium">
            <th scope="col" className="w-[22%] pl-4!">Spieler</th>
            <th scope="col" className="w-[16%]">Stamm / Aushilfe</th>
            <th scope="col" className="w-[8%]">Fehler</th>
            <th scope="col" className="w-[9%]">Kegel</th>
            <th scope="col" className="w-[13%]">Punkt</th>
            <th scope="col" className="w-[7%]">2er</th>
            <th scope="col" className="w-[7%]">Gold.</th>
            <th scope="col" className="w-[5%] text-center">Maß</th>
            <th scope="col" className="w-[9%] text-right">Betrag</th>
            <th scope="col" className="w-[4%] pr-3!">
              <span className="sr-only">Mehr</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {lines.map((line, index) => {
            const flag = flagOf(line);
            const sum = fees[index].sum;
            const set = (change: Partial<Line>) => onChange(index, change);
            const count = (value: number | null) => value ?? 0;
            return (
              <tr
                key={index}
                className={cn(
                  "[&>td]:border-b [&>td]:px-2 [&>td]:py-2 last:[&>td]:border-b-0",
                  line.guest ? "bg-sky-50/60 dark:bg-sky-950/20" : flag?.text.endsWith("!") ? "bg-red-50/70 dark:bg-red-950/20" : "",
                )}
              >
                <td className="pl-4!">
                  <div className="flex items-center gap-1.5">
                    <input
                      aria-label="Name"
                      value={line.name}
                      maxLength={80}
                      placeholder="Nachname, Vorname"
                      onChange={(event) => set({ name: event.target.value })}
                      className={cn(cellInput, "font-medium", line.guest && "text-muted-foreground")}
                    />
                    {flag && !line.guest && <span className={cn("shrink-0 rounded-full px-1.5 py-px text-[11px] font-bold", flag.tone)}>{flag.text}</span>}
                  </div>
                </td>
                <td>
                  <Segmented
                    size="sm"
                    label="Stammspieler oder Aushilfe"
                    value={line.guest ? "guest" : "regular"}
                    onChange={(value) => set({ guest: value === "guest" })}
                    options={[
                      { value: "regular", label: "Stamm", tone: "dark" },
                      { value: "guest", label: "Aushilfe", tone: "blue" },
                    ]}
                  />
                </td>
                <td>
                  <NumberCell label="Fehler" value={line.errors} onChange={(value) => set({ errors: count(value) })} />
                </td>
                <td>
                  <NumberCell label="Kegel" max={1200} value={line.total} onChange={(value) => set({ total: value })} />
                </td>
                <td>
                  <select
                    aria-label="Punkt"
                    className={cn(cellInput, "px-1.5")}
                    value={line.mp === null ? "" : String(line.mp)}
                    onChange={(event) => set({ mp: event.target.value === "" ? null : Number(event.target.value) })}
                  >
                    <option value="">unbekannt</option>
                    {mpOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </td>
                <td>
                  <NumberCell label="Zweier" value={line.twos} onChange={(value) => set({ twos: count(value) })} />
                </td>
                <td>
                  <NumberCell
                    label="Goldene"
                    max={9}
                    value={line.golden}
                    onChange={(value) => set({ golden: count(value) })}
                    className={line.golden > 0 ? "border-yellow-600 bg-yellow-50 dark:bg-yellow-950/40" : undefined}
                  />
                </td>
                <td className="text-center">
                  <input
                    type="checkbox"
                    aria-label="Maß"
                    checked={line.mass}
                    onChange={(event) => set({ mass: event.target.checked })}
                    className="size-[18px] cursor-pointer accent-foreground"
                  />
                </td>
                <td className="text-right font-semibold whitespace-nowrap tabular-nums">
                  {formatEuro(sum)}
                  {line.guest ? (
                    <span className="block text-xs font-normal text-muted-foreground">Aushilfe</span>
                  ) : (
                    line.half && <span className="block text-xs font-normal text-muted-foreground">{swapLabel(line, true)}</span>
                  )}
                </td>
                <td className="pr-3!">
                  <Button type="button" size="icon-sm" variant="ghost" aria-label="Mehr" className={press} onClick={() => onMore(index)}>
                    <MoreHorizontalIcon />
                  </Button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// What a player of a substitution pays, in words, next to the Durchgänge.
function swapHint(line: Line, partner: Line | null, threshold: number) {
  if (line.guest) return "Aushilfe: zahlt nichts.";
  if (line.sets === null) return "Vor der neuen Regel gespeichert: zahlt alles zur Hälfte. Durchgänge wählen, um neu zu rechnen.";
  const general = `Startgebühr, Punkt und unter ${threshold}`;
  const own = "eigene Fehler, 2er, Goldene und Maß";
  const prefix = partner ? "" : "Den eingewechselten Spieler auch als ausgewechselt markieren. ";
  if (partner?.guest) return `${prefix}Wechsel mit einer Aushilfe: zahlt ${general} komplett, dazu ${own}.`;
  const share = generalShare(line, partner);
  if (share === 1) return `${prefix}Zahlt ${general} komplett, dazu ${own}.`;
  if (share === 0.5) return `${prefix}Zahlt ${general} zur Hälfte, dazu ${own}.`;
  return `${prefix}Keine allgemeinen Kosten, nur ${own}.`;
}

// Everything about one player: on a phone the only place to edit, from md on
// for what the table leaves out.
function PlayerSheet({
  index,
  open: wanted,
  draft,
  nicknames,
  onClose,
  onChange,
  onRemove,
  onSheet,
}: {
  index: number | null;
  open: boolean;
  draft: Draft;
  nicknames: Record<string, string>;
  onClose: () => void;
  onChange: (index: number, change: Partial<Line>) => void;
  onRemove: (index: number) => void;
  onSheet: (index: number) => void;
}) {
  const shownIndex = index;
  const line = shownIndex !== null ? draft.lines[shownIndex] : undefined;
  const open = wanted && line !== undefined;
  const set = (change: Partial<Line>) => shownIndex !== null && onChange(shownIndex, change);
  const sum = line && shownIndex !== null ? linesFees(draft.lines, draft.rates, draft.threshold)[shownIndex].sum : 0;
  const nickname = line ? displayName(line.name, nicknames) : "";
  const partnerIndex = shownIndex !== null ? (partnersOf(draft.lines)[shownIndex] ?? null) : null;
  const partner = partnerIndex !== null ? draft.lines[partnerIndex] : null;

  return (
    <Sheet
      open={open}
      onOpenChange={(value) => !value && onClose()}
      title={
        <span className="flex items-baseline justify-between gap-3">
          <span className="truncate">{line?.name ? nickname : "Neuer Spieler"}</span>
          <span className="shrink-0 tabular-nums">{formatEuro(sum)}</span>
        </span>
      }
      footer={
        <Button size="lg" className={cn("h-12 w-full rounded-xl text-base", press)} onClick={onClose}>
          Fertig
        </Button>
      }
    >
      {line && shownIndex !== null && (
        <div className="space-y-4">
          <Field label="Name">
            <Input
              value={line.name}
              maxLength={80}
              placeholder="Nachname, Vorname"
              className="h-11 text-base"
              onChange={(event) => set({ name: event.target.value })}
            />
          </Field>
          <Segmented
            label="Stammspieler oder Aushilfe"
            value={line.guest ? "guest" : "regular"}
            onChange={(value) => set({ guest: value === "guest" })}
            options={[
              { value: "regular", label: "Stammspieler", tone: "dark" },
              { value: "guest", label: "Aushilfe (zahlt nichts)", tone: "blue" },
            ]}
          />
          <div className="grid grid-cols-2 gap-3">
            <Stepper label="Fehler" value={line.errors} onChange={(value) => set({ errors: value ?? 0 })} />
            <Stepper label="Kegel" max={1200} value={line.total} onChange={(value) => set({ total: value })} />
            <Stepper label="Zweier" value={line.twos} onChange={(value) => set({ twos: value ?? 0 })} />
            <Stepper label="Goldene" max={9} value={line.golden} onChange={(value) => set({ golden: value ?? 0 })} />
          </div>
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">Mannschaftspunkt</p>
            <Segmented
              label="Mannschaftspunkt"
              value={line.mp}
              onChange={(value) => set({ mp: value })}
              options={mpOptions.map((option) => ({ value: option.value, label: option.label }))}
            />
          </div>
          <div className="divide-y overflow-hidden rounded-xl border">
            <Switch label="Gespielt" hint="Startgebühr" checked={line.started} onChange={(value) => set({ started: value })} />
            <Switch label="Maß" checked={line.mass} onChange={(value) => set({ mass: value })} />
            <Switch
              label="Ausgewechselt"
              hint="Wechsel während des Spiels"
              checked={line.half}
              onChange={(value) => set({ half: value, sets: value ? (line.sets ?? 2) : null })}
            />
            {draft.rates.conduct > 0 && <Switch label="Unsportlich" checked={line.conduct} onChange={(value) => set({ conduct: value })} />}
            {draft.rates.late > 0 && <Switch label="Zu spät" checked={line.late} onChange={(value) => set({ late: value })} />}
          </div>
          {line.half && (
            <div className="animate-in space-y-1.5 duration-200 fade-in-0 motion-reduce:animate-none">
              <p className="text-xs text-muted-foreground">
                Durchgänge gespielt
                {partner && ` · Wechsel mit ${partner.name ? displayName(partner.name, nicknames) : "?"}`}
              </p>
              <Segmented
                label="Durchgänge gespielt"
                value={line.sets}
                onChange={(value) => {
                  set({ sets: value });
                  if (partnerIndex !== null) onChange(partnerIndex, { sets: 4 - value });
                }}
                options={[1, 2, 3].map((value) => ({ value, label: `${value} von 4`, tone: "dark" as const }))}
              />
              <p className="text-xs leading-relaxed text-muted-foreground">{swapHint(line, partner, draft.threshold)}</p>
            </div>
          )}
          {line.wurfschein.length > 0 && (
            <Button variant="outline" size="lg" className={cn("h-11 w-full", press)} onClick={() => onSheet(shownIndex)}>
              Wurfschein Wurf für Wurf ansehen
            </Button>
          )}
          <Button
            variant="ghost"
            size="lg"
            className={cn("h-11 w-full text-destructive hover:text-destructive", press)}
            onClick={() => onRemove(shownIndex)}
          >
            <TrashIcon /> Spieler entfernen
          </Button>
        </div>
      )}
    </Sheet>
  );
}

// What the Wurfscheine say: Goldene (and near misses at throw 29, with why
// they don't count), Zweier, and where the read numbers don't fit the
// pictures.
function Findings({
  checks,
  nicknames,
  onOpen,
  className,
}: {
  checks: { line: Line; sets: ReturnType<typeof checkSet>[] }[];
  nicknames: Record<string, string>;
  onOpen: (index: number) => void;
  className?: string;
}) {
  const golden = checks.flatMap((entry, lineIndex) =>
    entry.sets.flatMap((set, setIndex) =>
      set.throws.filter((t) => t.golden || t.nearGolden).map((t) => ({ lineIndex, name: entry.line.name, setIndex, check: t })),
    ),
  );
  const twos = checks.flatMap((entry, lineIndex) =>
    entry.sets.flatMap((set, setIndex) => set.throws.filter((t) => t.two).map((t) => ({ lineIndex, name: entry.line.name, setIndex, check: t }))),
  );
  const mismatches = checks
    .map((entry, lineIndex) => ({ lineIndex, name: entry.line.name, count: entry.sets.reduce((sum, set) => sum + set.throws.filter((t) => t.mismatch).length, 0) }))
    .filter((entry) => entry.count > 0);
  const firstWithSheet = checks.findIndex((entry) => entry.sets.length > 0);

  return (
    <aside aria-labelledby="findings" className={cn("grid gap-4 rounded-2xl border bg-card p-4 md:grid-cols-2 md:p-5", className)}>
      <div className="md:col-span-2">
        <h2 id="findings" className="text-lg font-semibold">
          Aus den Wurfscheinen
        </h2>
        <p className="text-xs text-muted-foreground">● gefallen · ○ steht noch. Gezählt wird nach dem Bild.</p>
      </div>

      {mismatches.length > 0 && (
        <ul className="space-y-1.5 md:col-span-2">
          {mismatches.map((entry) => (
            <li key={entry.lineIndex}>
              <button
                type="button"
                onClick={() => onOpen(entry.lineIndex)}
                className={cn("flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-lg bg-amber-50 px-3 text-left text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200", press)}
              >
                <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-amber-600 text-[11px] font-bold text-white">?</span>
                <span className="min-w-0 flex-1">
                  <b>{displayName(entry.name, nicknames)}</b>: {entry.count === 1 ? "1 Zahl passt" : `${entry.count} Zahlen passen`} nicht zum Bild
                </span>
                <ChevronRightIcon className="size-4 shrink-0" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="space-y-2">
        <h3 className="text-xs font-semibold tracking-wide text-yellow-800 uppercase dark:text-yellow-400">
          Goldene · {golden.filter((entry) => entry.check.golden).length} gezählt
        </h3>
        {golden.length === 0 && <p className="text-sm text-muted-foreground">Kein Wurf 29 mit nur einem stehenden Kegel.</p>}
        {golden.map((entry) => {
          const parts = [
            [true, "29. Wurf"],
            [entry.check.pins === 0, entry.check.pins === 0 ? "0 Kegel" : `${entry.check.pins} statt 0`],
            [entry.check.fault, entry.check.fault ? "F dran" : "kein F"],
            [entry.check.down === 8, "8 schwarz, 1 weiß"],
          ] as const;
          return (
            <button
              key={`${entry.lineIndex}-${entry.setIndex}`}
              type="button"
              onClick={() => onOpen(entry.lineIndex)}
              className={cn(
                "flex w-full cursor-pointer gap-3 rounded-xl border p-2.5 text-left",
                press,
                entry.check.golden ? "border-yellow-500 bg-yellow-50 dark:bg-yellow-950/30" : "bg-background",
              )}
            >
              <span className="flex shrink-0 flex-col items-center gap-0.5">
                <PinDiagram picture={entry.check.picture} className="w-12 rounded-lg border bg-background" />
                <span className="font-mono text-[11px] text-muted-foreground">
                  29 <b className="text-foreground">{entry.check.pins}</b>
                  <b className={cn("text-foreground", !entry.check.fault && "invisible")}>F</b>
                </span>
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">
                  {displayName(entry.name, nicknames)} · Satz {entry.setIndex + 1}
                </span>
                <span className="mt-1 grid grid-cols-2 gap-x-2 gap-y-0.5 text-xs">
                  {parts.map(([ok, text]) => (
                    <span key={text} className={ok ? "text-emerald-800 dark:text-emerald-400" : "text-red-700 dark:text-red-400"}>
                      {ok ? "✓" : "✗"} {text}
                    </span>
                  ))}
                </span>
                <span className={cn("mt-1 block text-[13px] font-bold", entry.check.golden ? "text-yellow-800 dark:text-yellow-400" : "text-muted-foreground")}>
                  {entry.check.golden ? "Goldener, zählt" : "Kein Goldener"}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      <div className="space-y-2">
        <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Zweier · {twos.length} gezählt</h3>
        {twos.length === 0 ? (
          <p className="text-sm text-muted-foreground">Kein Bild mit 7 weiß und 2 schwarz.</p>
        ) : (
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-6 md:grid-cols-4 xl:grid-cols-6">
            {twos.map((entry) => (
              <button
                key={`${entry.lineIndex}-${entry.setIndex}-${entry.check.index}`}
                type="button"
                onClick={() => onOpen(entry.lineIndex)}
                className={cn("flex cursor-pointer flex-col items-center gap-0.5 rounded-xl border bg-background py-2", press)}
              >
                <PinDiagram picture={entry.check.picture} className="w-10" />
                <span className="w-full truncate px-1 text-center text-xs font-semibold">{displayName(entry.name, nicknames)}</span>
                <span className="text-[11px] text-muted-foreground">
                  S{entry.setIndex + 1} · W{entry.check.index + 1}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {firstWithSheet >= 0 && (
        <Button variant="secondary" size="lg" className={cn("h-11 w-full md:col-span-2 md:w-auto md:justify-self-start", press)} onClick={() => onOpen(mismatches[0]?.lineIndex ?? firstWithSheet)}>
          Wurfscheine Wurf für Wurf ansehen
        </Button>
      )}
    </aside>
  );
}
