import type { ComponentChildren } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { ago, clock } from "../lib/format.ts";
import type { Source } from "../lib/types.ts";
import { back, channelById, changed, history, play, ui, videos } from "../store.ts";
import { Icon, type IconName } from "./icons.tsx";

const TINTS = ["#5b3fa8", "#a33f55", "#187680", "#35609e", "#8a3a7e", "#3f7540", "#8a6c1c"];
const tint = (text: string) => TINTS[Math.abs([...text].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 0)) % TINTS.length];

export function Avatar({ id, title, size }: { id?: string; title: string; size: number }) {
  const src = channelById(id)?.avatar;
  const [failed, setFailed] = useState<string | null>(null);
  return (
    <span class="avatar" style={{ width: `${size}px`, height: `${size}px`, fontSize: `${size * 0.42}px`, background: tint(id ?? title) }} aria-hidden="true">
      {src && failed !== src ? <img src={src} alt="" loading="lazy" referrerpolicy="no-referrer" onError={() => setFailed(src)} /> : (title || "?").slice(0, 1).toUpperCase()}
    </span>
  );
}

export const IconButton = ({ name, label, onClick, active, size }: { name: IconName; label: string; onClick: () => void; active?: boolean; size?: number }) => (
  <button type="button" class={`icon-button${active ? " on" : ""}`} aria-label={label} onClick={onClick}>
    <Icon name={name} size={size ?? 23} />
  </button>
);

export function Thumb({ id }: { id: string }) {
  const video = videos[id];
  const progress = history.progress[id];
  const part = progress?.done ? 1 : progress && progress.dur ? progress.pos / progress.dur : 0;
  return (
    <span class="thumb">
      <img src={`https://i.ytimg.com/vi/${id}/hqdefault.jpg`} alt="" loading="lazy" decoding="async" />
      {video?.dur ? <span class="dur">{clock(video.dur)}</span> : null}
      {part > 0.01 && (
        <span class="seen">
          <i style={{ width: `${Math.min(100, part * 100)}%` }} />
        </span>
      )}
    </span>
  );
}

const meta = (id: string) => {
  const video = videos[id];
  return [video?.channel, video?.at && ago(video.at)].filter(Boolean).join(" · ");
};

// A video as in YouTube's feed: a big picture with the title below.
export function Card({ id, src, tag, context }: { id: string; src: Source; tag?: string; context: string[] }) {
  const video = videos[id];
  return (
    <article class="card">
      <button type="button" class="card-thumb" aria-label={`${video?.title || "Video"} abspielen`} onClick={() => play(id, src, context)}>
        <Thumb id={id} />
      </button>
      <div class="card-text">
        <Avatar id={video?.channelId} title={video?.channel ?? ""} size={38} />
        <button type="button" class="card-title" onClick={() => play(id, src, context)}>
          <b>{video?.title || "Titel wird geladen …"}</b>
          <span>
            {meta(id)}
            {tag && <em>{tag}</em>}
          </span>
        </button>
        <More id={id} src={src} />
      </div>
    </article>
  );
}

export const More = ({ id, src }: { id: string; src: Source }) => (
  <button
    type="button"
    class="icon-button more"
    aria-label="Mehr"
    onClick={() => {
      ui.menu = { id, src };
      changed();
    }}
  >
    <Icon name="more" size={20} />
  </button>
);

// A video as a row with a small picture.
export function Row({ id, src, context, note }: { id: string; src: Source; context: string[]; note?: string }) {
  const video = videos[id];
  return (
    <article class="row">
      <button type="button" class="row-main" onClick={() => play(id, src, context)}>
        <Thumb id={id} />
        <span class="row-text">
          <b>{video?.dead ? "Nicht verfügbar" : video?.title || "Titel wird geladen …"}</b>
          <span>{note ?? meta(id)}</span>
        </span>
      </button>
      <More id={id} src={src} />
    </article>
  );
}

// Draws a long list bit by bit while scrolling.
export function Lazy({ ids, render, step = 12 }: { ids: string[]; render: (id: string) => ComponentChildren; step?: number }) {
  const [shown, setShown] = useState(step);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!end.current) return;
    const observer = new IntersectionObserver(([entry]) => entry.isIntersecting && setShown((n) => n + step), { rootMargin: "1200px" });
    observer.observe(end.current);
    return () => observer.disconnect();
  }, [shown, ids.length]);
  return (
    <>
      {ids.slice(0, shown).map(render)}
      {shown < ids.length && <div ref={end} class="lazy-end" />}
    </>
  );
}

// A scroll area that can be pulled down to refresh.
export function Scroller({ onPull, resetKey, children }: { onPull?: () => void; resetKey?: string; children: ComponentChildren }) {
  const box = useRef<HTMLDivElement>(null);
  const hint = useRef<HTMLDivElement>(null);
  const start = useRef<number | null>(null);
  const distance = useRef(0);
  useLayoutEffect(() => {
    box.current?.scrollTo(0, 0);
  }, [resetKey]);
  const draw = (value: number) => {
    distance.current = value;
    const el = hint.current;
    if (!el) return;
    el.style.transform = `translate(-50%, ${value - 48}px) rotate(${value * 3}deg)`;
    el.style.opacity = String(Math.min(1, value / 60));
  };
  return (
    <div
      ref={box}
      class="scroller"
      onTouchStart={(e) => {
        start.current = onPull && box.current?.scrollTop === 0 ? e.touches[0].clientY : null;
      }}
      onTouchMove={(e) => {
        if (start.current === null) return;
        draw(Math.max(0, Math.min(90, (e.touches[0].clientY - start.current) * 0.45)));
      }}
      onTouchEnd={() => {
        if (distance.current > 62) onPull?.();
        start.current = null;
        draw(0);
      }}
    >
      {onPull && (
        <div ref={hint} class="pull">
          <Icon name="replay" size={20} />
        </div>
      )}
      {children}
    </div>
  );
}

export const PageFrame = ({ title, action, children }: { title: string; action?: ComponentChildren; children: ComponentChildren }) => (
  <section class="page" aria-label={title}>
    <header class="page-head">
      <IconButton name="back" label="Zurück" onClick={back} />
      <h1>{title}</h1>
      {action}
    </header>
    <Scroller>{children}</Scroller>
  </section>
);

export function Empty({ icon, title, text, children }: { icon: IconName; title: string; text: string; children?: ComponentChildren }) {
  return (
    <div class="empty">
      <span class="empty-icon">
        <Icon name={icon} size={28} />
      </span>
      <h2>{title}</h2>
      <p>{text}</p>
      {children}
    </div>
  );
}

export const Toggle = ({ label, note, on, onChange }: { label: string; note?: string; on: boolean; onChange: (on: boolean) => void }) => (
  <button type="button" class="line" role="switch" aria-checked={on} onClick={() => onChange(!on)}>
    <span class="line-text">
      <b>{label}</b>
      {note && <span>{note}</span>}
    </span>
    <span class={`switch${on ? " on" : ""}`} />
  </button>
);
export const Line = ({ icon, label, note, onClick }: { icon: IconName; label: string; note?: string; onClick: () => void }) => (
  <button type="button" class="line" onClick={onClick}>
    <Icon name={icon} size={22} />
    <span class="line-text">
      <b>{label}</b>
      {note && <span>{note}</span>}
    </span>
    <span class="dim">
      <Icon name="right" size={18} />
    </span>
  </button>
);
