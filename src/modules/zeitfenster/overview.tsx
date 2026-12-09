"use client";

import { CheckIcon, ChevronLeftIcon, PlayIcon, StarIcon } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";
import type { Channel, Group, Video } from "./loaders";

const display = "font-[family-name:var(--font-zf-display)]";
const NEW_MS = 7 * 24 * 60 * 60 * 1000;
const TINTS = ["#3B2A7A", "#7A2E3B", "#0F5C63", "#24406B", "#5E1F55", "#2B4F2A", "#6B5414", "#4A2A6B"];
export const GROUP_COLORS = ["#FF8A5B", "#7DD3FC", "#A3E635", "#F472B6", "#FBBF24", "#C4B5FD"];
export const NO_GROUP_COLOR = "#52525B";
// How many of the newest videos show at first, and how many more each time.
const FEED_PAGE = 8;

// A colour per channel that stays the same when channels are moved.
export const tintFor = (id: string | null) => {
  if (!id) return "#3A3A44";
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return TINTS[Math.abs(hash) % TINTS.length];
};

export const durationLabel = (seconds: number) => {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return m >= 60
    ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}:${String(s).padStart(2, "0")}`
    : `${m}:${String(s).padStart(2, "0")}`;
};

// "vor 3 Std.", "gestern", "vor 2 Wochen" – like YouTube.
function ago(iso: string | null, now: number) {
  if (!iso) return null;
  const minutes = Math.max(0, Math.floor((now - Date.parse(iso)) / 60000));
  if (minutes < 60) return `vor ${Math.max(1, minutes)} Min.`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `vor ${hours} Std.`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "gestern";
  if (days < 7) return `vor ${days} Tagen`;
  if (days < 30) return Math.floor(days / 7) === 1 ? "vor 1 Woche" : `vor ${Math.floor(days / 7)} Wochen`;
  if (days < 365) return Math.floor(days / 30) === 1 ? "vor 1 Monat" : `vor ${Math.floor(days / 30)} Monaten`;
  return Math.floor(days / 365) === 1 ? "vor 1 Jahr" : `vor ${Math.floor(days / 365)} Jahren`;
}

const thumb = (youtubeId: string) => `https://i.ytimg.com/vi/${youtubeId}/mqdefault.jpg`;

// A channel's profile picture, or its initial on its colour.
export function Avatar({ channel, title, className }: { channel?: Channel; title: string; className: string }) {
  const [failed, setFailed] = useState(false);
  const src = channel?.thumbnail && !failed ? channel.thumbnail : null;
  return (
    <span
      className={cn(display, "flex flex-none items-center justify-center overflow-hidden rounded-full font-bold text-white", className)}
      style={{ background: tintFor(channel?.id ?? null) }}
      aria-hidden="true"
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- YouTube profile pictures
        <img
          src={src}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="size-full object-cover"
        />
      ) : (
        title.slice(0, 1).toUpperCase()
      )}
    </span>
  );
}

// One video: a row with a small picture on a phone, a card on a desktop,
// with a button to tick it off as already watched.
function VideoItem({
  video,
  channel,
  now,
  index,
  onPick,
  onSeen,
}: {
  video: Video;
  channel?: Channel;
  now: number;
  index: number;
  onPick: () => void;
  onSeen: () => void;
}) {
  const fresh = video.publishedAt !== null && now - Date.parse(video.publishedAt) < NEW_MS;
  const when = ago(video.publishedAt, now);
  return (
    <div className="group zf-in relative flex gap-3 lg:flex-col" style={{ animationDelay: `${Math.min(index % FEED_PAGE, 8) * 0.04}s` }}>
      <button
        type="button"
        onClick={onPick}
        aria-label={`${video.title} abspielen`}
        className="relative aspect-video w-[152px] flex-none overflow-hidden rounded-xl bg-[#1F1F26] transition-[transform,box-shadow] duration-300 group-hover:-translate-y-1 group-hover:shadow-[0_0_0_2px_#FF8A5B,0_16px_40px_#00000080] focus-visible:shadow-[0_0_0_2px_#FF8A5B] focus-visible:outline-none active:scale-[0.97] lg:w-full lg:rounded-[14px]"
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- YouTube thumbnails */}
        <img src={thumb(video.youtubeId)} alt="" loading="lazy" className="size-full object-cover" />
        {fresh && (
          <span className="absolute top-1.5 left-1.5 rounded-[5px] bg-[#FF8A5B] px-1.5 py-0.5 text-[10px] font-bold text-[#1A0E08] lg:top-2 lg:left-2 lg:text-[11px]">
            NEU
          </span>
        )}
        <span className="absolute right-1.5 bottom-1.5 rounded-[5px] bg-black/80 px-1.5 py-0.5 text-[11px] font-semibold text-white lg:right-2 lg:bottom-2 lg:text-xs">
          {durationLabel(video.durationS)}
        </span>
        <span className="absolute inset-0 hidden items-center justify-center bg-black/30 opacity-0 transition-opacity duration-300 group-hover:opacity-100 lg:flex">
          <PlayIcon className="size-9 fill-white text-white" aria-hidden="true" />
        </span>
      </button>
      <div className="flex min-w-0 flex-1 gap-3 py-0.5 lg:py-0">
        <Avatar channel={channel} title={video.channelTitle || "?"} className="hidden size-9 text-sm lg:flex" />
        <button type="button" onClick={onPick} className="flex min-w-0 flex-1 flex-col gap-1 text-left">
          <span className="line-clamp-2 text-sm leading-snug font-medium text-zinc-100 lg:text-[15px]">{video.title}</span>
          <span className="flex min-w-0 items-center gap-1 text-xs text-zinc-400 lg:text-[13px]">
            {channel?.favorite && <StarIcon className="size-3 flex-none fill-[#FF8A5B] text-[#FF8A5B]" aria-label="Favorit" />}
            <span className="truncate">{[video.channelTitle, when].filter(Boolean).join(" · ")}</span>
          </span>
        </button>
        <button
          type="button"
          onClick={onSeen}
          aria-label={`${video.title} als gesehen abhaken`}
          title="Schon gesehen"
          className="-mt-1 -mr-1.5 flex size-10 flex-none items-center justify-center self-start rounded-full text-zinc-500 transition-colors hover:bg-[#17171C] hover:text-[#FF8A5B] active:scale-90"
        >
          <span className="flex size-[22px] items-center justify-center rounded-full border-[1.5px] border-current">
            <CheckIcon className="size-3" strokeWidth={3} aria-hidden="true" />
          </span>
        </button>
      </div>
    </div>
  );
}

