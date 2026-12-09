"use client";

import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { ArrowRightIcon, CheckIcon, ChevronLeftIcon, ChevronRightIcon, ClockIcon, HouseIcon, ListIcon, PlayIcon } from "lucide-react";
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
import { Player } from "./player";
import { starterChannels } from "./starter";
import "./zeitfenster.css";

const display = "font-[family-name:var(--font-zf-display)]";
const PRESETS = [10, 20, 30, 45, 60];
const STORE = "zeitfenster-session";
const STARTER_STORE = "zeitfenster-starter";
const NEW_MS = 7 * 24 * 60 * 60 * 1000;
const TINTS = ["#3B2A7A", "#7A2E3B", "#0F5C63", "#24406B", "#5E1F55", "#2B4F2A", "#6B5414", "#4A2A6B"];

// A running session: when it started and how many seconds it had. Kept in
// the browser, so a reload keeps the countdown going.
type Session = { startedAt: number; total: number };

function loadSession(): Session | null {
  try {
    const value = JSON.parse(localStorage.getItem(STORE) ?? "null") as Session | null;
    if (value && Number.isFinite(value.startedAt) && Number.isFinite(value.total)) return value;
  } catch {}
  return null;
}

const clock = (seconds: number) => {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
export const durationLabel = (seconds: number) => {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return m >= 60
    ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}:${String(s).padStart(2, "0")}`
    : `${m}:${String(s).padStart(2, "0")}`;
};
const thumb = (youtubeId: string) => `https://i.ytimg.com/vi/${youtubeId}/mqdefault.jpg`;

const pill =
  "flex h-10 items-center rounded-full border border-[#2A2A32] px-4 text-[13px] font-medium text-zinc-300 transition-colors hover:bg-[#17171C] active:scale-95 lg:h-[42px] lg:px-5 lg:text-sm";

// The module in the browser, from the query cache (see index.tsx).
export function ZeitfensterApp() {
  const { data } = useSuspenseQuery(dataQuery("zeitfenster", "state"));
  return <ZeitfensterView data={data} />;
}

function ZeitfensterView({ data }: { data: ZeitfensterState }) {
  const queryClient = useQueryClient();
  const [screen, setScreen] = useState<"time" | "library">("time");
  const [minutes, setMinutes] = useState(25);
  const [session, setSession] = useState<Session | null>(null);
  // Set when a session starts and by its clock; nothing reads it before.
  const [now, setNow] = useState(0);
  const [playing, setPlaying] = useState<Video | null>(null);
  const [loading, setLoading] = useState<string | null>(null);
  const refresh = useCallback(() => queryClient.invalidateQueries({ queryKey: ["zeitfenster"] }), [queryClient]);
  const scroller = useRef<HTMLDivElement>(null);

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
  }, [screen, session, playing]);

  // The stored session, once the page runs in the browser.
  useEffect(() => {
    const stored = loadSession();
    if (!stored || stored.startedAt + stored.total * 1000 <= Date.now()) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from localStorage after hydration
    setNow(Date.now());
    setSession(stored);
  }, []);

  useEffect(() => {
    if (!session) return;
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [session]);

  // Adds channels one after the other (each loads its videos), with progress.
  const addChannels = useCallback(
    async (handles: string[]) => {
      let added = 0;
      for (const [index, handle] of handles.entries()) {
        setLoading(`Lade Kanäle … ${index + 1} von ${handles.length}`);
        const result = await addSource(handle).catch(() => null);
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

  const start = () => {
    const next = { startedAt: Date.now(), total: minutes * 60 };
    localStorage.setItem(STORE, JSON.stringify(next));
    setNow(next.startedAt);
    setSession(next);
  };
  const end = () => {
    localStorage.removeItem(STORE);
    setSession(null);
    setPlaying(null);
  };

  const markSeen = (video: Video) => {
    queryClient.setQueryData(dataQuery("zeitfenster", "state").queryKey, (old) =>
      old ? { ...old, videos: old.videos.map((v) => (v.id === video.id ? { ...v, seen: true } : v)) } : old,
    );
    setPlaying(null);
    setSeen(video.id, true)
      .then(refresh)
      .catch(() => toast.error("Speichern hat nicht geklappt."));
  };

  const enabled = new Map(data.channels.filter((c) => c.enabled).map((c) => [c.id, c.title]));
  const available = data.videos.filter((v) => !v.seen && (v.channelId === null || enabled.has(v.channelId)));

  let content: React.ReactNode;
  if (screen === "library") {
    content = (
      <Library data={data} onBack={() => setScreen("time")} onChanged={refresh} onAddChannels={addChannels} busy={Boolean(loading)} />
    );
  } else if (!session) {
    const fitNow = available.filter((v) => v.durationS <= minutes * 60).length;
    const fitText =
      data.videos.length === 0 ? "Noch keine Videos in deiner Liste" : fitNow === 1 ? "1 Video passt rein" : `${fitNow} Videos passen rein`;
    content = (
      <TimeScreen
        minutes={minutes}
        setMinutes={setMinutes}
        fitText={fitText}
        hasVideos={data.videos.length > 0}
        onStart={start}
        onLibrary={() => setScreen("library")}
      />
    );
  } else {
    const left = Math.max(0, session.total - (now - session.startedAt) / 1000);
    const bar = <Countdown left={left} total={session.total} onEnd={end} onBack={playing ? () => setPlaying(null) : null} />;
    if (playing) {
      content = (
        <>
          {bar}
          <PlayerScreen video={playing} onSeen={() => markSeen(playing)} onBack={() => setPlaying(null)} />
        </>
      );
    } else {
      // Only what still fits into the time left; the rest is never shown.
      // Newest first, as the loader sorts them.
      const fitting = available.filter((v) => v.durationS <= left);
      const rows = [...enabled.entries(), [null, "Eigene Links"] as const]
        .map(([id, title], index) => ({ id, title, tint: TINTS[index % TINTS.length], videos: fitting.filter((v) => v.channelId === id) }))
        .filter((row) => row.videos.length > 0);
      content = (
        <>
          {bar}
          {rows.length > 0 ? (
            <div className="flex flex-col pb-10">
              <div className="flex items-baseline gap-3.5 px-5 pt-1 pb-5 lg:px-12 lg:pt-8 lg:pb-6">
                <h2
                  className={cn(
                    display,
                    "text-[13px] font-normal text-zinc-400 lg:text-[30px] lg:font-semibold lg:tracking-[-0.8px] lg:text-zinc-100",
                  )}
                >
                  {fitting.length === 1 ? "1 Video passt noch" : `${fitting.length} Videos passen noch`}
                  <span className="lg:hidden"> · neueste zuerst</span>
                </h2>
                <span className="hidden text-sm text-zinc-500 lg:inline">neueste zuerst</span>
              </div>
              <div className="flex flex-col gap-[26px] lg:gap-[34px]">
                {rows.map((row, index) => (
                  <ChannelRow
                    key={row.id ?? "links"}
                    title={row.title}
                    tint={row.tint}
                    videos={row.videos}
                    index={index}
                    now={now}
                    onPick={setPlaying}
                  />
                ))}
              </div>
            </div>
          ) : (
            <div className="zf-in flex flex-1 flex-col items-center justify-center gap-2 px-6 pb-16 text-center">
              <ClockIcon className="size-11 text-[#FF8A5B]" strokeWidth={1.8} aria-hidden="true" />
              <span className={cn(display, "text-[22px] font-semibold lg:text-3xl")}>
                {left > 0 ? "Das war’s für heute" : "Zeit ist um"}
              </span>
              <span className="max-w-64 text-sm leading-relaxed text-zinc-400 lg:text-base">
                {left > 0 ? "In die verbleibende Zeit passt kein Video mehr." : "Dein Zeitfenster ist vorbei."}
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
      className={cn(
        fontVariables,
        "fixed inset-0 z-40 overflow-x-hidden overflow-y-auto overscroll-contain bg-[#0A0A0C] font-[family-name:var(--font-zf-body)] text-zinc-100",
        "pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)]",
      )}
    >
      <div className="relative flex min-h-full flex-col">
        {loading && (
          <div className="flex items-center gap-2 border-b border-[#16161B] px-5 py-2.5 text-xs text-zinc-300 lg:px-12">
            <span className="zf-pulse size-2 rounded-full bg-[#FF8A5B]" />
            {loading}
          </div>
        )}
        {content}
      </div>
    </div>
  );
}

function Logo() {
  return (
    <div className="flex items-center gap-2.5 lg:gap-3">
      <ClockIcon className="size-6 text-[#FF8A5B] lg:size-[26px]" strokeWidth={2.4} aria-hidden="true" />
      <span className={cn(display, "text-lg font-bold lg:text-xl")}>Zeitfenster</span>
    </div>
  );
}

function TimeScreen({
  minutes,
  setMinutes,
  fitText,
  hasVideos,
  onStart,
  onLibrary,
}: {
  minutes: number;
  setMinutes: (minutes: number) => void;
  fitText: string;
  hasVideos: boolean;
  onStart: () => void;
  onLibrary: () => void;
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
      className="flex h-[58px] w-full items-center justify-center gap-2.5 rounded-full bg-[#FF8A5B] text-base font-semibold text-[#1A0E08] shadow-[0_12px_34px_#FF8A5B55] transition-transform hover:brightness-105 active:scale-[0.98] lg:h-[60px] lg:w-auto lg:px-[34px] lg:text-[17px]"
    >
      Los geht’s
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
        <button
          type="button"
          onClick={onLibrary}
          aria-label="Deine Videos"
          className={cn(pill, "w-11 justify-center border-transparent px-0 lg:w-auto lg:gap-2 lg:border-[#2A2A32] lg:px-[18px]")}
        >
          <ListIcon className="size-[22px] lg:size-[18px]" aria-hidden="true" />
          <span className="hidden lg:inline">Deine Videos</span>
        </button>
      </div>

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
        <div className="min-h-6 flex-1 lg:hidden" />
        <div className="flex flex-col gap-3 px-5 pb-[34px] lg:hidden">
          <span className="text-center text-[13px] text-zinc-400">{fitText}</span>
          {startButton}
        </div>
      </div>
    </div>
  );
}

// The countdown at the top: a thin bar across the screen and the time left.
function Countdown({ left, total, onEnd, onBack }: { left: number; total: number; onEnd: () => void; onBack: (() => void) | null }) {
  const time = (
    <span
      className={cn(display, "text-[52px] leading-none font-bold tracking-[-2px] tabular-nums lg:text-[34px] lg:tracking-[-1px]")}
      role="timer"
    >
      {clock(left)}
    </span>
  );
  return (
    <div className="sticky top-0 z-10 bg-[#0A0A0C]/95 backdrop-blur">
      <div className="h-[3px] bg-[#1F1F26]">
        <div className="h-[3px] bg-[#FF8A5B] transition-[width] duration-300 ease-linear" style={{ width: `${(left / total) * 100}%` }} />
      </div>

      {/* Phone: on the player only a slim bar, else the big time. */}
      {onBack ? (
        <div className="flex h-[60px] items-center justify-between pr-3 pl-2 lg:hidden">
          <button
            type="button"
            onClick={onBack}
            aria-label="Zurück zu den Videos"
            className="flex size-11 items-center justify-center text-zinc-200"
          >
            <ChevronLeftIcon className="size-[22px]" aria-hidden="true" />
          </button>
          <span className={cn(display, "text-xl font-bold tracking-[-0.5px] tabular-nums")}>
            {clock(left)}{" "}
            <span className="font-[family-name:var(--font-zf-body)] text-[13px] font-medium tracking-normal text-zinc-400">übrig</span>
          </span>
          <span className="w-11" />
        </div>
      ) : (
        <div className="flex items-end justify-between px-5 pt-[22px] pb-3.5 lg:hidden">
          <div className="flex flex-col gap-1">
            <span className="flex items-center gap-[7px] text-xs font-semibold tracking-[0.5px] text-zinc-400 uppercase">
              <span className={cn("size-[7px] rounded-full bg-[#FF8A5B]", left > 0 && "zf-pulse")} />
              Noch übrig
            </span>
            {time}
          </div>
          <button type="button" onClick={onEnd} className={pill}>
            Beenden
          </button>
        </div>
      )}

      {/* Desktop: one bar with the time in the middle. */}
      <div className="hidden h-[76px] grid-cols-3 items-center border-b border-[#16161B] px-12 lg:grid">
        {onBack ? (
          <button
            type="button"
            onClick={onBack}
            className="flex h-11 items-center gap-2 justify-self-start text-sm font-medium text-zinc-300 hover:text-zinc-100"
          >
            <ChevronLeftIcon className="size-[18px]" aria-hidden="true" />
            Alle passenden Videos
          </button>
        ) : (
          <Logo />
        )}
        <div className="flex items-center gap-3 justify-self-center">
          <span className={cn("size-2 rounded-full bg-[#FF8A5B]", left > 0 && "zf-pulse")} />
          {time}
          <span className="text-sm text-zinc-400">übrig von {clock(total)}</span>
        </div>
        <button type="button" onClick={onEnd} className={cn(pill, "justify-self-end")}>
          Beenden
        </button>
      </div>
    </div>
  );
}

// One channel: its name and a strip of its videos to scroll sideways, out
// to the edge of the screen. On a desktop, arrows scroll it a page at a time.
function ChannelRow({
  title,
  tint,
  videos,
  index,
  now,
  onPick,
}: {
  title: string;
  tint: string;
  videos: Video[];
  index: number;
  now: number;
  onPick: (video: Video) => void;
}) {
  const strip = useRef<HTMLDivElement>(null);
  const page = (direction: 1 | -1) => strip.current?.scrollBy({ left: direction * strip.current.clientWidth * 0.8, behavior: "smooth" });
  const arrow =
    "hidden size-9 items-center justify-center rounded-full border border-[#2A2A32] text-zinc-300 transition-colors hover:bg-[#1F1F26] lg:flex";
  return (
    <section
      className="zf-in flex flex-col gap-3 lg:gap-3.5"
      style={{ animationDelay: `${Math.min(index, 8) * 0.07}s` }}
      aria-label={title}
    >
      <div className="flex items-center gap-2.5 px-5 lg:gap-3 lg:px-12">
        <span
          className={cn(
            display,
            "flex size-7 flex-none items-center justify-center rounded-full text-[13px] font-bold text-white lg:size-[30px] lg:text-sm",
          )}
          style={{ background: tint }}
          aria-hidden="true"
        >
          {title.slice(0, 1).toUpperCase()}
        </span>
        <h3 className={cn(display, "min-w-0 truncate text-lg font-semibold tracking-[-0.2px] lg:text-xl")}>{title}</h3>
        <span className="flex-none text-xs text-zinc-500 lg:text-[13px]">{videos.length}</span>
        <div className="ml-auto flex gap-2">
          <button type="button" onClick={() => page(-1)} aria-label={`${title}: zurück`} className={arrow}>
            <ChevronLeftIcon className="size-4" aria-hidden="true" />
          </button>
          <button type="button" onClick={() => page(1)} aria-label={`${title}: weiter`} className={arrow}>
            <ChevronRightIcon className="size-4" aria-hidden="true" />
          </button>
        </div>
      </div>
      <div
        ref={strip}
        className="zf-strip flex snap-x snap-mandatory scroll-px-5 gap-3 overflow-x-auto px-5 pt-1 pb-1.5 lg:scroll-px-12 lg:gap-[18px] lg:px-12"
      >
        {videos.map((video) => {
          const fresh = video.publishedAt !== null && now - Date.parse(video.publishedAt) < NEW_MS;
          return (
            <button
              key={video.id}
              type="button"
              onClick={() => onPick(video)}
              className="group flex w-[196px] flex-none snap-start flex-col gap-2 text-left lg:w-[264px] lg:gap-2.5"
            >
              <div className="zf-ease relative aspect-video w-full overflow-hidden rounded-xl bg-[#1F1F26] transition-[transform,box-shadow] duration-300 group-hover:-translate-y-1 group-hover:shadow-[0_0_0_2px_#FF8A5B,0_16px_40px_#00000080] group-focus-visible:shadow-[0_0_0_2px_#FF8A5B] group-active:scale-[0.97] lg:rounded-[14px]">
                {/* eslint-disable-next-line @next/next/no-img-element -- YouTube thumbnails */}
                <img src={thumb(video.youtubeId)} alt="" loading="lazy" className="size-full object-cover" />
                {fresh && (
                  <span className="absolute top-2 left-2 rounded-[5px] bg-[#FF8A5B] px-1.5 py-0.5 text-[10px] font-bold text-[#1A0E08] lg:text-[11px]">
                    NEU
                  </span>
                )}
                <span className="absolute right-[7px] bottom-[7px] rounded-[5px] bg-black/80 px-1.5 py-0.5 text-[11px] font-semibold text-white lg:text-xs">
                  {durationLabel(video.durationS)}
                </span>
                <span className="absolute inset-0 flex items-center justify-center bg-black/30 opacity-0 transition-opacity duration-300 group-hover:opacity-100">
                  <PlayIcon className="size-9 fill-white text-white" aria-hidden="true" />
                </span>
              </div>
              <span className="line-clamp-2 text-[13px] leading-snug font-medium text-zinc-200 lg:text-sm">{video.title}</span>
            </button>
          );
        })}
      </div>
    </section>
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
