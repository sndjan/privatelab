"use client";

import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import {
  ArrowRightIcon,
  ChartColumnIcon,
  CheckIcon,
  ChevronLeftIcon,
  ClockIcon,
  HouseIcon,
  ListIcon,
  SettingsIcon,
  SlidersHorizontalIcon,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { dataQuery } from "@/lib/query/data";
import { cn } from "@/lib/utils";
import { addSource, setSeen, syncChannels } from "./actions";
import { Dial } from "./dial";
import { fontVariables } from "./fonts";
import { Library } from "./library";
import type { Video, ZeitfensterState } from "./loaders";
import { ChannelScreen, durationLabel, Overview } from "./overview";
import { Player } from "./player";
import { LockedView, PinDialogHost, PresetCards, ProBadge, ProBar, ProTeaser, StatsScreen } from "./pro";
import { applyPending, endSession, recordWatch, startSession } from "./pro-actions";
import { availability, DEFAULT_RULES, deviceLabel, sessionEnd, weekday } from "./rules";
import { SettingsScreen, type SettingsTab } from "./settings";
import { starterChannels } from "./starter";
import "./zeitfenster.css";

const display = "font-[family-name:var(--font-zf-display)]";
const PRESETS = [10, 20, 30, 45, 60];
const STARTER_STORE = "zeitfenster-starter";
// Free: only this many channels count.
export const FREE_CHANNELS = 5;

// A running session: when it started, how many seconds it had and which
// groups it shows (null: all). Saved in the account, so every device and a
// reload see the same countdown; id is null until it is saved.
type Session = { id: string | null; startedAt: number; total: number; groupIds: string[] | null };

const pill =
  "flex h-10 items-center rounded-full border border-[#2A2A32] px-4 text-[13px] font-medium text-zinc-300 transition-colors hover:bg-[#17171C] active:scale-95 lg:h-[42px] lg:px-5 lg:text-sm";

// The module in the browser, from the query cache (see index.tsx).
export function ZeitfensterApp() {
  const { data } = useSuspenseQuery(dataQuery("zeitfenster", "state"));
  return <ZeitfensterView data={data} />;
}

function ZeitfensterView({ data }: { data: ZeitfensterState }) {
  const queryClient = useQueryClient();
  const [screen, setScreen] = useState<"time" | "library" | "settings" | "stats">("time");
  const [settingsTab, setSettingsTab] = useState<SettingsTab>("channels");
  // In a session: the channel whose videos are open, if any.
  const [channelId, setChannelId] = useState<string | null>(null);
  const [minutes, setMinutes] = useState(25);
  const [presetId, setPresetId] = useState<string | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  // Set once the page runs in the browser, then by the clock.
  const [now, setNow] = useState(0);
  const [playing, setPlaying] = useState<Video | null>(null);
  const playStart = useRef(0);
  const [loading, setLoading] = useState<string | null>(null);
  const refresh = useCallback(() => queryClient.invalidateQueries({ queryKey: ["zeitfenster"] }), [queryClient]);
  const scroller = useRef<HTMLDivElement>(null);
  const glow = useRef<HTMLDivElement>(null);

  const pro = data.settings.pro;
  const rules = pro ? data.settings.rules : DEFAULT_RULES;

  // The module covers the whole screen: the page behind it doesn't scroll.
  useEffect(() => {
    const root = document.documentElement;
    const before = root.style.overflow;
    root.style.overflow = "hidden";
    return () => {
      root.style.overflow = before;
    };
  }, []);

  // A new screen starts at the top.
  useEffect(() => {
    scroller.current?.scrollTo({ top: 0 });
  }, [screen, session?.startedAt, playing, channelId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the clock starts after hydration
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), session ? 250 : 1000);
    return () => clearInterval(timer);
  }, [session]);

  // A session running in the account (also one started on another device)
  // is picked up; one ended elsewhere stops here too.
  useEffect(() => {
    const t = Date.now();
    if (!session) {
      const running = data.sessions.find((s) => !s.endedAt && sessionEnd(s) > t);
      if (running) {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- follows the saved sessions
        setSession({ id: running.id, startedAt: Date.parse(running.startedAt), total: running.totalS, groupIds: running.groupIds });
      }
    } else if (session.id && data.sessions.find((s) => s.id === session.id)?.endedAt) {
      setSession(null);
      setPlaying(null);
    }
  }, [data.sessions, session]);

  // A loosened rule whose wait is over applies now.
  const applied = useRef(false);
  useEffect(() => {
    const at = data.settings.pendingAt;
    if (applied.current || !at || now < Date.parse(at)) return;
    applied.current = true;
    void applyPending()
      .then(refresh)
      .finally(() => (applied.current = false));
  }, [data.settings.pendingAt, now, refresh]);

  // Adds channels one after the other (each loads its videos), with progress.
  const addChannels = useCallback(
    async (handles: string[]) => {
      let added = 0;
      for (const [index, handle] of handles.entries()) {
        setLoading(`Lade Kanäle … ${index + 1} von ${handles.length}`);
        const group = starterChannels.find((c) => c.handle === handle)?.group;
        const result = await addSource(handle, group).catch(() => null);
        if (result?.ok) added++;
        await refresh();
      }
      setLoading(null);
      if (added < handles.length)
        toast.error(`${handles.length - added} ${handles.length - added === 1 ? "Kanal ließ" : "Kanäle ließen"} sich nicht laden.`);
    },
    [refresh],
  );

  // First visit with an empty list: load the starter channels once.
  // Otherwise new videos of the channels, at most every few hours.
  const synced = useRef(false);
  useEffect(() => {
    if (synced.current || !data.hasKey) return;
    synced.current = true;
    if (data.channels.length === 0 && data.videos.length === 0) {
      if (localStorage.getItem(STARTER_STORE)) return;
      localStorage.setItem(STARTER_STORE, "1");
      void Promise.resolve().then(() => addChannels(starterChannels.map((c) => c.handle)));
      return;
    }
    void syncChannels().then((result) => {
      if (result.added > 0) void refresh();
    });
  }, [data.hasKey, data.channels.length, data.videos.length, refresh, addChannels]);

  const availability_ = now ? availability(rules, data.sessions, now) : null;
  const maxMinutes = availability_?.ok ? Math.max(1, Math.floor(availability_.maxS / 60)) : 60;
  const chosen = Math.min(minutes, maxMinutes);
  const preset = pro ? data.presets.find((p) => p.id === presetId) : undefined;

  const start = () => {
    if (availability_ && !availability_.ok) return;
    const startedAt = Date.now();
    const groupIds = preset && preset.groupIds.length ? preset.groupIds : null;
    const next: Session = { id: null, startedAt, total: chosen * 60, groupIds };
    setNow(startedAt);
    setSession(next);
    startSession(next.total, groupIds, deviceLabel(navigator.userAgent))
      .then((row) => {
        setSession((s) => (s && s.startedAt === startedAt ? { ...s, id: row.id } : s));
        return refresh();
      })
      .catch(() => toast.error("Die Session ließ sich nicht speichern."));
  };
  const end = () => {
    const id = session?.id;
    if (id) {
      const endedAt = new Date().toISOString();
      queryClient.setQueryData(dataQuery("zeitfenster", "state").queryKey, (old) =>
        old ? { ...old, sessions: old.sessions.map((s) => (s.id === id ? { ...s, endedAt } : s)) } : old,
      );
      void endSession(id).then(refresh);
    }
    setSession(null);
    setPlaying(null);
    setChannelId(null);
    setPresetId(null);
  };

  const play = (video: Video) => {
    playStart.current = Date.now();
    setPlaying(video);
  };
  // Leaving the player: the time played counts for the statistics.
  const closePlayer = (video: Video, seen: boolean) => {
    const seconds = (Date.now() - playStart.current) / 1000;
    if (seconds >= 5) void recordWatch(video.id, seconds).catch(() => {});
    setPlaying(null);
    if (!seen) return;
    queryClient.setQueryData(dataQuery("zeitfenster", "state").queryKey, (old) =>
      old ? { ...old, videos: old.videos.map((v) => (v.id === video.id ? { ...v, seen: true } : v)) } : old,
    );
    setSeen(video.id, true)
      .then(refresh)
      .catch(() => toast.error("Speichern hat nicht geklappt."));
  };

  // Ticked off in the overview: gone right away, with a way back.
  const tickOff = (video: Video) => {
    const mark = (seen: boolean) =>
      queryClient.setQueryData(dataQuery("zeitfenster", "state").queryKey, (old) =>
        old ? { ...old, videos: old.videos.map((v) => (v.id === video.id ? { ...v, seen } : v)) } : old,
      );
    mark(true);
    setSeen(video.id, true).catch(() => {
      mark(false);
      toast.error("Speichern hat nicht geklappt.");
    });
    toast("Als gesehen abgehakt", {
      action: {
        label: "Rückgängig",
        onClick: () => {
          mark(false);
          setSeen(video.id, false)
            .then(refresh)
            .catch(() => toast.error("Speichern hat nicht geklappt."));
        },
      },
    });
  };

  // Which channels count: in Free only the first few; with Pro, groups
  // hidden today and the groups of the session's preset are left out.
  const today = now ? weekday(now) : -1;
  const hiddenGroups = new Set(pro && today >= 0 ? data.groups.filter((g) => !(g.days & (1 << today))).map((g) => g.id) : []);
  const sessionGroups = session?.groupIds ?? (screen === "time" && preset?.groupIds.length ? preset.groupIds : null);
  const counted = (pro ? data.channels : data.channels.slice(0, FREE_CHANNELS)).filter(
    (c) =>
      c.enabled &&
      !(c.groupId && hiddenGroups.has(c.groupId)) &&
      (!sessionGroups || (c.groupId !== null && sessionGroups.includes(c.groupId))),
  );
  const channelById = new Map(counted.map((c) => [c.id, c]));
  const shownChannels = pro ? counted : counted.map((c) => ({ ...c, favorite: false }));
  const available = data.videos.filter((v) => {
    if (v.seen) return false;
    if (v.channelId === null) return !sessionGroups;
    const channel = channelById.get(v.channelId);
    return Boolean(channel) && (!pro || v.durationS >= channel!.minDurationS);
  });

  const openSettings = (tab: SettingsTab) => {
    setSettingsTab(tab);
    setScreen("settings");
  };
  const back = () => setScreen("time");

  let content: React.ReactNode;
  if (screen === "settings") {
    content = <SettingsScreen data={data} now={now} tab={settingsTab} onTab={setSettingsTab} onBack={back} onChanged={refresh} />;
  } else if (screen === "stats") {
    content = (
      <div className="zf-screen flex flex-1 flex-col">
        <div className="flex h-[60px] items-center justify-between pr-5 pl-2 lg:h-[72px] lg:border-b lg:border-[#16161B] lg:px-12">
          <button
            type="button"
            onClick={back}
            className="flex h-11 items-center gap-1.5 rounded-full pr-3 text-sm font-medium text-zinc-300 hover:text-zinc-100"
          >
            <ChevronLeftIcon className="size-[22px] lg:size-5" aria-hidden="true" />
            Zurück
          </button>
          <ProBadge />
        </div>
        <div className="px-5 pb-12 lg:px-12 lg:pt-6">
          <h2 className={cn(display, "mb-4 text-[28px] font-semibold tracking-[-0.6px] lg:text-4xl")}>Statistik</h2>
          {pro ? (
            <StatsScreen data={data} now={now} />
          ) : (
            <ProTeaser
              title="Statistik"
              points={["Wochenübersicht nach Gruppen", "Serien: Tage am Stück im Limit", "Monatsrückblick mit Lieblingskanälen"]}
            />
          )}
        </div>
      </div>
    );
  } else if (screen === "library") {
    content = (
      <Library
        data={data}
        onBack={back}
        onGroups={() => openSettings("channels")}
        onChanged={refresh}
        onAddChannels={addChannels}
        busy={Boolean(loading)}
        freeLimit={pro ? null : FREE_CHANNELS}
      />
    );
  } else if (!session) {
    const fitNow = available.filter((v) => v.durationS <= chosen * 60).length;
    const fitText =
      data.videos.length === 0 ? "Noch keine Videos in deiner Liste" : fitNow === 1 ? "1 Video passt rein" : `${fitNow} Videos passen rein`;
    const limitText =
      pro && availability_?.ok && (rules.dailyLimitMin !== null || rules.to !== null) && maxMinutes < 60
        ? `Heute noch ${maxMinutes} Min möglich`
        : null;
    content = (
      <TimeScreen
        minutes={chosen}
        setMinutes={(m) => {
          setMinutes(m);
          setPresetId(null);
        }}
        fitText={limitText ? `${fitText} · ${limitText}` : fitText}
        hasVideos={data.videos.length > 0}
        onStart={start}
        startLabel={preset ? `${preset.name} starten` : undefined}
        onLibrary={() => setScreen("library")}
        onStats={() => setScreen("stats")}
        onSettings={() => openSettings(pro ? "rules" : "channels")}
        locked={availability_ && !availability_.ok ? <LockedView availability={availability_} rules={rules} now={now} /> : null}
        presets={
          pro ? (
            <PresetCards
              data={data}
              selected={presetId}
              onPick={(id) => {
                setPresetId(id);
                const p = data.presets.find((x) => x.id === id);
                if (p) setMinutes(p.minutes);
              }}
              onNew={() => openSettings("presets")}
            />
          ) : null
        }
      />
    );
  } else {
    const left = Math.max(0, session.total - (now - session.startedAt) / 1000);
    const bar = (
      <Countdown
        left={left}
        total={session.total}
        playing={Boolean(playing)}
        onEnd={end}
        onBack={playing ? () => closePlayer(playing, false) : null}
        onSettings={() => openSettings("channels")}
      />
    );
    if (playing) {
      content = (
        <>
          {bar}
          <PlayerScreen video={playing} onSeen={() => closePlayer(playing, true)} onBack={() => closePlayer(playing, false)} />
        </>
      );
    } else {
      // Only what still fits into the time left; the rest is never shown.
      // Newest first, as the loader sorts them.
      const fitting = available.filter((v) => v.durationS <= left);
      const openChannel = channelId ? shownChannels.find((c) => c.id === channelId) : undefined;
      content = (
        <>
          {bar}
          {openChannel ? (
            <ChannelScreen
              channel={openChannel}
              fitting={fitting}
              now={now}
              onPick={play}
              onSeen={tickOff}
              onBack={() => setChannelId(null)}
            />
          ) : fitting.length > 0 ? (
            <Overview
              fitting={fitting}
              channels={shownChannels}
              groups={data.groups.filter((g) => !hiddenGroups.has(g.id))}
              now={now}
              onPick={play}
              onSeen={tickOff}
              onChannel={setChannelId}
              onGroups={() => openSettings("channels")}
            />
          ) : (
            <div className="zf-in flex flex-1 flex-col items-center justify-center gap-2 px-6 pb-16 text-center">
              <ClockIcon className="size-11 text-[#FF8A5B]" strokeWidth={1.8} aria-hidden="true" />
              <span className={cn(display, "text-[22px] font-semibold lg:text-3xl")}>
                {left > 0 ? "Das war’s für heute" : "Zeit ist um"}
              </span>
              <span className="max-w-64 text-sm leading-relaxed text-zinc-400 lg:text-base">
                {left > 0 ? "In die verbleibende Zeit passt kein Video mehr." : "Für heute ist Schluss."}
              </span>
              <button
                type="button"
                onClick={end}
                className="mt-4 h-12 rounded-full bg-[#FF8A5B] px-6 text-sm font-semibold text-[#1A0E08] transition-transform active:scale-[0.98]"
              >
                Fertig
              </button>
            </div>
          )}
        </>
      );
    }
  }

  return (
    <div
      ref={scroller}
      onPointerMove={(event) => {
        // A soft light follows the mouse.
        if (event.pointerType !== "mouse" || !glow.current) return;
        glow.current.style.setProperty("--zf-x", `${event.clientX}px`);
        glow.current.style.setProperty("--zf-y", `${event.clientY}px`);
        glow.current.style.opacity = "1";
      }}
      onPointerLeave={() => {
        if (glow.current) glow.current.style.opacity = "0";
      }}
      className={cn(
        fontVariables,
        "fixed inset-0 z-40 overflow-x-hidden overflow-y-auto overscroll-contain bg-[#0A0A0C] font-[family-name:var(--font-zf-body)] text-zinc-100",
        "pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)]",
      )}
    >
      <div
        ref={glow}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 opacity-0 transition-opacity duration-500"
        style={{
          background: "radial-gradient(520px circle at var(--zf-x, 50%) var(--zf-y, 50%), rgba(255, 138, 91, 0.07), transparent 70%)",
        }}
      />
      <ProBar pro={pro} />
      <div className="relative flex min-h-[calc(100%-36px)] flex-col">
        {loading && (
          <div className="flex items-center gap-2 border-b border-[#16161B] px-5 py-2.5 text-xs text-zinc-300 lg:px-12">
            <span className="zf-pulse size-2 rounded-full bg-[#FF8A5B]" />
            {loading}
          </div>
        )}
        {content}
      </div>
      <PinDialogHost />
    </div>
  );
}

