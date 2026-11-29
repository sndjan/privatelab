"use client";

import { formatEuro, formatShort, memberStats, standings, summarize, WEEKDAYS, WEEKDAY_NAMES } from "./calc";
import { colorOf } from "./data";
import type { GymData } from "./store";
import { Avatar, Panel, SubHeader } from "./ui";

// Only what was entered in the app counts here (weeks before it are missing),
// except the year ranking and the missed weeks.
export function StatsView({ data, today }: { data: GymData; today: string }) {
  const settings = data.settings!;
  const summaries = summarize(data.members, data.checkins, settings, today);
  const stats = summaries.map((summary) => memberStats(summary, data.checkins, settings));
  const shown = stats.filter((entry) => !entry.member.leftOn || entry.member.leftOn >= today || entry.trainings > 0);
  const table = summaries.filter((summary) => shown.some((entry) => entry.member.id === summary.member.id));

  const totals = WEEKDAYS.map((_, day) => shown.reduce((sum, entry) => sum + entry.perWeekday[day], 0));
  const max = Math.max(1, ...totals);
  const best = totals.indexOf(Math.max(...totals));
  const ranking = standings(summaries, settings, today);
  const pot = ranking.reduce((sum, row) => sum + row.pays, 0);

  const rows: { label: string; value: (index: number) => string }[] = [
    { label: "Trainings", value: (index) => String(shown[index].trainings) },
    { label: `${settings.perWeek + 1}× oder öfter pro Woche`, value: (index) => String(shown[index].overWeeks) },
    { label: "Joker genutzt", value: (index) => `${table[index].jokersUsed}/${settings.jokers}` },
    { label: "Verpasste Wochen", value: (index) => String(table[index].missed) },
    { label: "Wochen am Stück", value: (index) => String(table[index].streak) },
  ];

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <SubHeader title="Statistik" />
      <p className="-mt-2 text-sm text-muted-foreground">Trainings und Tage seit {formatShort(settings.trackedFrom)}, als die App übernommen hat.</p>

      <section className="rounded-2xl bg-hero p-4 text-hero-foreground">
        <div className="grid items-baseline gap-x-2 gap-y-2.5" style={{ gridTemplateColumns: `1fr repeat(${shown.length}, 4.5rem)` }}>
          <span />
          {shown.map((entry) => (
            <span key={entry.member.id} className="truncate text-right text-sm font-semibold" style={{ color: colorOf(entry.member.color).soft }}>
              {entry.member.name}
            </span>
          ))}
          {rows.map((row) => (
            <Row key={row.label} label={row.label} values={shown.map((_, index) => row.value(index))} />
          ))}
        </div>
      </section>

      <Panel
        title="An welchen Tagen ihr geht"
        aside={
          <span className="flex gap-3 text-xs text-muted-foreground">
            {shown.map((entry) => (
              <span key={entry.member.id} className="flex items-center gap-1">
                <span className="size-2.5 rounded-sm" style={{ backgroundColor: colorOf(entry.member.color).hex }} />
                {entry.member.name}
              </span>
            ))}
          </span>
        }
      >
        <div className="grid grid-cols-7 items-end gap-1.5">
          {WEEKDAYS.map((label, day) => {
            const counts = shown.map((entry) => entry.perWeekday[day]);
            const top = Math.max(...counts);
            const winners = shown.filter((_, index) => counts[index] === top && top > 0);
            const winner = winners.length === 1 ? winners[0].member : null;
            return (
              <div key={label} className="flex flex-col items-center gap-1">
                <span className="font-mono text-[11px] text-muted-foreground">{totals[day]}</span>
                <div
                  className="flex h-32 w-7 flex-col justify-end gap-0.5"
                  role="img"
                  aria-label={`${WEEKDAY_NAMES[day]}: ${shown.map((entry, index) => `${entry.member.name} ${counts[index]}`).join(", ")}`}
                >
                  {shown.map((entry, index) => (
                    <div
                      key={entry.member.id}
                      className="w-full rounded-[3px]"
                      style={{ height: `${(counts[index] / max) * 100}%`, backgroundColor: colorOf(entry.member.color).hex }}
                    />
                  ))}
                </div>
                <span className={day === best && totals[day] > 0 ? "text-xs font-bold" : "text-xs"}>{label}</span>
                {winner ? (
                  <Avatar member={winner} className="size-6 text-[11px]" />
                ) : (
                  <span className="flex size-6 items-center justify-center rounded-full bg-muted text-[11px] text-muted-foreground" aria-hidden="true">
                    =
                  </span>
                )}
              </div>
            );
          })}
        </div>
        <p className="text-sm text-muted-foreground">
          {totals[best] > 0 ? (
            <>
              Euer Tag ist der <strong className="text-foreground">{WEEKDAY_NAMES[best]}</strong> ({totals[best]}×). Der Kreis zeigt, wer an dem Tag
              öfter war.
            </>
          ) : (
            "Noch keine Trainings in der App."
          )}
        </p>
      </Panel>

      <Panel title="Auf den letzten Drücker">
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1 rounded-xl bg-bad p-3">
            <p className="text-sm font-semibold text-bad-foreground">Fr + Sa + So</p>
            <p className="text-sm">Alles erst am Wochenende</p>
            <p className="pt-1 font-mono text-sm">{shown.map((entry) => `${entry.member.name} ${entry.weekendOnly}`).join(" · ")}</p>
          </div>
          <div className="space-y-1 rounded-xl bg-muted p-3">
            <p className="text-sm font-semibold text-muted-foreground">Erst ab Freitag</p>
            <p className="text-sm">Mindestens 2 noch am Wochenende</p>
            <p className="pt-1 font-mono text-sm">{shown.map((entry) => `${entry.member.name} ${entry.lateStart}`).join(" · ")}</p>
          </div>
        </div>
      </Panel>

      <Panel className="py-1">
        <Line label="Nachgetragen" value={shown.map((entry) => `${entry.member.name} ${entry.late}`).join(" · ")} />
        <Line label="Krank gemeldet" value={shown.map((entry) => `${entry.member.name} ${entry.sickDays}`).join(" · ")} last />
      </Panel>

      <Panel title="Jahreswertung">
        <ol className="space-y-2">
          {ranking.map((row) => (
            <li key={row.member.id} className="flex items-center gap-3 text-sm">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-bold">{row.place}</span>
              <span className="min-w-0 flex-1 truncate">
                {row.member.name}
                <span className="text-muted-foreground">
                  {row.left ? " · ausgestiegen" : ` · ${row.missed} verpasst`}
                  {row.tiedWith > 0 && " · Gleichstand"}
                </span>
              </span>
              <span className="font-mono text-muted-foreground">{row.pays > 0 ? formatEuro(row.pays) : "–"}</span>
            </li>
          ))}
        </ol>
        {pot > 0 && <p className="text-sm text-muted-foreground">Stand jetzt hat das Erlebnis {formatEuro(pot)}.</p>}
      </Panel>
    </div>
  );
}

function Row({ label, values }: { label: string; values: string[] }) {
  return (
    <>
      <span className="text-sm text-hero-muted">{label}</span>
      {values.map((value, index) => (
        <span key={index} className="text-right font-mono text-lg tabular-nums">
          {value}
        </span>
      ))}
    </>
  );
}

function Line({ label, value, last }: { label: string; value: string; last?: boolean }) {
  return (
    <div className={last ? "flex justify-between gap-3 py-3 text-sm" : "flex justify-between gap-3 border-b py-3 text-sm"}>
      <span>{label}</span>
      <span className="text-right font-semibold">{value}</span>
    </div>
  );
}
