"use client";

import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { ArrowRightIcon, CheckIcon, ChevronLeftIcon, ClockIcon, ListIcon, MinusIcon, PlusIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { dataQuery } from "@/lib/query/data";
import { cn } from "@/lib/utils";
import { setSeen, syncChannels } from "./actions";
import { Dial } from "./dial";
import { fontVariables } from "./fonts";
import { Library } from "./library";
import type { Video, ZeitfensterState } from "./loaders";
import { Player } from "./player";
import "./zeitfenster.css";

const display = "font-[family-name:var(--font-zf-display)]";
const PRESETS = [10, 20, 30, 45];
const STORE = "zeitfenster-session";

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
const durationLabel = (seconds: number) => {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return m >= 60 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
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
  const refresh = useCallback(() => queryClient.invalidateQueries({ queryKey: ["zeitfenster"] }), [queryClient]);

  // The stored session, once the page runs in the browser.
  useEffect(() => {
    const stored = loadSession();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from localStorage after hydration
    if (stored && stored.startedAt + stored.total * 1000 > Date.now()) setSession(stored);
  }, []);

  useEffect(() => {
    if (!session) return;
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [session]);

  // New videos of the channels, at most every few hours.
  const synced = useRef(false);
  useEffect(() => {
    if (synced.current || !data.hasKey || data.channels.length === 0) return;
    synced.current = true;
    void syncChannels().then((result) => {
      if (result.added > 0) void refresh();
    });
  }, [data.hasKey, data.channels.length, refresh]);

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

  const shell = cn(
    fontVariables,
    "mx-auto w-full max-w-md overflow-hidden rounded-[28px] bg-[#0B0B0E] font-[family-name:var(--font-zf-body)] text-zinc-100",
    "min-h-[min(844px,calc(100dvh-7rem))] flex flex-col",
  );

  if (screen === "library") {
    return (
      <div className={shell}>
        <Library data={data} onBack={() => setScreen("time")} onChanged={refresh} />
      </div>
    );
  }

  if (!session) {
    return (
      <div className={shell}>
        <div className="zf-screen flex flex-1 flex-col p-6">
          <div className="flex h-11 items-center justify-between">
            <div className="flex items-center gap-2.5">
              <ClockIcon className="size-6 text-[#FF8A5B]" strokeWidth={2.4} aria-hidden="true" />
              <span className={cn(display, "text-lg font-bold")}>Zeitfenster</span>
            </div>
            <button
              type="button"
              onClick={() => setScreen("library")}
              aria-label="Liste und Kanäle"
              className="flex size-11 items-center justify-center rounded-full bg-[#17171C] text-zinc-300 transition-transform active:scale-95"
            >
              <ListIcon className="size-5" aria-hidden="true" />
            </button>
          </div>

          <h2 className={cn(display, "mt-10 text-center text-[30px] leading-tight font-semibold tracking-[-0.8px]")}>Wie viel Zeit hast du?</h2>
          <p className="mt-2 text-center text-sm text-zinc-400">Dreh am Ring.</p>

          <div className="mt-7">
            <Dial minutes={minutes} onChange={setMinutes} />
          </div>

          <div className="mt-5 flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => setMinutes((m) => Math.max(1, m - 1))}
              aria-label="Eine Minute weniger"
              className="flex size-12 items-center justify-center rounded-full border border-[#2A2A32] bg-[#131318] text-zinc-200 transition-transform active:scale-95"
            >
              <MinusIcon className="size-5" aria-hidden="true" />
            </button>
            {PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setMinutes(preset)}
                aria-pressed={preset === minutes}
                className={cn(
                  "h-10 min-w-11 rounded-full px-2.5 text-sm font-semibold transition-[background-color,color,transform] duration-300 active:scale-95",
                  preset === minutes ? "bg-[#FF8A5B] text-[#1A0E08]" : "bg-[#17171C] text-zinc-300",
                )}
              >
                {preset}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setMinutes((m) => Math.min(60, m + 1))}
              aria-label="Eine Minute mehr"
              className="flex size-12 items-center justify-center rounded-full border border-[#2A2A32] bg-[#131318] text-zinc-200 transition-transform active:scale-95"
            >
              <PlusIcon className="size-5" aria-hidden="true" />
            </button>
          </div>

          <div className="min-h-8 flex-1" />
          {data.videos.length === 0 ? (
            <button
              type="button"
              onClick={() => setScreen("library")}
              className="h-14 rounded-full border border-[#2A2A32] text-[15px] font-semibold text-zinc-200 transition-transform active:scale-[0.98]"
            >
              Erst Videos oder einen Kanal hinzufügen
            </button>
          ) : (
            <button
              type="button"
              onClick={start}
              className="flex h-14 items-center justify-center gap-2.5 rounded-full bg-[#FF8A5B] text-base font-semibold text-[#1A0E08] shadow-[0_10px_30px_#FF8A5B40] transition-transform active:scale-[0.98]"
            >
              Los geht’s
              <ArrowRightIcon className="size-[18px]" strokeWidth={2.5} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    );
  }

  const left = Math.max(0, session.total - (now - session.startedAt) / 1000);
  const enabled = new Set(data.channels.filter((c) => c.enabled).map((c) => c.id));
  // Only what still fits into the time left; the rest is never shown.
  const fitting = data.videos
    .filter((v) => !v.seen && v.durationS <= left && (v.channelId === null || enabled.has(v.channelId)))
    .sort((a, b) => b.durationS - a.durationS);

  return (
    <div className={shell}>
      <div className="zf-screen flex flex-1 flex-col">
        <div className="flex flex-col gap-3 border-b border-[#1A1A20] px-6 pt-5 pb-4">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={end}
              className="h-9 rounded-full border border-[#2A2A32] px-3.5 text-[13px] font-medium text-zinc-300 transition-transform active:scale-95"
            >
              Beenden
            </button>
            <div className="flex items-center gap-2">
              <span className={cn("size-2 rounded-full bg-[#FF8A5B]", left > 0 && "zf-pulse")} />
              <span className="text-xs font-semibold tracking-[0.4px] text-zinc-400 uppercase">Noch übrig</span>
            </div>
          </div>
          <div className={cn(display, "text-center text-[64px] leading-none font-bold tracking-[-2.5px] tabular-nums")} role="timer" aria-live="off">
            {clock(left)}
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-[#1F1F26]">
            <div className="h-1.5 rounded-full bg-[#FF8A5B] transition-[width] duration-300 ease-linear" style={{ width: `${(left / session.total) * 100}%` }} />
          </div>
        </div>

        {playing ? (
          <div className="zf-in flex flex-col">
            <Player videoId={playing.youtubeId} title={playing.title} onEnded={() => markSeen(playing)} />
            <div className="flex flex-col gap-3.5 px-6 py-5">
              <div className="flex flex-col gap-1.5">
                <h2 className={cn(display, "text-[22px] leading-tight font-semibold tracking-[-0.3px]")}>{playing.title}</h2>
                <span className="text-[13px] text-zinc-400">
                  {playing.channelTitle} · {durationLabel(playing.durationS)}
                </span>
              </div>
              <button
                type="button"
                onClick={() => markSeen(playing)}
                className="mt-1.5 flex h-[52px] items-center justify-center gap-2 rounded-full bg-[#FF8A5B] text-[15px] font-semibold text-[#1A0E08] transition-transform active:scale-[0.98]"
              >
                <CheckIcon className="size-[18px]" strokeWidth={2.5} aria-hidden="true" />
                Gesehen
              </button>
              <button
                type="button"
                onClick={() => setPlaying(null)}
                className="flex h-12 items-center justify-center gap-1 rounded-full border border-[#2A2A32] text-sm font-medium text-zinc-200 transition-transform active:scale-[0.98]"
              >
                <ChevronLeftIcon className="size-4" aria-hidden="true" />
                Anderes Video wählen
              </button>
            </div>
          </div>
        ) : fitting.length > 0 ? (
          <div className="flex flex-col gap-2.5 px-6 pt-[18px] pb-6">
            <span className="mb-1 text-[13px] font-semibold tracking-[0.4px] text-zinc-400 uppercase">
              {fitting.length === 1 ? "1 Video passt" : `${fitting.length} Videos passen`}
            </span>
            {fitting.map((video, index) => (
              <button
                key={video.id}
                type="button"
                onClick={() => setPlaying(video)}
                className="zf-in flex w-full items-center gap-3 rounded-2xl border border-[#1F1F26] bg-[#131318] p-2 text-left transition-transform active:scale-[0.98]"
                style={{ animationDelay: `${Math.min(index, 12) * 0.05}s` }}
              >
                <div className="relative h-[63px] w-28 flex-none overflow-hidden rounded-[10px] bg-[#1F1F26]">
                  {/* eslint-disable-next-line @next/next/no-img-element -- YouTube thumbnails */}
                  <img src={thumb(video.youtubeId)} alt="" loading="lazy" className="size-full object-cover" />
                  <span className="absolute right-1.5 bottom-1.5 rounded-[5px] bg-black/80 px-1.5 py-0.5 text-[11px] font-semibold text-white">
                    {durationLabel(video.durationS)}
                  </span>
                </div>
                <div className="flex min-w-0 flex-col gap-1">
                  <span className="line-clamp-2 text-sm leading-snug font-semibold">{video.title}</span>
                  <span className="truncate text-xs text-zinc-400">{video.channelTitle}</span>
                </div>
              </button>
            ))}
          </div>
        ) : (
          <div className="zf-in mt-16 flex flex-col items-center gap-2 px-6 text-center">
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