// The logo: a red play button with an hourglass in it.
function Logo() {
  return (
    <div className="flex items-center gap-2.5 lg:gap-3">
      <svg viewBox="0 0 100 70" className="h-6 w-auto flex-none lg:h-7" aria-hidden="true">
        <rect width="100" height="70" rx="20" fill="#FF0000" />
        <path d="M38 17h24L50 35l12 18H38l12-18z" fill="#FFFFFF" stroke="#FFFFFF" strokeWidth="4" strokeLinejoin="round" />
      </svg>
      <span className={cn(display, "text-lg font-bold lg:text-xl")}>TimeYourTube</span>
    </div>
  );
}

function TimeScreen({
  minutes,
  setMinutes,
  fitText,
  hasVideos,
  onStart,
  startLabel,
  onLibrary,
  onStats,
  onSettings,
  locked,
  presets: presetCards,
}: {
  minutes: number;
  setMinutes: (minutes: number) => void;
  fitText: string;
  hasVideos: boolean;
  onStart: () => void;
  startLabel?: string;
  onLibrary: () => void;
  onStats: () => void;
  onSettings: () => void;
  // With Pro: shown instead of the dial while a rule blocks watching.
  locked: React.ReactNode;
  presets: React.ReactNode;
}) {
  const presets = (
    <div className="flex justify-center gap-2 lg:justify-start lg:gap-2.5">
      {PRESETS.map((preset) => (
        <button
          key={preset}
          type="button"
          onClick={() => setMinutes(preset)}
          aria-pressed={preset === minutes}
          className={cn(
            "h-10 min-w-[52px] rounded-full border px-3 text-sm font-semibold transition-[background-color,border-color,color,transform] duration-300 active:scale-95 lg:h-[46px] lg:min-w-16 lg:px-4 lg:text-[15px]",
            preset === minutes ? "border-[#FF8A5B] bg-[#FF8A5B] text-[#1A0E08]" : "border-[#2A2A32] text-zinc-300 hover:bg-[#17171C]",
          )}
        >
          {preset}
          <span className="hidden lg:inline"> Min</span>
        </button>
      ))}
    </div>
  );
  const startButton = hasVideos ? (
    <button
      type="button"
      onClick={onStart}
      className="flex h-[58px] w-full items-center justify-center flex-none gap-2.5 rounded-full bg-[#FF8A5B] text-base font-semibold whitespace-nowrap text-[#1A0E08] shadow-[0_12px_34px_#FF8A5B55] transition-transform hover:brightness-105 active:scale-[0.98] lg:h-[60px] lg:w-auto lg:px-[34px] lg:text-[17px]"
    >
      {startLabel ?? "Los geht’s"}
      <ArrowRightIcon className="size-[18px] lg:size-5" strokeWidth={2.5} aria-hidden="true" />
    </button>
  ) : (
    <button
      type="button"
      onClick={onLibrary}
      className="h-[58px] w-full rounded-full border border-[#2A2A32] text-[15px] font-semibold text-zinc-200 transition-colors hover:bg-[#17171C] lg:h-[60px] lg:w-auto lg:px-8"
    >
      Videos oder Kanäle hinzufügen
    </button>
  );

  return (
    <div className="zf-screen relative flex flex-1 flex-col overflow-hidden">
      <div className="pointer-events-none absolute -right-20 -bottom-[260px] -left-20 h-[520px] rounded-[50%] bg-[#FF8A5B] opacity-[0.18] blur-[110px] lg:top-[180px] lg:right-auto lg:bottom-auto lg:left-20 lg:size-[640px] lg:opacity-[0.12] lg:blur-[160px]" />

      <div className="relative flex h-[58px] items-center justify-between px-5 pt-3.5 lg:h-[76px] lg:border-b lg:border-[#16161B] lg:px-12 lg:pt-0">
        <div className="flex items-center gap-1 lg:gap-4">
          <Link
            href="/dashboard"
            aria-label="Zur Startseite"
            className="-ml-2.5 flex size-11 items-center justify-center rounded-full text-zinc-400 hover:text-zinc-100"
          >
            <HouseIcon className="size-5" aria-hidden="true" />
          </Link>
          <Logo />
        </div>
        <div className="-mr-2.5 flex items-center gap-1 lg:mr-0 lg:gap-2">
          <button
            type="button"
            onClick={onStats}
            aria-label="Statistik"
            className={cn(pill, "w-11 justify-center border-transparent px-0 lg:w-auto lg:gap-2 lg:border-[#2A2A32] lg:px-[18px]")}
          >
            <ChartColumnIcon className="size-[22px] lg:size-[18px]" aria-hidden="true" />
            <span className="hidden lg:inline">Statistik</span>
          </button>
          <button
            type="button"
            onClick={onLibrary}
            aria-label="Deine Videos"
            className={cn(pill, "w-11 justify-center border-transparent px-0 lg:w-auto lg:gap-2 lg:border-[#2A2A32] lg:px-[18px]")}
          >
            <ListIcon className="size-[22px] lg:size-[18px]" aria-hidden="true" />
            <span className="hidden lg:inline">Deine Videos</span>
          </button>
          <button
            type="button"
            onClick={onSettings}
            aria-label="Einstellungen"
            className={cn(pill, "w-11 justify-center border-transparent px-0 lg:w-[42px] lg:border-[#2A2A32] lg:px-0")}
          >
            <SettingsIcon className="size-[22px] lg:size-[18px]" aria-hidden="true" />
          </button>
        </div>
      </div>

      {locked ? (
        <div className="relative flex flex-1 flex-col items-center justify-center px-6 py-10">{locked}</div>
      ) : (
        <div className="relative flex flex-1 flex-col lg:grid lg:grid-cols-2 lg:items-center lg:gap-16 lg:px-24">
          <div className="zf-in px-6 pt-9 text-center lg:order-2 lg:max-w-[520px] lg:p-0 lg:text-left">
            <h2
              className={cn(
                display,
                "text-[34px] leading-[1.05] font-semibold tracking-[-1px] lg:text-[68px] lg:leading-none lg:tracking-[-2.5px]",
              )}
            >
              Wie viel Zeit
              <br /> hast du?
            </h2>
            <p className="mt-2.5 text-sm text-zinc-400 lg:mt-4 lg:text-lg lg:leading-relaxed">
              <span className="lg:hidden">Dreh am Ring.</span>
              <span className="hidden lg:inline">
                Dreh am Ring oder tipp eine Zeit an. Danach siehst du nur noch Videos, die in deine Restzeit passen.
              </span>
            </p>
            <div className="mt-7 hidden flex-col gap-7 lg:flex">
              {presetCards}
              {presets}
              <div className="flex items-center gap-5">
                {startButton}
                <span className="text-[15px] text-zinc-400">{fitText}</span>
              </div>
            </div>
          </div>

          <div className="mt-[26px] lg:order-1 lg:mt-0">
            <Dial minutes={minutes} onChange={setMinutes} className="w-[min(320px,82vw)] lg:w-[480px]" />
          </div>

          <div className="mt-[22px] lg:hidden">{presets}</div>
          {presetCards && <div className="mt-5 px-5 lg:hidden">{presetCards}</div>}
          <div className="min-h-6 flex-1 lg:hidden" />
          <div className="flex flex-col gap-3 px-5 pb-[34px] lg:hidden">
            <span className="text-center text-[13px] text-zinc-400">{fitText}</span>
            {startButton}
          </div>
        </div>
      )}
    </div>
  );
}