const videoGrid = "flex flex-col gap-3.5 lg:grid lg:grid-cols-4 lg:gap-x-6 lg:gap-y-7";
const sectionTitle = cn(display, "text-[22px] font-semibold tracking-[-0.4px] lg:text-[30px] lg:tracking-[-0.8px]");

// The overview in a session: the newest videos that still fit, across all
// channels, and below them the channels by group (favourites first).
export function Overview({
  fitting,
  channels,
  groups,
  now,
  onPick,
  onSeen,
  onChannel,
  onGroups,
}: {
  fitting: Video[];
  channels: Channel[];
  groups: Group[];
  now: number;
  onPick: (video: Video) => void;
  onSeen: (video: Video) => void;
  onChannel: (id: string) => void;
  onGroups: () => void;
}) {
  const [shown, setShown] = useState(FEED_PAGE);
  const byId = new Map(channels.map((c) => [c.id, c]));
  const shownChannels = [...channels.filter((c) => c.enabled && c.favorite), ...channels.filter((c) => c.enabled && !c.favorite)];
  const fitCount = new Map<string, number>();
  for (const video of fitting) if (video.channelId) fitCount.set(video.channelId, (fitCount.get(video.channelId) ?? 0) + 1);
  const known = new Set(groups.map((g) => g.id));
  const sections = [
    ...groups.map((group, index) => ({
      key: group.id,
      name: group.name,
      color: GROUP_COLORS[index % GROUP_COLORS.length],
      channels: shownChannels.filter((c) => c.groupId === group.id),
    })),
    {
      key: "none",
      name: "Ohne Gruppe",
      color: NO_GROUP_COLOR,
      channels: shownChannels.filter((c) => !c.groupId || !known.has(c.groupId)),
    },
  ].filter((section) => section.channels.length > 0);

  return (
    <div className="flex flex-col gap-10 px-5 pt-2 pb-12 lg:gap-12 lg:px-12 lg:pt-8">
      <section className="flex flex-col gap-4 lg:gap-5" aria-label="Neueste Videos">
        <div className="flex items-baseline gap-3.5">
          <h2 className={sectionTitle}>Neueste Videos</h2>
          <span className="text-xs text-zinc-500 lg:text-sm">
            {fitting.length === 1 ? "1 passt noch" : `${fitting.length} passen noch`}
          </span>
        </div>
        <div className={videoGrid}>
          {fitting.slice(0, shown).map((video, index) => (
            <VideoItem
              key={video.id}
              video={video}
              channel={video.channelId ? byId.get(video.channelId) : undefined}
              now={now}
              index={index}
              onPick={() => onPick(video)}
              onSeen={() => onSeen(video)}
            />
          ))}
        </div>
        {fitting.length > shown && (
          <button
            type="button"
            onClick={() => setShown((n) => n + FEED_PAGE)}
            className="h-11 self-center rounded-full border border-[#2A2A32] px-5 text-sm font-medium text-zinc-300 transition-colors hover:bg-[#17171C] active:scale-95"
          >
            Mehr neue Videos
          </button>
        )}
      </section>

      {sections.length > 0 && (
        <section className="flex flex-col gap-5 lg:gap-6" aria-label="Kanäle">
          <div className="flex items-baseline justify-between">
            <h2 className={sectionTitle}>Kanäle</h2>
            <button type="button" onClick={onGroups} className="text-[13px] text-zinc-400 hover:text-zinc-100 lg:text-sm">
              Kanäle bearbeiten
            </button>
          </div>
          <div className="flex flex-col gap-7 lg:grid lg:grid-cols-2 lg:gap-x-10 lg:gap-y-9">
            {sections.map((section) => (
              <div key={section.key} className="flex flex-col gap-3 lg:gap-4">
                <div className="flex items-center gap-2.5">
                  <span className="size-2 rounded-full lg:size-[9px]" style={{ background: section.color }} />
                  <span className="text-xs font-semibold tracking-[0.5px] text-zinc-400 uppercase lg:text-sm">{section.name}</span>
                  <span className="text-xs text-zinc-600 lg:text-[13px]">{section.channels.length}</span>
                </div>
                <div className="grid grid-cols-3 gap-2.5 lg:gap-3">
                  {section.channels.map((channel) => {
                    const count = fitCount.get(channel.id) ?? 0;
                    return (
                      <button
                        key={channel.id}
                        type="button"
                        disabled={count === 0}
                        onClick={() => onChannel(channel.id)}
                        className={cn(
                          "relative flex min-w-0 flex-col items-center gap-2 rounded-2xl border px-2 py-3.5 text-center transition-[background-color,transform] active:scale-[0.97] disabled:opacity-50 lg:flex-row lg:gap-3 lg:p-3.5 lg:text-left",
                          channel.favorite
                            ? "border-[#FF8A5B66] bg-[#FF8A5B0F] hover:bg-[#FF8A5B1A]"
                            : "border-[#1A1A20] hover:bg-[#131318] disabled:hover:bg-transparent",
                        )}
                      >
                        {channel.favorite && (
                          <StarIcon
                            className="absolute top-2 right-2 size-3.5 fill-[#FF8A5B] text-[#FF8A5B] lg:top-2.5 lg:right-2.5"
                            aria-label="Favorit"
                          />
                        )}
                        <Avatar
                          channel={channel}
                          title={channel.title}
                          className={cn("size-12 text-lg", channel.favorite && "ring-2 ring-[#FF8A5B] ring-offset-2 ring-offset-[#0A0A0C]")}
                        />
                        <span className="flex w-full min-w-0 flex-col gap-0.5">
                          <span className="truncate text-[13px] font-semibold lg:text-[15px]">{channel.title}</span>
                          <span className="text-[11px] text-zinc-500 lg:text-xs">
                            {count === 0 ? "nichts passt" : count === 1 ? "1 passt" : `${count} passen`}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

// One channel's videos that still fit, newest first.
export function ChannelScreen({
  channel,
  fitting,
  now,
  onPick,
  onSeen,
  onBack,
}: {
  channel: Channel;
  fitting: Video[];
  now: number;
  onPick: (video: Video) => void;
  onSeen: (video: Video) => void;
  onBack: () => void;
}) {
  const videos = fitting.filter((v) => v.channelId === channel.id);
  return (
    <div className="zf-screen flex flex-col gap-5 px-5 pt-1 pb-12 lg:gap-6 lg:px-12 lg:pt-6">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          aria-label="Zurück zur Übersicht"
          className="-ml-2.5 flex size-11 items-center justify-center rounded-full text-zinc-300 hover:text-zinc-100"
        >
          <ChevronLeftIcon className="size-[22px]" aria-hidden="true" />
        </button>
        <Avatar channel={channel} title={channel.title} className="size-10 text-base lg:size-12 lg:text-lg" />
        <div className="flex min-w-0 flex-col">
          <h2 className={cn(display, "flex items-center gap-2 truncate text-xl font-semibold tracking-[-0.3px] lg:text-[28px]")}>
            {channel.title}
            {channel.favorite && <StarIcon className="size-4 flex-none fill-[#FF8A5B] text-[#FF8A5B]" aria-label="Favorit" />}
          </h2>
          <span className="text-xs text-zinc-500 lg:text-sm">
            {videos.length === 1 ? "1 Video passt noch" : `${videos.length} Videos passen noch`}
          </span>
        </div>
      </div>
      {videos.length > 0 ? (
        <div className={videoGrid}>
          {videos.map((video, index) => (
            <VideoItem
              key={video.id}
              video={video}
              channel={channel}
              now={now}
              index={index}
              onPick={() => onPick(video)}
              onSeen={() => onSeen(video)}
            />
          ))}
        </div>
      ) : (
        <p className="py-10 text-center text-sm text-zinc-400">Von diesem Kanal passt gerade nichts mehr rein.</p>
      )}
    </div>
  );
}
