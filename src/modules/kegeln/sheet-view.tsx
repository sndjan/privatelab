"use client";

import { ArrowRightIcon, XIcon } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { checkSet, displayName, pictureOf, type Line, type SetCheck, type ThrowCheck } from "./data";
import { PinDiagram, press, Segmented } from "./ui";

export type Correction = { line: number; set: number; throw: number; pins: number; fault: boolean; picture: string | null };

// The Wurfschein as the app read it, rebuilt throw by throw, to compare with
// the paper: what doesn't add up is marked, a tap on a throw shows why it
// counts (or not) and lets you correct it. On a phone one Satz at a time in
// rows of 5, from lg on all four in rows of 15 like the paper, with the
// details beside them.
export function SheetView({
  lines,
  open,
  onOpenChange,
  start,
  nicknames,
  onCorrect,
}: {
  lines: Line[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  start: number;
  nicknames: Record<string, string>;
  onCorrect?: (correction: Correction) => void;
}) {
  const withSheet = lines.map((line, index) => ({ line, index })).filter((entry) => entry.line.wurfschein.length > 0);
  const [chosen, setChosen] = useState(start);
  const current = withSheet.find((entry) => entry.index === chosen) ?? withSheet[0];

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/40 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          className="fixed inset-0 z-50 flex flex-col bg-background outline-none duration-200 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:slide-in-from-bottom-4 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 lg:inset-4 lg:rounded-2xl lg:border lg:shadow-xl"
        >
          <header className="flex h-14 shrink-0 items-center gap-2 border-b px-2 pt-[env(safe-area-inset-top)] lg:px-4">
            <DialogPrimitive.Close className={cn("flex size-11 cursor-pointer items-center justify-center rounded-full hover:bg-muted", press)} aria-label="Schließen">
              <XIcon className="size-5" />
            </DialogPrimitive.Close>
            <div className="min-w-0 flex-1">
              <DialogPrimitive.Title className="truncate text-base font-semibold">Wurfschein digital</DialogPrimitive.Title>
              <p className="truncate text-xs text-muted-foreground">So hat die App den Zettel gelesen</p>
            </div>
          </header>
          {withSheet.length > 1 && (
            <nav aria-label="Spieler" className="flex h-14 shrink-0 items-center gap-1.5 overflow-x-auto border-b px-3 lg:px-5">
              {withSheet.map((entry) => {
                const issues = entry.line.wurfschein.reduce((sum, set) => sum + countIssues(checkSet(set)), 0);
                const active = entry.index === current?.index;
                return (
                  <button
                    key={entry.index}
                    type="button"
                    aria-current={active || undefined}
                    onClick={() => setChosen(entry.index)}
                    className={cn(
                      "flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-sm",
                      press,
                      active ? "border-foreground bg-foreground text-background" : "bg-background hover:bg-muted",
                    )}
                  >
                    {displayName(entry.line.name, nicknames)}
                    <span
                      className={cn(
                        "flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 text-[11px] font-bold tabular-nums",
                        issues > 0 ? "bg-amber-600 text-white" : "invisible",
                      )}
                    >
                      {issues}
                    </span>
                  </button>
                );
              })}
            </nav>
          )}
          {current ? (
            <PlayerSheet key={current.index} line={current.line} lineIndex={current.index} onCorrect={onCorrect} />
          ) : (
            <p className="p-6 text-sm text-muted-foreground">Noch kein Wurfschein eingelesen.</p>
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

const countIssues = (check: SetCheck) => check.throws.filter((entry) => entry.mismatch).length + (check.warnings.some((w) => w.includes("auf dem Zettel")) ? 1 : 0);

type Kind = "mismatch" | "golden" | "odd" | "two" | "plain";

const kindOf = (entry: ThrowCheck): Kind =>
  entry.mismatch ? "mismatch" : entry.golden ? "golden" : entry.odd ? "odd" : entry.two ? "two" : "plain";

const cellLook: Record<Kind, { box: string; badge: string; text: string }> = {
  mismatch: { box: "bg-amber-50 ring-2 ring-amber-600 dark:bg-amber-950/40", badge: "bg-amber-600", text: "?" },
  golden: { box: "bg-yellow-50 ring-2 ring-yellow-600 dark:bg-yellow-950/40", badge: "bg-yellow-700", text: "G" },
  odd: { box: "bg-red-50 ring-2 ring-red-700 dark:bg-red-950/40", badge: "bg-red-700", text: "!" },
  two: { box: "bg-sky-50 ring-1 ring-sky-700/60 dark:bg-sky-950/40", badge: "bg-sky-800", text: "2er" },
  plain: { box: "bg-background ring-1 ring-border", badge: "invisible", text: "" },
};

function PlayerSheet({ line, lineIndex, onCorrect }: { line: Line; lineIndex: number; onCorrect?: (correction: Correction) => void }) {
  const checks = line.wurfschein.map(checkSet);
  const firstIssue = findFirstIssue(checks);
  const [satz, setSatz] = useState(firstIssue?.set ?? 0);
  const [selected, setSelected] = useState<{ set: number; throw: number } | null>(null);
  const [onlyOdd, setOnlyOdd] = useState(false);
  // From lg on the details are always beside the sheet.
  const shown = selected ?? firstIssue ?? { set: 0, throw: 0 };
  const shownCheck = checks[shown.set]?.throws[shown.throw];

  const totals = checks.reduce(
    (sum, check) => {
      for (const entry of check.throws) {
        if (entry.mismatch) sum.mismatch += 1;
        if (entry.odd) sum.odd += 1;
        if (entry.two) sum.two += 1;
        if (entry.golden) sum.golden += 1;
      }
      return sum;
    },
    { mismatch: 0, odd: 0, two: 0, golden: 0 },
  );

  const pick = (set: number, index: number) => {
    setSatz(set);
    setSelected({ set, throw: index });
  };

  return (
    <div className="relative flex min-h-0 flex-1 flex-col lg:flex-row">
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pt-3 pb-8 lg:px-5">
        <div className="mx-auto max-w-5xl space-y-3">
          <div className="grid grid-cols-2 gap-1.5 text-xs font-semibold sm:flex sm:flex-wrap">
            <span className={cn("rounded-lg px-2.5 py-1.5", totals.mismatch ? "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200" : "bg-muted text-muted-foreground")}>
              ? {totals.mismatch} {totals.mismatch === 1 ? "Zahl passt" : "Zahlen passen"} nicht zum Bild
            </span>
            <span className={cn("rounded-lg px-2.5 py-1.5", totals.odd ? "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200" : "bg-muted text-muted-foreground")}>
              ! {totals.odd} auffällig
            </span>
            <span className="rounded-lg bg-sky-100 px-2.5 py-1.5 text-sky-900 dark:bg-sky-950 dark:text-sky-200">{totals.two} Zweier</span>
            <span className="rounded-lg bg-muted px-2.5 py-1.5 text-muted-foreground">
              {totals.golden} {totals.golden === 1 ? "Goldener" : "Goldene"}
            </span>
          </div>

          <div className="lg:hidden">
            <Segmented
              label="Satz"
              value={satz}
              onChange={(value) => {
                setSatz(value);
                setSelected(null);
              }}
              options={checks.map((check, index) => ({
                value: index,
                label: (
                  <span className="relative inline-flex items-center gap-1.5">
                    Satz {index + 1}
                    <span className={cn("size-2 rounded-full", countIssues(check) > 0 ? "bg-amber-600" : "bg-transparent")} />
                  </span>
                ),
              }))}
            />
          </div>

          <div className="flex h-9 items-center justify-between gap-3">
            <span className="flex gap-3 text-xs text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-full bg-foreground" /> gefallen
              </span>
              <span className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-full border-[1.5px] border-foreground" /> steht
              </span>
            </span>
            <button
              type="button"
              aria-pressed={onlyOdd}
              onClick={() => setOnlyOdd(!onlyOdd)}
              className={cn(
                "h-9 cursor-pointer rounded-full border px-3 text-[13px]",
                press,
                onlyOdd ? "border-foreground bg-foreground text-background" : "bg-background hover:bg-muted",
              )}
            >
              Nur Auffälliges
            </button>
          </div>

          {checks.map((check, set) => (
            <section
              key={set}
              aria-label={`Satz ${set + 1}`}
              className={cn("rounded-xl border bg-card", set === satz ? "block" : "hidden lg:block", countIssues(check) > 0 && "border-amber-500")}
            >
              <SetHeader index={set} check={check} sheet={line.wurfschein[set]} />
              {[
                { label: "In die Vollen · Wurf 1–15", from: 0 },
                { label: "Abräumen · Wurf 16–30", from: 15 },
              ].map((row) => (
                <div key={row.from} className="px-2 pb-2 lg:px-3">
                  <p className="px-1 pt-2 pb-1.5 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{row.label}</p>
                  <div className="grid grid-cols-5 gap-1.5 lg:grid-cols-15 lg:gap-1">
                    {check.throws.slice(row.from, row.from + 15).map((entry) => {
                      const kind = kindOf(entry);
                      const isSelected = shown.set === set && shown.throw === entry.index && (selected !== null || isLg());
                      return (
                        <button
                          key={entry.index}
                          type="button"
                          onClick={() => pick(set, entry.index)}
                          aria-label={`Wurf ${entry.index + 1}: ${entry.pins}${entry.fault ? " F" : ""}`}
                          className={cn(
                            "relative flex h-20 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-lg lg:h-[74px]",
                            press,
                            cellLook[kind].box,
                            isSelected && "ring-[3px] ring-foreground",
                            onlyOdd && kind === "plain" && !isSelected && "opacity-30",
                          )}
                        >
                          <PinDiagram picture={entry.picture} className="w-11 lg:w-10" />
                          <span className="font-mono text-[11px] whitespace-nowrap text-muted-foreground">
                            {entry.index + 1}{" "}
                            <b className={cn("text-sm", entry.mismatch ? "text-amber-700 dark:text-amber-400" : "text-foreground")}>{entry.pins}</b>
                            <b className={cn("text-foreground", !entry.fault && "invisible")}>F</b>
                          </span>
                          <span
                            className={cn(
                              "absolute top-1 right-1 min-w-3.5 rounded px-[3px] text-center text-[9px] leading-[15px] font-bold text-white",
                              cellLook[kind].badge,
                            )}
                          >
                            {cellLook[kind].text}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </section>
          ))}
        </div>
      </div>

      {shownCheck && (
        <aside className="hidden w-[360px] shrink-0 overflow-y-auto border-l p-5 lg:block">
          <ThrowDetail
            key={`${shown.set}-${shown.throw}`}
            set={shown.set}
            check={shownCheck}
            onCorrect={onCorrect && ((patch) => onCorrect({ line: lineIndex, set: shown.set, throw: shown.throw, ...patch }))}
          />
        </aside>
      )}

      {selected && shownCheck && (
        <div className="absolute inset-0 z-10 flex flex-col justify-end bg-black/40 animate-in fade-in-0 duration-150 lg:hidden">
          <button type="button" aria-label="Details schließen" className="flex-1 cursor-default" onClick={() => setSelected(null)} />
          <div className="max-h-[88%] overflow-y-auto overscroll-contain rounded-t-2xl bg-background px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))] animate-in slide-in-from-bottom duration-200 ease-out">
            <span aria-hidden className="mx-auto mb-2 block h-1.5 w-10 rounded-full bg-muted-foreground/30" />
            <ThrowDetail
              key={`${shown.set}-${shown.throw}`}
              set={shown.set}
              check={shownCheck}
              onClose={() => setSelected(null)}
              onCorrect={onCorrect && ((patch) => onCorrect({ line: lineIndex, set: shown.set, throw: shown.throw, ...patch }))}
            />
          </div>
        </div>
      )}
    </div>
  );
}

// Where to start: where something is wrong, else nowhere (the first Satz).
function findFirstIssue(checks: SetCheck[]) {
  for (const [set, check] of checks.entries()) {
    const entry = check.throws.find((t) => t.mismatch) ?? check.throws.find((t) => t.golden || t.odd);
    if (entry) return { set, throw: entry.index };
  }
  return null;
}

// Only for which cell looks selected before anything was tapped.
const isLg = () => typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches;

function SetHeader({ index, check, sheet }: { index: number; check: SetCheck; sheet: Line["wurfschein"][number] }) {
  const stat = (label: string, read: number, paper: number | null) => ({ label, read, paper, ok: paper === null || paper === read });
  const stats = [stat("Volle", check.volle, sheet.volle), stat("Abräumer", check.abraeumer, sheet.abraeumer), stat("Fehlwurf", check.faults, sheet.fehlwurf), stat("Gesamt", check.volle + check.abraeumer, sheet.gesamt)];
  return (
    <div className="border-b bg-muted/40 px-3 py-2.5 lg:flex lg:items-baseline lg:gap-5">
      <h3 className="mb-2 text-[15px] font-semibold lg:mb-0">Satz {index + 1}</h3>
      <dl className="grid grid-cols-4 gap-1.5 lg:flex lg:gap-5">
        {stats.map((entry) => (
          <div key={entry.label} className={cn("rounded-lg border bg-background px-2 py-1.5 lg:border-0 lg:bg-transparent lg:p-0", !entry.ok && "border-amber-500")}>
            <dt className="text-[11px] text-muted-foreground lg:inline lg:text-[13px]">{entry.label} </dt>
            <dd className={cn("text-lg leading-tight font-semibold tabular-nums lg:inline lg:text-[13px]", !entry.ok && "text-amber-700 dark:text-amber-400")}>
              {entry.read}
              <span className="block text-[10px] font-normal whitespace-nowrap lg:inline lg:text-[13px]">
                {entry.ok ? (entry.paper === null ? "" : " ✓") : ` Zettel: ${entry.paper}`}
              </span>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function ThrowDetail({
  set,
  check,
  onClose,
  onCorrect,
}: {
  set: number;
  check: ThrowCheck;
  onClose?: () => void;
  onCorrect?: (patch: { pins: number; fault: boolean; picture: string | null }) => void;
}) {
  const [pins, setPins] = useState(String(check.pins));
  const [fault, setFault] = useState(check.fault);
  const [picture, setPicture] = useState(check.picture);
  const after = picture;
  const white = after ? after.filter((pin) => !pin).length : null;
  const black = after ? 9 - white! : null;
  const standingBefore = check.before ? check.before.filter((pin) => !pin).length : null;
  const byPicture = after && check.before ? black! - check.before.filter(Boolean).length : null;
  const changed = pins !== String(check.pins) || fault !== check.fault || (picture && check.picture ? pictureOf(picture) !== pictureOf(check.picture) : picture !== check.picture);

  const item = (tone: "ok" | "warn" | "off" | "red", title: string, text: string) => ({ tone, title, text });
  const goldenParts = [
    [check.index === 28, "Wurf 29"],
    [check.pins === 0, "Ergebnis 0"],
    [check.fault, "F dran"],
    [check.down === 8, "8 schwarz, 1 weiß"],
  ] as const;
  const items = [
    check.mismatch
      ? item("warn", "Zahl passt nicht zum Bild", byPicture === null ? "Das Bild passt nicht zum Wurf davor." : `Laut Bild ${byPicture} gefallen, gelesen wurde ${check.pins}${check.fault && check.pins > 0 ? " mit F" : ""}.`)
      : item("ok", "Zahl passt zum Bild", byPicture === null ? "Kein Bild gelesen." : `${byPicture} gefallen, ${check.pins} gelesen.`),
    check.two ? item("ok", "Zweier", "7 weiß, 2 schwarz.") : item("off", "Kein Zweier", black === null ? "Kein Bild gelesen." : `${white} weiß, ${black} schwarz (nötig: 7 und 2).`),
    check.golden
      ? item("ok", "Goldener", "Wurf 29, 0, F, 8 schwarz und 1 weiß.")
      : item("off", "Kein Goldener", check.index === 28 ? goldenParts.map(([ok, text]) => `${ok ? "✓" : "✗"} ${text}`).join(" · ") : "Nur im 29. Wurf möglich."),
    check.odd
      ? item("red", check.odd === "zero" ? "Kompletter 0er" : "Nur 1 Kegel", "Wird beim Prüfen rot hervorgehoben.")
      : item("off", "Nicht auffällig", "Kein 0er und kein einzelner Kegel aufs volle Bild."),
  ];
  const tones = {
    ok: { dot: "bg-emerald-700", box: "bg-emerald-50 dark:bg-emerald-950/40", mark: "✓" },
    warn: { dot: "bg-amber-600", box: "bg-amber-50 dark:bg-amber-950/40", mark: "!" },
    red: { dot: "bg-red-700", box: "bg-red-50 dark:bg-red-950/40", mark: "!" },
    off: { dot: "bg-muted-foreground/50", box: "bg-muted/50", mark: "–" },
  };

  return (
    <div className="space-y-3">
      <div>
        <p className="text-xs tracking-wide text-muted-foreground uppercase">Ausgewählter Wurf</p>
        <h3 className="text-lg font-semibold">
          Satz {set + 1} · Wurf {check.index + 1}
        </h3>
        <p className="text-sm text-muted-foreground">{check.index < 15 ? "In die Vollen" : "Abräumen"}</p>
      </div>
      <div className="flex items-center justify-center gap-3 rounded-xl bg-muted/50 p-3">
        <figure className="flex flex-col items-center gap-1">
          <PinDiagram picture={check.before} className="w-[88px] rounded-lg border bg-background" label="Bild vor dem Wurf" />
          <figcaption className="text-xs text-muted-foreground">vorher: {standingBefore ?? "?"} stehen</figcaption>
        </figure>
        <ArrowRightIcon aria-hidden className="size-5 text-muted-foreground" />
        <figure className="flex flex-col items-center gap-1">
          <PinDiagram
            picture={after ?? Array(9).fill(false)}
            className="w-[88px] rounded-lg border-2 border-foreground bg-background"
            label="Bild nach dem Wurf"
            onToggle={onCorrect ? (pin) => setPicture((current) => (current ?? Array<boolean>(9).fill(false)).map((down, k) => (k === pin ? !down : down))) : undefined}
          />
          <figcaption className="text-xs text-muted-foreground">nachher: {black ?? "?"} schwarz</figcaption>
        </figure>
      </div>
      {onCorrect && <p className="-mt-1 text-center text-xs text-muted-foreground">Kegel im Bild antippen, um es zu korrigieren.</p>}
      <div className="grid grid-cols-3 gap-1.5 text-center">
        {[
          { label: "Gelesen", value: String(check.pins), warn: check.mismatch },
          { label: "Laut Bild", value: byPicture === null ? "?" : String(byPicture), warn: false },
          { label: "F dran", value: check.fault ? "ja" : "nein", warn: false },
        ].map((box) => (
          <div key={box.label} className="rounded-lg border px-1 py-1.5">
            <p className="text-[11px] text-muted-foreground">{box.label}</p>
            <p className={cn("text-xl font-semibold tabular-nums", box.warn && "text-amber-700 dark:text-amber-400")}>{box.value}</p>
          </div>
        ))}
      </div>
      <ul className="space-y-1.5">
        {items.map((entry) => (
          <li key={entry.title} className={cn("flex items-start gap-2.5 rounded-lg px-3 py-2", tones[entry.tone].box)}>
            <span className={cn("mt-px flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white", tones[entry.tone].dot)}>
              {tones[entry.tone].mark}
            </span>
            <span className="text-[13px] leading-snug">
              <b className="font-semibold">{entry.title}</b>
              <span className="block text-muted-foreground">{entry.text}</span>
            </span>
          </li>
        ))}
      </ul>
      {onCorrect ? (
        <form
          className="grid grid-cols-[5.5rem_4.5rem_minmax(0,1fr)] items-end gap-2 border-t pt-3"
          onSubmit={(event) => {
            event.preventDefault();
            const value = Math.max(0, Math.min(9, Math.round(Number(pins) || 0)));
            onCorrect({ pins: fault ? 0 : value, fault, picture: picture ? pictureOf(picture) : null });
            onClose?.();
          }}
        >
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            Richtige Zahl
            <input
              inputMode="numeric"
              enterKeyHint="done"
              value={pins}
              onFocus={(event) => event.target.select()}
              onChange={(event) => setPins(event.target.value.replace(/\D/g, "").slice(0, 1))}
              className="h-11 rounded-lg border bg-background text-center text-lg font-semibold text-foreground tabular-nums outline-none focus:ring-2 focus:ring-ring/50"
            />
          </label>
          <button
            type="button"
            aria-pressed={fault}
            onClick={() => setFault(!fault)}
            className={cn("h-11 cursor-pointer rounded-lg border text-sm font-semibold", press, fault ? "border-foreground bg-foreground text-background" : "bg-background")}
          >
            F
          </button>
          <button type="submit" disabled={!changed} className={cn("h-11 cursor-pointer rounded-lg bg-foreground text-sm font-semibold text-background disabled:opacity-40", press)}>
            Korrigieren
          </button>
          <p className="col-span-3 text-xs text-muted-foreground">Zweier, Goldene und Summen werden danach neu gezählt.</p>
        </form>
      ) : (
        <p className="border-t pt-3 text-xs text-muted-foreground">Zum Korrigieren das Spiel bearbeiten.</p>
      )}
    </div>
  );
}
