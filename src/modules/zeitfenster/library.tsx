"use client";

import { ChevronLeftIcon, CircleCheckIcon, CircleIcon, LoaderCircleIcon, PlusIcon, RefreshCwIcon, Trash2Icon } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { confirmDialog } from "@/components/confirm-dialog";
import { cn } from "@/lib/utils";
import { addSource, deleteChannel, deleteVideo, setChannelEnabled, setSeen, syncChannels } from "./actions";
import type { ZeitfensterState } from "./loaders";
import { starterChannels } from "./starter";

const display = "font-[family-name:var(--font-zf-display)]";
const minutes = (seconds: number) => `${Math.max(1, Math.round(seconds / 60))} m`;
const label = "text-[13px] font-semibold tracking-[0.4px] text-zinc-400 uppercase";

// Managing the list: video links and channels whose videos load by themselves.
export function Library({
  data,
  onBack,
  onGroups,
  onChanged,
  onAddChannels,
  busy: loadingChannels,
  freeLimit,
}: {
  data: ZeitfensterState;
  onBack: () => void;
  onGroups: () => void;
  onChanged: () => Promise<unknown>;
  onAddChannels: (handles: string[]) => Promise<void>;
  busy: boolean;
  // Free: only this many channels count (null with Pro).
  freeLimit: number | null;
}) {
  const [input, setInput] = useState("");
  const [adding, startAdding] = useTransition();
  const [syncing, startSyncing] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);

  const run = async (id: string, action: () => Promise<unknown>) => {
    setBusy(id);
    try {
      await action();
      await onChanged();
    } catch {
      toast.error("Das hat nicht geklappt.");
    } finally {
      setBusy(null);
    }
  };

  const add = (event: React.FormEvent) => {
    event.preventDefault();
    if (!input.trim()) return;
    startAdding(async () => {
      const result = await addSource(input);
      if (result.ok) {
        toast.success(result.message);
        setInput("");
        await onChanged();
      } else toast.error(result.message);
    });
  };

  const sync = () =>
    startSyncing(async () => {
      const result = await syncChannels(true);
      if (result.ok) toast.success(result.message);
      else toast.error(result.message);
      await onChanged();
    });

  const unseen = data.videos.filter((v) => !v.seen).length;
  const known = new Set(data.channels.map((c) => c.handle?.toLowerCase()));
  const suggestions = starterChannels.filter((c) => !known.has(c.handle.toLowerCase()));
  const channelName = new Map(data.channels.map((c) => [c.id, c.title]));

  return (
    <div className="zf-screen mx-auto flex w-full max-w-6xl flex-1 flex-col gap-3.5 px-5 pt-3.5 pb-10 lg:px-12 lg:pt-6">
      <div className="flex h-11 items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          aria-label="Zurück zur Zeitwahl"
          className="flex size-11 items-center justify-center rounded-full bg-[#17171C] text-zinc-200 transition-transform active:scale-95"
        >
          <ChevronLeftIcon className="size-5" aria-hidden="true" />
        </button>
        <span className="text-[13px] text-zinc-400">TimeYourTube</span>
      </div>

      <h2 className={cn(display, "text-[28px] leading-tight font-semibold tracking-[-0.6px]")}>Deine Videos</h2>

      <div className="flex flex-col gap-3.5 lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-start lg:gap-10">
        <div className="flex flex-col gap-3.5">
          {!data.hasKey && (
            <p className="rounded-2xl border border-[#FF8A5B55] bg-[#FF8A5B14] p-3 text-[13px] leading-relaxed text-zinc-200">
              Auf dem Server fehlt noch <code className="text-[#FF8A5B]">YOUTUBE_API_KEY</code>. Ohne ihn lassen sich keine Videos und
              Kanäle hinzufügen.
            </p>
          )}

          <form onSubmit={add} className="flex gap-2">
            <label htmlFor="zf-source" className="sr-only">
              Video-Link oder Kanal
            </label>
            <input
              id="zf-source"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="YouTube-Link oder @kanal"
              autoComplete="off"
              className="h-12 min-w-0 flex-1 rounded-full border border-[#2A2A32] bg-[#131318] px-4 text-sm text-zinc-100 outline-none placeholder:text-zinc-500 focus:border-[#FF8A5B]"
            />
            <button
              type="submit"
              disabled={adding}
              aria-label="Hinzufügen"
              className="flex size-12 flex-none items-center justify-center rounded-full bg-[#FF8A5B] text-[#1A0E08] transition-transform active:scale-95 disabled:opacity-60"
            >
              {adding ? (
                <LoaderCircleIcon className="size-5 animate-spin" aria-hidden="true" />
              ) : (
                <PlusIcon className="size-5" strokeWidth={2.5} aria-hidden="true" />
              )}
            </button>
          </form>

          {data.channels.length > 0 && (
            <>
              <div className="mt-2 flex items-center justify-between">
                <span className={label}>Kanäle · automatisch</span>
                <button
                  type="button"
                  onClick={onGroups}
                  className="ml-auto flex h-9 items-center rounded-full px-2 text-xs font-medium text-zinc-300"
                >
                  Gruppen
                </button>
                <button
                  type="button"
                  onClick={sync}
                  disabled={syncing}
                  className="flex h-9 items-center gap-1.5 rounded-full px-2 text-xs font-medium text-zinc-300 disabled:opacity-60"
                >
                  <RefreshCwIcon className={cn("size-3.5", syncing && "animate-spin")} aria-hidden="true" />
                  Jetzt abgleichen
                </button>
              </div>
              {freeLimit !== null && data.channels.length > freeLimit && (
                <p className="rounded-2xl border border-[#FF8A5B]/30 bg-[#FF8A5B]/[0.06] px-4 py-3 text-xs leading-relaxed text-zinc-300">
                  In Free zählen nur deine ersten {freeLimit} Kanäle. Mit Pro sind es unbegrenzt viele.
                </p>
              )}
              <div className="flex flex-col gap-2.5">
                {data.channels.map((channel, index) => (
                  <div
                    key={channel.id}
                    className={cn(
                      "flex items-center gap-3 rounded-2xl border border-[#1F1F26] bg-[#131318] p-3",
                      freeLimit !== null && index >= freeLimit && "opacity-45",
                    )}
                  >
                    <div
                      className={cn(
                        display,
                        "flex size-11 flex-none items-center justify-center rounded-full bg-[#3B2A7A] text-lg font-bold text-white",
                      )}
                    >
                      {channel.title.slice(0, 1).toUpperCase()}
                    </div>
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="truncate text-sm font-semibold">{channel.title}</span>
                      <span className="truncate text-xs text-zinc-400">
                        {channel.videoCount} Videos · {channel.enabled ? "aktiv" : "pausiert"}
                      </span>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={channel.enabled}
                      aria-label={`${channel.title} ${channel.enabled ? "pausieren" : "aktivieren"}`}
                      disabled={busy === channel.id}
                      onClick={() => run(channel.id, () => setChannelEnabled(channel.id, !channel.enabled))}
                      className={cn(
                        "flex h-7 w-[46px] flex-none rounded-full p-[3px] transition-colors duration-300",
                        channel.enabled ? "justify-end bg-[#FF8A5B]" : "justify-start bg-[#3A3A44]",
                      )}
                    >
                      <span className="block size-[22px] rounded-full bg-white" />
                    </button>
                    <button
                      type="button"
                      aria-label={`${channel.title} entfernen`}
                      onClick={async () => {
                        if (
                          !(await confirmDialog({
                            title: `„${channel.title}“ entfernen?`,
                            description: "Der Kanal und seine Videos verschwinden aus deiner Liste.",
                          }))
                        )
                          return;
                        void run(channel.id, () => deleteChannel(channel.id));
                      }}
                      className="flex size-11 flex-none items-center justify-center rounded-full text-zinc-500 hover:text-zinc-200"
                    >
                      <Trash2Icon className="size-4" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            </>
          )}

          {data.hasKey && suggestions.length > 0 && (
            <>
              <div className="mt-2 flex items-center justify-between">
                <span className={label}>Vorschläge · Wissen</span>
                <button
                  type="button"
                  disabled={loadingChannels}
                  onClick={() => onAddChannels(suggestions.map((c) => c.handle))}
                  className="h-9 rounded-full px-2 text-xs font-medium text-[#FF8A5B] disabled:opacity-60"
                >
                  Alle hinzufügen
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {suggestions.map((channel) => (
                  <button
                    key={channel.handle}
                    type="button"
                    disabled={loadingChannels}
                    onClick={() => onAddChannels([channel.handle])}
                    className="flex h-9 items-center gap-1.5 rounded-full border border-[#2A2A32] bg-[#131318] pr-3.5 pl-2.5 text-[13px] font-medium text-zinc-200 transition-colors hover:border-[#FF8A5B] disabled:opacity-60"
                  >
                    <PlusIcon className="size-3.5 text-[#FF8A5B]" strokeWidth={2.5} aria-hidden="true" />
                    {channel.name}
                    <span className="text-[11px] text-zinc-500">{channel.lang}</span>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>

        <div className="flex flex-col gap-3.5">
          <div className="mt-2 flex items-center justify-between lg:mt-0">
            <span className={label}>Alle Videos · neueste zuerst</span>
            <span className="text-xs text-zinc-400">
              {unseen} ungesehen · {data.videos.length - unseen} gesehen
            </span>
          </div>
          {data.videos.length === 0 ? (
            <p className="text-sm leading-relaxed text-zinc-400">
              Noch leer. Füg oben einen Video-Link ein oder einen Kanal wie <span className="text-zinc-200">@kurzgesagt</span>.
            </p>
          ) : (
            <div className="flex flex-col">
              {data.videos.map((video) => (
                <div key={video.id} className="flex h-14 items-center gap-3 border-b border-[#1A1A20]">
                  <span className={cn(display, "w-11 flex-none text-sm font-semibold", video.seen ? "text-zinc-500" : "text-[#FF8A5B]")}>
                    {minutes(video.durationS)}
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className={cn("truncate text-sm font-medium", video.seen ? "text-zinc-500" : "text-zinc-100")}>
                      {video.title}
                    </span>
                    <span className="truncate text-xs text-zinc-400">
                      {video.channelId ? channelName.get(video.channelId) : "Eigener Link"}
                    </span>
                  </div>
                  <button
                    type="button"
                    aria-label={video.seen ? "Als ungesehen markieren" : "Als gesehen markieren"}
                    aria-pressed={video.seen}
                    disabled={busy === video.id}
                    onClick={() => run(video.id, () => setSeen(video.id, !video.seen))}
                    className={cn(
                      "flex size-11 flex-none items-center justify-center rounded-full",
                      video.seen ? "text-[#FF8A5B]" : "text-zinc-500",
                    )}
                  >
                    {video.seen ? (
                      <CircleCheckIcon className="size-5" aria-hidden="true" />
                    ) : (
                      <CircleIcon className="size-5" aria-hidden="true" />
                    )}
                  </button>
                  {!video.channelId && (
                    <button
                      type="button"
                      aria-label="Video entfernen"
                      disabled={busy === video.id}
                      onClick={() => run(video.id, () => deleteVideo(video.id))}
                      className="flex size-11 flex-none items-center justify-center rounded-full text-zinc-500 hover:text-zinc-200"
                    >
                      <Trash2Icon className="size-4" aria-hidden="true" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