// The top of a session: only a bar that runs down with the time left (no
// clock), the way back and the buttons. When the time is up during a video,
// a short note says to finish it.
function Countdown({
  left,
  total,
  playing,
  onEnd,
  onBack,
  onSettings,
}: {
  left: number;
  total: number;
  playing: boolean;
  onEnd: () => void;
  onBack: (() => void) | null;
  onSettings: () => void;
}) {
  const minutesLeft = Math.ceil(left / 60);
  return (
    <div className="sticky top-0 z-10 bg-[#0A0A0C]/95 backdrop-blur">
      <div
        role="progressbar"
        aria-label="Restzeit"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={Math.round(left)}
        aria-valuetext={left > 0 ? `Noch ${minutesLeft} ${minutesLeft === 1 ? "Minute" : "Minuten"}` : "Zeit ist um"}
        className="h-1 bg-[#1F1F26]"
      >
        <div className="h-1 bg-[#FF8A5B] transition-[width] duration-300 ease-linear" style={{ width: `${(left / total) * 100}%` }} />
      </div>

      <div className="flex h-[60px] items-center justify-between pr-3 pl-2 lg:h-[72px] lg:border-b lg:border-[#16161B] lg:px-12">
        {onBack ? (
          <button
            type="button"
            onClick={onBack}
            className="flex h-11 items-center gap-1.5 rounded-full pr-3 text-sm font-medium text-zinc-300 hover:text-zinc-100 lg:gap-2"
          >
            <ChevronLeftIcon className="size-[22px] lg:size-[18px]" aria-hidden="true" />
            <span className="sr-only lg:not-sr-only">Alle passenden Videos</span>
          </button>
        ) : (
          <div className="pl-3 lg:pl-0">
            <Logo />
          </div>
        )}
        <div className="flex gap-1.5 lg:gap-2.5">
          <button
            type="button"
            onClick={onSettings}
            aria-label="Einstellungen"
            className={cn(pill, "w-10 justify-center border-transparent px-0 lg:w-auto lg:gap-2 lg:border-[#2A2A32] lg:px-5")}
          >
            <SlidersHorizontalIcon className="size-[18px] lg:size-4" aria-hidden="true" />
            <span className="hidden lg:inline">Einstellungen</span>
          </button>
          <button type="button" onClick={onEnd} className={pill}>
            Beenden
          </button>
        </div>
      </div>

      {left <= 0 && playing && (
        <div role="status" className="zf-in bg-[#FF8A5B1A] px-5 py-2 text-center text-[13px] font-semibold text-[#FF8A5B] lg:text-sm">
          Zeit ist um – schau noch zu Ende
        </div>
      )}
    </div>
  );
}

