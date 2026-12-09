"use client";

import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { ArrowRightIcon, CheckIcon, ChevronLeftIcon, ChevronRightIcon, ClockIcon, ListIcon, MinusIcon, PlusIcon } from "lucide-react";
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
const PRESETS = [10, 20, 30, 45];
const STORE = "zeitfenster-session";
const STARTER_STORE = "zeitfenster-starter";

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
  const [now, setNow] = useState(() => Date.now());
  const [playing, setPlaying] = useState<Video | null>(null);
  const [loading, setLoading] = useState<string | null>(null);
  const refresh = useCallback(() => queryClient.invalidateQueries({ queryKey: ["zeitfenster"] }), [queryClient]);

  // The stored session, once the page runs in the browser.
  useEffect(() => {
    const stored = loadSession();
    if (!stored || stored.startedAt + stored.total * 1000 <= Date.now()) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from localStorage after hydration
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
      old
        ? {
            ...old,
            videos: old.videos.map((v) => (v.id === video.id ? { ...v, seen: true } : v)),
          }
        : old,
    );
    setPlaying(null);
    setSeen(video.id, true)
      .then(refresh)
      .catch(() => toast.error("Speichern hat nicht geklappt."));
  };

  const shell = cn(
    fontVariables,
    "mx-auto flex w-full max-w-md flex-col overflow-hidden rounded-[28px] bg-[#0B0B0E] font-[family-name:var(--font-zf-body)] text-zinc-100 lg:max-w-6xl",
    "min-h-[min(844px,calc(100dvh-7rem))] lg:min-h-[min(760px,calc(100dvh-7rem))]",
  );

  const loadingBar = loading && (
    <div className="flex items-center gap-2 border-b border-[#1A1A20] px-6 py-2.5 text-xs text-zinc-300 lg:px-10">
      <span className="zf-pulse size-2 rounded-full bg-[#FF8A5B]" />
      {loading}
    </div>
  );

  if (screen === "library") {
    return (
      <div className={shell}>
        {loadingBar}
        <Library data={data} onBack={() => setScreen("time")} onChanged={refresh} onAddChannels={addChannels} busy={Boolean(loading)} />
      </div>
    );
  }

  if (!session) {
    const enabled = new Set(data.channels.filter((c) => c.enabled).map((c) => c.id));
    const available = data.videos.filter((v) => !v.seen && (v.channelId === null || enabled.has(v.channelId)));
    const fitNow = available.filter((v) => v.durationS <= minutes * 60).length;
    return (
      <div className={shell}>
        {loadingBar}
        <div className="zf-screen flex flex-1 flex-col p-6 lg:p-10">
          <div className="flex h-11 items-center justify-between">
            <div className="flex items-center gap-2.5">
              <ClockIcon className="size-6 text-[#FF8A5B]" strokeWidth={2.4} aria-hidden="true" />
              <span className={cn(display, "text-lg font-bold")}>Zeitfenster</span>
            </div>
            <button
              type="button"
              onClick={() => setScreen("library")}
              aria-label="Liste und Kanäle"
              className="flex size-11 items-center justify-center rounded-full bg-[#17171C] text-zinc-300 transition-transform hover:bg-[#1F1F26] active:scale-95 lg:w-auto lg:gap-2 lg:px-4"
            >
              <ListIcon className="size-5" aria-hidden="true" />
              <span className="hidden text-sm font-medium lg:inline">Deine Videos</span>
            </button>
          </div>

          <div className="flex flex-1 flex-col lg:grid lg:grid-cols-2 lg:items-center lg:gap-16">
            <div className="flex flex-col lg:order-2">
              <h2
                className={cn(
                  display,
                  "mt-10 text-center text-[30px] leading-tight font-semibold tracking-[-0.8px] lg:mt-0 lg:text-left lg:text-5xl lg:tracking-[-1.5px]",
                )}
              >
                Wie viel Zeit hast du?
              </h2>
              <p className="mt-2 text-center text-sm text-zinc-400 lg:mt-4 lg:text-left lg:text-base">
                Dreh am Ring. Du siehst danach nur Videos, die noch reinpassen.
              </p>
              <div className="mt-8 hidden flex-col gap-6 lg:flex">
                <Presets minutes={minutes} setMinutes={setMinutes} align="start" />
                <StartButton hasVideos={data.videos.length > 0} onStart={start} onLibrary={() => setScreen("library")} />
                {data.videos.length > 0 && (
                  <span className="text-sm text-zinc-400">
                    {fitNow === 1 ? "1 Video passt" : `${fitNow} Videos passen`} in {minutes} Minuten.
                  </span>
                )}
              </div>
            </div>

            <div className="mt-7 lg:order-1 lg:mt-0 lg:scale-110">
              <Dial minutes={minutes} onChange={setMinutes} />
            </div>

            <div className="mt-5 lg:hidden">
              <Presets minutes={minutes} setMinutes={setMinutes} align="center" />
            </div>
            <div className="min-h-8 flex-1 lg:hidden" />
            <div className="lg:hidden">
              <StartButton hasVideos={data.videos.length > 0} onStart={start} onLibrary={() => setScreen("library")} />
            </div>
          </div>
        </div>
      </div>
    );
  }

  const left = Math.max(0, session.total - (now - session.startedAt) / 1000);
  const enabled = new Map(data.channels.filter((c) => c.enabled).map((c) => [c.id, c.title]));
  // Only what still fits into the time left; the rest is never shown.
  // Newest first, as the loader sorts them.
  const fitting = data.videos.filter((v) => !v.seen && v.durationS <= left && (v.channelId === null || enabled.has(v.channelId)));
  // One row per channel, in the order of the list; links of your own last.
  const rows = [...enabled.entries(), [null, "Eigene Links"] as const]
    .map(([id, title]) => ({
      id,
      title,
      videos: fitting.filter((v) => v.channelId === id),
    }))
    .filter((row) => row.videos.length > 0);

  return (
    <div className={shell}>
      {loadingBar}
      <div className="zf-screen flex flex-1 flex-col">
        <div className="flex flex-col gap-3 border-b border-[#1A1A20] px-6 pt-5 pb-4 lg:flex-row lg:items-center lg:gap-8 lg:px-10 lg:py-6">
          <div className="flex items-center justify-between lg:order-3 lg:ml-auto">
            <button
              type="button"
              onClick={end}
              className="h-9 rounded-full border border-[#2A2A32] px-3.5 text-[13px] font-medium text-zinc-300 transition-transform hover:bg-[#17171C] active:scale-95"
            >
              Beenden
            </button>
            <div className="flex items-center gap-2 lg:hidden">
              <span className={cn("size-2 rounded-full bg-[#FF8A5B]", left > 0 && "zf-pulse")} />
              <span className="text-xs font-semibold tracking-[0.4px] text-zinc-400 uppercase">Noch übrig</span>
            </div>
          </div>
          <div className="flex items-baseline justify-center gap-3 lg:order-1">
            <span className={cn("hidden size-2.5 self-center rounded-full bg-[#FF8A5B] lg:block", left > 0 && "zf-pulse")} />
            <div
              className={cn(display, "text-center text-[64px] leading-none font-bold tracking-[-2.5px] tabular-nums lg:text-[56px]")}
              role="timer"
              aria-live="off"
            >
              {clock(left)}
            </div>
            <span className="hidden text-sm text-zinc-400 lg:inline">übrig</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-[#1F1F26] lg:order-2 lg:max-w-md lg:flex-1">
            <div
              className="h-1.5 rounded-full bg-[#FF8A5B] transition-[width] duration-300 ease-linear"
              style={{ width: `${(left / session.total) * 100}%` }}
            />
          </div>
        </div>

        {playing ? (
          <div className="zf-in flex flex-col lg:grid lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-8 lg:p-10">
            <div className="lg:overflow-hidden lg:rounded-2xl">
              <Player videoId={playing.youtubeId} title={playing.title} onEnded={() => markSeen(playing)} />
            </div>
            <div className="flex flex-col gap-3.5 px-6 py-5 lg:p-0">
              <div className="flex flex-col gap-1.5">
                <h2 className={cn(display, "text-[22px] leading-tight font-semibold tracking-[-0.3px] lg:text-2xl")}>{playing.title}</h2>
                <span className="text-[13px] text-zinc-400">
                  {playing.channelTitle} · {durationLabel(playing.durationS)}
                </span>
              </div>
              <button
                type="button"
                onClick={() => markSeen(playing)}
                className="mt-1.5 flex h-[52px] items-center justify-center gap-2 rounded-full bg-[#FF8A5B] text-[15px] font-semibold text-[#1A0E08] transition-transform hover:brightness-105 active:scale-[0.98]"
              >
                <CheckIcon className="size-[18px]" strokeWidth={2.5} aria-hidden="true" />
                Gesehen
              </button>
              <button
                type="button"
                onClick={() => setPlaying(null)}
                className="flex h-12 items-center justify-center gap-1 rounded-full border border-[#2A2A32] text-sm font-medium text-zinc-200 transition-transform hover:bg-[#17171C] active:scale-[0.98]"
              >
                <ChevronLeftIcon className="size-4" aria-hidden="true" />
                Anderes Video wählen
              </button>
            </div>
          </div>
        ) : rows.length > 0 ? (
          <div className="flex flex-col gap-7 pt-5 pb-8 lg:gap-9 lg:pt-8">
            <span className="px-6 text-[13px] font-semibold tracking-[0.4px] text-zinc-400 uppercase lg:px-10">
              {fitting.length === 1 ? "1 Video passt" : `${fitting.length} Videos passen`}
            </span>
            {rows.map((row, rowIndex) => (
              <ChannelRow key={row.id ?? "links"} title={row.title} videos={row.videos} rowIndex={rowIndex} onPick={setPlaying} />
            ))}
          </div>
        ) : (
          <div className="zf-in mt-16 flex flex-col items-center gap-2 px-6 text-center lg:mt-24">
            <ClockIcon className="size-11 text-[#FF8A5B]" strokeWidth={1.8} aria-hidden="true" />
            <span className={cn(display, "text-[22px] font-semibold")}>{left > 0 ? "Das war’s für heute" : "Zeit ist um"}</span>
            <span className="max-w-64 text-sm leading-relaxed text-zinc-400">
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
      </div>
    </div>
  );
}

function Presets({
  minutes,
  setMinutes,
  align,
}: {
  minutes: number;
  setMinutes: (update: (m: number) => number) => void;
  align: "start" | "center";
}) {
  const round =
    "flex size-12 items-center justify-center rounded-full border border-[#2A2A32] bg-[#131318] text-zinc-200 transition-transform hover:bg-[#1F1F26] active:scale-95";
  return (
    <div className={cn("flex items-center gap-2", align === "center" ? "justify-center" : "justify-start")}>
      <button type="button" onClick={() => setMinutes((m) => Math.max(1, m - 1))} aria-label="Eine Minute weniger" className={round}>
        <MinusIcon className="size-5" aria-hidden="true" />
      </button>
      {PRESETS.map((preset) => (
        <button
          key={preset}
          type="button"
          onClick={() => setMinutes(() => preset)}
          aria-pressed={preset === minutes}
          className={cn(
            "h-10 min-w-11 rounded-full px-2.5 text-sm font-semibold transition-[background-color,color,transform] duration-300 active:scale-95",
            preset === minutes ? "bg-[#FF8A5B] text-[#1A0E08]" : "bg-[#17171C] text-zinc-300 hover:bg-[#1F1F26]",
          )}
        >
          {preset}
        </button>
      ))}
      <button type="button" onClick={() => setMinutes((m) => Math.min(60, m + 1))} aria-label="Eine Minute mehr" className={round}>
        <PlusIcon className="size-5" aria-hidden="true" />
      </button>
    </div>
  );
}

function StartButton({ hasVideos, onStart, onLibrary }: { hasVideos: boolean; onStart: () => void; onLibrary: () => void }) {
  if (!hasVideos) {
    return (
      <button
        type="button"
        onClick={onLibrary}
        className="h-14 w-full rounded-full border border-[#2A2A32] text-[15px] font-semibold text-zinc-200 transition-transform hover:bg-[#17171C] active:scale-[0.98] lg:max-w-sm"
      >
        Erst Videos oder einen Kanal hinzufügen
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={onStart}
      className="flex h-14 w-full items-center justify-center gap-2.5 rounded-full bg-[#FF8A5B] text-base font-semibold text-[#1A0E08] shadow-[0_10px_30px_#FF8A5B40] transition-transform hover:brightness-105 active:scale-[0.98] lg:max-w-sm"
    >
      Los geht’s
      <ArrowRightIcon className="size-[18px]" strokeWidth={2.5} aria-hidden="true" />
    </button>
  );
}

// One channel: its name and a strip of its videos to scroll sideways. On a
// desktop, arrows scroll it a page at a time.
function ChannelRow({
  title,
  videos,
  rowIndex,
  onPick,
}: {
  title: string;
  videos: Video[];
  rowIndex: number;
  onPick: (video: Video) => void;
}) {
  const strip = useRef<HTMLDivElement>(null);
  const page = (direction: 1 | -1) =>
    strip.current?.scrollBy({
      left: direction * strip.current.clientWidth * 0.85,
      behavior: "smooth",
    });
  const arrow =
    "hidden size-9 items-center justify-center rounded-full border border-[#2A2A32] text-zinc-300 transition-colors hover:bg-[#1F1F26] lg:flex";
  return (
    <section className="zf-in flex flex-col gap-3" style={{ animationDelay: `${Math.min(rowIndex, 8) * 0.06}s` }} aria-label={title}>
      <div className="flex items-center gap-3 px-6 lg:px-10">
        <h3 className={cn(display, "min-w-0 truncate text-lg font-semibold tracking-[-0.2px]")}>{title}</h3>
        <span className="flex-none text-xs text-zinc-500">{videos.length}</span>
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
        className="zf-strip flex snap-x snap-mandatory scroll-px-6 gap-3 overflow-x-auto px-6 lg:scroll-px-10 lg:gap-4 lg:px-10"
      >
        {videos.map((video) => (
          <button
            key={video.id}
            type="button"
            onClick={() => onPick(video)}
            className="group flex w-44 flex-none snap-start flex-col gap-2 text-left lg:w-60"
          >
            <div className="relative aspect-video w-full overflow-hidden rounded-xl bg-[#1F1F26] ring-[#FF8A5B] transition-[box-shadow,transform] duration-300 group-hover:ring-2 group-focus-visible:ring-2 group-active:scale-[0.97]">
              {/* eslint-disable-next-line @next/next/no-img-element -- YouTube thumbnails */}
              <img
                src={thumb(video.youtubeId)}
                alt=""
                loading="lazy"
                className="size-full object-cover transition-transform duration-500 group-hover:scale-105"
              />
              <span className="absolute right-1.5 bottom-1.5 rounded-[5px] bg-black/80 px-1.5 py-0.5 text-[11px] font-semibold text-white">
                {durationLabel(video.durationS)}
              </span>
            </div>
            <span className="line-clamp-2 text-[13px] leading-snug font-medium text-zinc-200 lg:text-sm">{video.title}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
