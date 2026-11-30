"use client";

import { BarChart3Icon, BellIcon, CalendarRangeIcon, CameraIcon, SendIcon, Settings2Icon } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Suspense, useLayoutEffect, useRef, useState } from "react";
import { Loading } from "@/components/loading";
import { ViewLink as Link } from "@/lib/query/view-link";
import { WeekBoard } from "./board";
import { challengeWeeks, checkinsByMember, isActive, memberWeek, mondayOf, summarize, todayInGermany, weekOf } from "./calc";
import { CheckinSheet } from "./checkin-sheet";
import type { Checkin } from "./data";
import { Feed } from "./feed";
import { PlanView } from "./plan";
import { SetupView } from "./setup";
import { StatsView } from "./stats";
import { useGymView, useLiveUpdates, usePhotoUrls, usePostCheckin, useSendMessage, type GymData } from "./store";
import { PATH } from "./ui";
import { YearView } from "./year";

type Pending = ReturnType<typeof useGymView>["pending"];

export function GymApp() {
  return (
    <Suspense fallback={<Loading />}>
      <Shell />
    </Suspense>
  );
}

function Shell() {
  const searchParams = useSearchParams();
  const { data, pending } = useGymView();
  useLiveUpdates();
  const view = searchParams.get("view");
  const today = todayInGermany();

  if (!data.settings) return <p className="text-muted-foreground">Die Challenge ist noch nicht eingerichtet (Migration fehlt).</p>;
  if (view === "setup" && data.me.isAdmin) return <SetupView data={data} />;
  if (data.members.length === 0) {
    return (
      <div className="mx-auto max-w-xl space-y-3">
        <p className="text-muted-foreground">Noch keine Teilnehmer.</p>
        {data.me.isAdmin && (
          <Link href={`${PATH}?view=setup`} className="font-medium text-brand underline-offset-4 hover:underline">
            Im Setup anlegen
          </Link>
        )}
      </div>
    );
  }
  if (view === "jahr") return <YearView data={data} today={today} />;
  if (view === "stats") return <StatsView data={data} today={today} />;
  if (view === "plan") return <PlanView data={data} today={today} />;
  return <ChatView data={data} pending={pending} today={today} />;
}

