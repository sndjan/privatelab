"use client";

import { CheckIcon, PlaneIcon, ThermometerIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { addDays, planFor, WEEKDAYS, WEEKDAY_NAMES, type MemberWeek } from "./calc";
import { colorOf, type Member, type Settings } from "./data";
import type { GymData } from "./store";

// This week, one row per member: what was entered per day, planned days
// dashed, and the count against the goal.
export function WeekBoard({
  data,
  rows,
  settings,
  today,
}: {
  data: GymData;
  rows: { member: Member; week: MemberWeek }[];
  settings: Settings;
  today: string;
}) {
  const start = rows[0]?.week.week.start;
  if (!start) return null;
  return (
    <section aria-label="Diese Woche" className="rounded-2xl border bg-card p-3">
      <div className="grid grid-cols-[3.5rem_repeat(7,minmax(0,1fr))_2.5rem] items-center gap-1.5 text-center text-[11px] text-muted-foreground">
        <span />
        {WEEKDAYS.map((label, index) => (
          <span key={label} className={cn(addDays(start, index) === today && "font-bold text-foreground")}>
            {label}
          </span>
        ))}
        <span />
      </div>
      <div className="mt-1.5 space-y-1.5">
        {rows.map(({ member, week }) => {
          const color = colorOf(member.color);
          const plan = planFor(member.id, start, data.prefs, data.planWeeks).days;
          const done = week.count >= settings.perWeek;
          return (
            <div key={member.id} className="grid grid-cols-[3.5rem_repeat(7,minmax(0,1fr))_2.5rem] items-center gap-1.5">
              <span className="truncate text-sm font-semibold">{member.name}</span>
              {week.days.map((checkin, index) => {
                const day = addDays(start, index);
                const planned = plan.includes(index) && !checkin && day >= today;
                const label = `${member.name}, ${WEEKDAY_NAMES[index]}: ${
                  checkin?.kind === "gym" ? "Gym" : checkin?.kind === "joker" ? "Joker" : checkin?.kind === "sick" ? "krank" : planned ? "geplant" : "nichts"
                }`;
                return (
                  <span
                    key={day}
                    role="img"
                    aria-label={label}
                    title={label}
                    className={cn(
                      "flex h-8 items-center justify-center rounded-lg",
                      !checkin && !planned && "bg-muted",
                      planned && "border-2 border-dashed",
                    )}
                    style={
                      checkin?.kind === "gym"
                        ? { backgroundColor: color.hex, color: color.on }
                        : checkin
                          ? { backgroundColor: color.soft, color: color.hex }
                          : planned
                            ? { borderColor: color.hex }
                            : undefined
                    }
                  >
                    {checkin?.kind === "gym" && <CheckIcon className="size-4" strokeWidth={3} />}
                    {checkin?.kind === "joker" && <PlaneIcon className="size-4" />}
                    {checkin?.kind === "sick" && <ThermometerIcon className="size-4" />}
                  </span>
                );
              })}
              <span
                className={cn("text-right font-mono text-sm font-medium tabular-nums", done ? "text-good-foreground" : "text-muted-foreground")}
              >
                {week.count}/{settings.perWeek}
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}
