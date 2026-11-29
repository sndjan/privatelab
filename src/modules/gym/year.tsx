"use client";

import { HeartIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { challengeWeeks, formatEuro, formatShort, isActive, summarize, type WeekStatus } from "./calc";
import { colorOf } from "./data";
import type { GymData } from "./store";
import { Panel, SubHeader } from "./ui";

const statusLabel: Record<WeekStatus, string> = {
  before: "geschafft (vor der App)",
  done: "geschafft",
  sick: "krank, zählt nicht",
  open: "läuft",
  missed: "verpasst",
  future: "kommt noch",
  left: "ausgestiegen",
};

export function YearView({ data, today }: { data: GymData; today: string }) {
  const settings = data.settings!;
  const weeks = challengeWeeks(settings);
  const summaries = summarize(data.members, data.checkins, settings, today);
  const past = weeks.filter((week) => week.start <= today).length;
  const totalPenalty = summaries.reduce((sum, summary) => sum + summary.penalty, 0);

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <SubHeader title="Das Jahr" />
      <p className="-mt-2 text-sm text-muted-foreground">
        {formatShort(settings.startDate)}–{formatShort(settings.endDate)} · {weeks.length} Wochen
      </p>

      {summaries.map((summary) => {
        const color = colorOf(summary.member.color);
        const counted = summary.weeks.filter((week) => week.status !== "future" && week.status !== "left" && week.status !== "open").length;
        return (
          <Panel
            key={summary.member.id}
            title={summary.member.name}
            aside={
              <span className="text-sm text-muted-foreground">
                {isActive(summary.member, today) ? (
                  <>
                    <strong className="text-foreground">{counted - summary.missed}/{counted}</strong> Wochen geschafft
                  </>
                ) : (
                  `ausgestiegen am ${formatShort(summary.member.leftOn!)}`
                )}
              </span>
            }
          >
            <div className="grid grid-cols-[repeat(13,minmax(0,1fr))] gap-1">
              {summary.weeks.map((week) => {
                const style =
                  week.status === "done"
                    ? { backgroundColor: color.hex }
                    : week.status === "before"
                      ? { backgroundColor: color.hex, opacity: 0.55 }
                      : week.status === "sick"
                        ? { backgroundColor: color.soft }
                        : undefined;
                return (
                  <span
                    key={week.week.start}
                    role="img"
                    aria-label={`Woche ${week.week.number}: ${statusLabel[week.status]}`}
                    title={`Woche ${week.week.number} (${formatShort(week.week.start)}): ${statusLabel[week.status]}${week.status === "open" || week.status === "done" ? `, ${week.count}/${settings.perWeek}` : ""}`}
                    className={cn(
                      "aspect-square rounded-[5px]",
                      week.status === "open" && "border-2 border-dashed border-muted-foreground",
                      week.status === "missed" && "bg-destructive",
                      (week.status === "future" || week.status === "left") && "bg-muted",
                    )}
                    style={style}
                  />
                );
              })}
            </div>
          </Panel>
        );
      })}

      <div className="flex flex-wrap gap-x-4 gap-y-2 px-1 text-xs text-muted-foreground">
        <Legend className="bg-foreground">geschafft</Legend>
        <Legend className="bg-foreground opacity-55">vor der App</Legend>
        <Legend className="bg-muted-foreground/30">krank</Legend>
        <Legend className="border-2 border-dashed border-muted-foreground">läuft</Legend>
        <Legend className="bg-destructive">verpasst</Legend>
      </div>

      <Panel title="Urlaubs-Joker">
        {summaries.map((summary) => {
          const color = colorOf(summary.member.color);
          return (
            <div key={summary.member.id} className="space-y-1.5">
              <div className="flex justify-between text-sm">
                <span>{summary.member.name}</span>
                <span className="font-mono">
                  {summary.jokersLeft} von {settings.jokers} übrig
                </span>
              </div>
              <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${Math.max(1, settings.jokers)}, minmax(0, 1fr))` }}>
                {Array.from({ length: settings.jokers }, (_, index) => (
                  <span
                    key={index}
                    className="h-2.5 rounded-sm"
                    style={{ backgroundColor: index < summary.jokersUsed ? "var(--border)" : color.hex }}
                  />
                ))}
              </div>
            </div>
          );
        })}
      </Panel>

      <Panel>
        <div className="flex items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-good text-good-foreground">
            <HeartIcon className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-semibold">Spendenkasse: {formatEuro(totalPenalty)}</p>
            <p className="text-sm text-muted-foreground">
              {totalPenalty === 0
                ? `Noch keine Woche verpasst. ${formatEuro(settings.penaltyEur)} je verpasste Woche.`
                : summaries
                    .filter((summary) => summary.missed > 0)
                    .map((summary) => `${summary.member.name}: ${summary.missed}× = ${formatEuro(summary.penalty)}`)
                    .join(" · ")}
            </p>
          </div>
        </div>
      </Panel>

      <details className="rounded-2xl border bg-card p-4">
        <summary className="cursor-pointer font-semibold">Regeln</summary>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm leading-relaxed">
          <li>{settings.perWeek}× pro Woche Krafttraining, je mindestens 30 Minuten im Gym</li>
          <li>Beweis: irgendein Bild im Gym (ein Screenshot aus der Tracking-App geht auch)</li>
          <li>Es zählt nur Gym. Krank: die Woche gilt nicht als verpasst</li>
          <li>{settings.jokers} Joker für Urlaub, jeder zählt wie ein Training</li>
          <li>Verpasste Woche: {formatEuro(settings.penaltyEur)} Spende an eine ausgewählte Orga</li>
          <li>
            Jahr: Platz 3 zahlt {formatEuro(settings.prizeThird)}, Platz 2 {formatEuro(settings.prizeSecond)} fürs Erlebnis. Bei Gleichstand
            teilen sich die Plätze die Beträge.
          </li>
        </ul>
        <p className="mt-3 text-xs text-muted-foreground">
          {past} von {weeks.length} Wochen sind angefangen. Wochen vor dem {formatShort(settings.trackedFrom)} liefen über WhatsApp und zählen
          als geschafft.
        </p>
      </details>
    </div>
  );
}

function Legend({ className, children }: { className: string; children: React.ReactNode }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={cn("size-3 rounded-[3px]", className)} aria-hidden="true" />
      {children}
    </span>
  );
}