function ChatView({ data, pending, today }: { data: GymData; pending: Pending; today: string }) {
  const settings = data.settings!;
  const weeks = challengeWeeks(settings);
  const byMember = checkinsByMember(data.checkins);
  const current = weekOf(weeks, today) ?? { index: 0, number: 0, start: mondayOf(today), end: today };
  const active = data.members.filter((member) => isActive(member, today));
  const rows = active.map((member) => ({ member, week: memberWeek(member, current, byMember.get(member.id), settings, today) }));
  const me = data.members.find((member) => member.id === data.me.memberId) ?? null;
  const jokersLeft = me ? (summarize([me], data.checkins, settings, today)[0]?.jokersLeft ?? 0) : 0;
  const weeksLeft = weeks.filter((week) => week.start > today).length;

  // How many count in the week of a check-in up to and including it, "2/3".
  const countLabel = (checkin: GymData["checkins"][number]) => {
    const week = weekOf(weeks, checkin.day);
    if (!week) return "";
    const n = data.checkins.filter(
      (other) => other.memberId === checkin.memberId && other.kind !== "sick" && other.day >= week.start && other.day <= checkin.day,
    ).length;
    return `${n}/${settings.perWeek}`;
  };
  const weekCount = (day: string) => {
    const week = weekOf(weeks, day);
    if (!week || !me) return 0;
    return data.checkins.filter((other) => other.memberId === me.id && other.kind !== "sick" && other.day >= week.start && other.day <= week.end).length;
  };

  const [sheet, setSheet] = useState<{ key: number; file: File | null; edit?: Checkin } | null>(null);
  const camera = useRef<HTMLInputElement>(null);
  const post = usePostCheckin();
  const photoUrl = usePhotoUrls(data.checkins.map((checkin) => checkin.photoPath).filter((path): path is string => Boolean(path)));

  // A photo posts at once for today; only when today has an entry already
  // the sheet asks which day it is for.
  const quickPost = (file: File) => {
    if (!me) return;
    const taken = data.checkins.some((checkin) => checkin.memberId === me.id && checkin.day === today);
    if (taken) return setSheet({ key: Date.now(), file });
    post({ userId: data.me.userId, memberId: me.id, day: today, kind: "gym", note: "", file });
  };

  // Open at the newest message, and follow new ones while at the bottom.
  const total = data.checkins.length + data.messages.length;
  const seen = useRef(-1);
  useLayoutEffect(() => {
    const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 160;
    if (seen.current === -1 || (total > seen.current && atBottom)) window.scrollTo({ top: document.documentElement.scrollHeight });
    seen.current = total;
  }, [total]);

  return (
    <div className="mx-auto max-w-xl pb-44">
      <div className="sticky top-0 z-30 -mx-4 space-y-3 bg-background/95 px-4 pt-1 pb-3 backdrop-blur">
        <div className="flex items-center gap-1">
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-xl font-bold">{settings.title}</h2>
            <p className="text-sm text-muted-foreground">
              {current.number > 0 ? `Woche ${current.number} von ${weeks.length}` : "Außerhalb der Challenge"}
              {weeksLeft > 0 && ` · noch ${weeksLeft} ${weeksLeft === 1 ? "Woche" : "Wochen"}`}
            </p>
          </div>
          <NavIcon href={`${PATH}?view=jahr`} label="Jahr, Joker und Kasse" icon={CalendarRangeIcon} />
          <NavIcon href={`${PATH}?view=stats`} label="Statistik" icon={BarChart3Icon} />
          {me && <NavIcon href={`${PATH}?view=plan`} label="Planen und Mitteilungen" icon={BellIcon} />}
          {data.me.isAdmin && <NavIcon href={`${PATH}?view=setup`} label="Setup" icon={Settings2Icon} />}
        </div>
        <WeekBoard data={data} rows={rows} settings={settings} today={today} />
      </div>

      <div className="pt-2">
        <Feed data={data} pending={pending} photoUrl={photoUrl} today={today} count={countLabel} onEdit={(checkin) => setSheet({ key: Date.now(), file: null, edit: checkin })} />
      </div>

      {me ? (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] backdrop-blur">
          <div className="mx-auto max-w-xl space-y-2 px-3 pt-2.5 pb-3">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => camera.current?.click()}
                className="flex h-14 flex-1 cursor-pointer items-center justify-center gap-2.5 rounded-2xl bg-brand text-lg font-semibold text-brand-foreground transition-transform active:scale-[0.98]"
              >
                <CameraIcon className="size-6" /> Ich war im Gym
              </button>
              <button
                type="button"
                onClick={() => setSheet({ key: Date.now(), file: null })}
                className="h-14 cursor-pointer rounded-2xl border bg-card px-3 text-sm leading-tight font-medium text-muted-foreground hover:text-foreground"
              >
                Nachtragen,
                <br />
                Krank, Joker
              </button>
            </div>
            <input
              ref={camera}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0] ?? null;
                event.target.value = "";
                if (file) quickPost(file);
              }}
            />
            <Composer memberId={me.id} />
          </div>
        </div>
      ) : (
        <p className="fixed inset-x-0 bottom-0 z-40 border-t bg-card p-4 text-center text-sm text-muted-foreground">
          Du bist noch nicht als Teilnehmer eingetragen{data.me.isAdmin ? " (Setup)" : ""}.
        </p>
      )}

      {sheet && (
        <CheckinSheet
          key={sheet.key}
          data={data}
          settings={settings}
          today={today}
          initialFile={sheet.file}
          edit={sheet.edit}
          photoUrl={photoUrl}
          jokersLeft={jokersLeft}
          weekCount={weekCount}
          onClose={() => setSheet(null)}
        />
      )}
    </div>
  );
}

function NavIcon({ href, label, icon: Icon }: { href: string; label: string; icon: React.ComponentType<{ className?: string }> }) {
  return (
    <Link
      href={href}
      aria-label={label}
      title={label}
      className="flex size-11 shrink-0 items-center justify-center rounded-xl text-muted-foreground hover:bg-muted hover:text-foreground"
    >
      <Icon className="size-5" />
    </Link>
  );
}

// The message field: Enter sends, the text shows at once.
function Composer({ memberId }: { memberId: string }) {
  const sendMessage = useSendMessage();
  const [text, setText] = useState("");
  const input = useRef<HTMLInputElement>(null);

  const send = () => {
    const body = text.trim();
    if (!body) return;
    setText("");
    sendMessage(memberId, body);
    requestAnimationFrame(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "smooth" }));
    input.current?.focus();
  };

  return (
    <form
      className="flex items-center gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
    >
      <label htmlFor="gym-message" className="sr-only">
        Nachricht
      </label>
      <input
        ref={input}
        id="gym-message"
        value={text}
        maxLength={1000}
        onChange={(event) => setText(event.target.value)}
        placeholder="Nachricht"
        autoComplete="off"
        enterKeyHint="send"
        className="h-11 min-w-0 flex-1 rounded-full border bg-card px-4 text-[15px] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
      />
      <button
        type="submit"
        aria-label="Senden"
        disabled={!text.trim()}
        className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full bg-foreground text-background disabled:opacity-40"
      >
        <SendIcon className="size-5" />
      </button>
    </form>
  );
}