function PlayerScreen({ video, onSeen, onBack }: { video: Video; onSeen: () => void; onBack: () => void }) {
  return (
    <div className="zf-in flex flex-col lg:mx-auto lg:w-full lg:max-w-[1120px] lg:gap-5 lg:px-6 lg:py-7">
      <div className="lg:overflow-hidden lg:rounded-[18px]">
        <Player videoId={video.youtubeId} title={video.title} onEnded={onSeen} />
      </div>
      <div className="flex flex-col gap-3.5 px-5 pt-[18px] lg:flex-row lg:items-start lg:justify-between lg:gap-6 lg:p-0">
        <div className="flex min-w-0 flex-col gap-1.5">
          <h2 className={cn(display, "text-[22px] leading-tight font-semibold tracking-[-0.3px] lg:text-[28px] lg:tracking-[-0.5px]")}>
            {video.title}
          </h2>
          <span className="text-[13px] text-zinc-400 lg:text-sm">
            {video.channelTitle} · {durationLabel(video.durationS)}
          </span>
        </div>
        <div className="flex gap-2.5 lg:flex-none lg:flex-row-reverse">
          <button
            type="button"
            onClick={onSeen}
            className="flex h-[50px] flex-1 items-center justify-center gap-2 rounded-full bg-[#FF8A5B] text-[15px] font-semibold text-[#1A0E08] transition-transform hover:brightness-105 active:scale-[0.98] lg:h-12 lg:flex-none lg:px-6"
          >
            <CheckIcon className="size-[18px]" strokeWidth={2.5} aria-hidden="true" />
            Gesehen
          </button>
          <button
            type="button"
            onClick={onBack}
            className="flex h-[50px] flex-1 items-center justify-center rounded-full border border-[#2A2A32] text-sm font-medium text-zinc-200 transition-colors hover:bg-[#17171C] active:scale-[0.98] lg:h-12 lg:flex-none lg:px-[22px]"
          >
            Anderes Video
          </button>
        </div>
      </div>
    </div>
  );
}
