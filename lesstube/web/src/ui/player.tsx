import { useEffect, useRef, useState } from "preact/hooks";
import { native } from "../bridge.ts";
import { ago } from "../lib/format.ts";
import type { Source } from "../lib/types.ts";
import { changed, flush, history, isDone, isLater, library, open, play, type Playing, removeLater, saveLater, setDone, ui, videos, watched } from "../store.ts";
import { subscribeTo, sync } from "../sync.ts";
import { shareVideo, SubButton } from "./feeds.tsx";
import { Icon, type IconName } from "./icons.tsx";
import { Avatar, IconButton, Row } from "./parts.tsx";

const YT = "https://www.youtube.com";
const ERRORS: Record<number, string> = {
  100: "Dieses Video gibt es nicht mehr.",
  101: "Der Kanal erlaubt das Abspielen nur auf YouTube.",
  150: "Der Kanal erlaubt das Abspielen nur auf YouTube.",
};
const FROM: Record<Source, string> = { later: "Aus „Später ansehen“", subs: "Aus deinen Abos", topic: "Aus deinen Themen", other: "Wiedergabe" };

// The embedded YouTube player. It is sandboxed without popups and top
// navigation, so its links to youtube.com open nothing. Its messages tell
// where the video is, which counts the watched time and the place to resume.
function Frame({ playing, onEnd, onError }: { playing: Playing; onEnd: () => void; onError: (code: number) => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    let state = -1;
    let pos = playing.start;
    let dur = 0;
    let ended = false;
    const send = (message: object) => frame.current?.contentWindow?.postMessage(JSON.stringify({ id: 1, channel: "widget", ...message }), YT);
    const command = (func: string, args: unknown[] = []) => send({ event: "command", func, args });
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== YT || event.source !== frame.current?.contentWindow || typeof event.data !== "string") return;
      let data: { event?: string; info?: unknown };
      try {
        data = JSON.parse(event.data);
      } catch {
        return;
      }
      if (data.event === "onError") return onError(Number(data.info));
      const info = data.event === "onStateChange" ? { playerState: data.info as number } : data.info;
      if (!info || typeof info !== "object") return;
      const { playerState, currentTime, duration, videoData } = info as { playerState?: number; currentTime?: number; duration?: number; videoData?: { video_id?: string } };
      // A suggestion tapped inside the player: back to the video picked here.
      if (videoData?.video_id && videoData.video_id !== playing.id) return onEnd();
      if (typeof duration === "number" && duration > 0) dur = duration;
      if (typeof currentTime === "number") pos = currentTime;
      if (typeof playerState === "number") state = playerState;
      if (state === 0 && !ended) {
        ended = true;
        watched(playing.id, playing.src, 0, { pos: 0, dur, done: true });
        onEnd();
      }
    };
    // Once a second: a second more watched while it really plays.
    const timer = setInterval(() => {
      if (state !== 1 || document.hidden) return;
      watched(playing.id, playing.src, 1, { pos, dur, done: dur > 0 && pos > dur * 0.95 });
    }, 1000);
    const hello = () => {
      send({ event: "listening" });
      command("addEventListener", ["onStateChange"]);
      command("addEventListener", ["onError"]);
    };
    const el = frame.current;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const onLoad = () => [0, 400, 1200, 3000].forEach((delay) => timers.push(setTimeout(hello, delay)));
    const onHide = () => {
      if (!document.hidden) return;
      command("pauseVideo");
      flush();
    };
    el?.addEventListener("load", onLoad);
    window.addEventListener("message", onMessage);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      clearInterval(timer);
      timers.forEach(clearTimeout);
      el?.removeEventListener("load", onLoad);
      window.removeEventListener("message", onMessage);
      document.removeEventListener("visibilitychange", onHide);
      flush();
    };
  }, []);
  const query = new URLSearchParams({ autoplay: "1", enablejsapi: "1", playsinline: "1", rel: "0", hl: "de", origin: location.origin, widget_referrer: location.origin, ...(playing.start && { start: String(playing.start) }) });
  return (
    <iframe
      ref={frame}
      title={videos[playing.id]?.title || "Video"}
      src={`${YT}/embed/${playing.id}?${query}`}
      allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
      allowFullScreen
      sandbox="allow-scripts allow-same-origin allow-presentation"
      referrerpolicy="strict-origin-when-cross-origin"
    />
  );
}

export function Player() {
  const playing = ui.playing;
  return playing ? <Watching key={playing.id} playing={playing} /> : null;
}

function Watching({ playing }: { playing: Playing }) {
  const { id, src, mini } = playing;
  const [run, setRun] = useState(0);
  const [end, setEnd] = useState<"ended" | { error: string } | null>(null);
  const video = videos[id];
  const next = playing.next.find((n) => !isDone(n));
  const close = () => {
    ui.playing = null;
    changed();
  };
  const forward = () => next && play(next, src, playing.next);

  useEffect(() => {
    const turned = matchMedia("(orientation: landscape) and (max-height: 560px)");
    const apply = () => native.immersive(turned.matches && !mini);
    apply();
    turned.addEventListener("change", apply);
    return () => {
      turned.removeEventListener("change", apply);
      native.immersive(false);
    };
  }, [mini]);

  const action = (icon: IconName, label: string, onClick: () => void, on = false) => (
    <button type="button" class={`pill${on ? " on" : ""}`} aria-pressed={on} onClick={onClick}>
      <Icon name={icon} size={19} />
      {label}
    </button>
  );
  const later = isLater(id);
  const done = history.progress[id]?.done ?? false;

  return (
    <section class={`player${mini ? " mini" : ""}`} aria-label="Wiedergabe">
      {!mini && (
        <header class="player-head">
          <IconButton
            name="down"
            label="Verkleinern"
            onClick={() => {
              playing.mini = true;
              changed();
            }}
          />
          <span>{FROM[src]}</span>
          <IconButton name="close" label="Schließen" onClick={close} />
        </header>
      )}
      <div class="screen">
        {end ? (
          <div class="end" style={{ backgroundImage: `linear-gradient(#000b,#000b), url(https://i.ytimg.com/vi/${id}/hqdefault.jpg)` }}>
            {!mini && (
              <>
                <p>{end === "ended" ? "Zu Ende geschaut" : end.error}</p>
                <div>
                  <button
                    type="button"
                    class="button quiet small"
                    onClick={() => {
                      playing.start = 0;
                      setEnd(null);
                      setRun(run + 1);
                    }}
                  >
                    Nochmal
                  </button>
                  {end !== "ended" && (
                    <button type="button" class="button quiet small" onClick={() => native.open(`${YT}/watch?v=${id}`)}>
                      Auf YouTube
                    </button>
                  )}
                  {next && (
                    <button type="button" class="button small" onClick={forward}>
                      Nächstes Video
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        ) : (
          <Frame
            key={run}
            playing={playing}
            onEnd={() => {
              if (library.settings.autoplay && next && !playing.mini) forward();
              else setEnd("ended");
            }}
            onError={(code) => setEnd({ error: ERRORS[code] ?? `YouTube spielt das Video gerade nicht ab (Fehler ${code}).` })}
          />
        )}
      </div>
      {mini ? (
        <>
          <button
            type="button"
            class="mini-open"
            aria-label="Vergrößern"
            onClick={() => {
              playing.mini = false;
              changed();
            }}
          >
            <span>{video?.title || "Video"}</span>
          </button>
          <IconButton name="close" label="Schließen" size={20} onClick={close} />
        </>
      ) : (
        <div class="player-body">
          <h1>{video?.title || "Titel wird geladen …"}</h1>
          <p class="dim">{[video?.at && ago(video.at), done && "gesehen"].filter(Boolean).join(" · ")}</p>
          {video?.channel && (
            <div class="owner">
              <button type="button" disabled={!library.channels.some((c) => c.id === video.channelId)} onClick={() => video.channelId && open({ kind: "channel", id: video.channelId })}>
                <Avatar id={video.channelId} title={video.channel} size={40} />
                <b>{video.channel}</b>
              </button>
              {(video.channelId || video.handle) && <SubButton id={video.channelId} onSubscribe={() => void subscribeTo(id)} />}
            </div>
          )}
          <div class="pills">
            {action("clock", later ? "Gespeichert" : "Später ansehen", () => (later ? removeLater(id) : (saveLater([{ id }]), void sync())), later)}
            {action("check", "Gesehen", () => setDone(id, !done), done)}
            {action("share", "Teilen", () => shareVideo(id))}
            {action("external", "YouTube", () => native.open(`${YT}/watch?v=${id}`))}
          </div>
          {playing.next.length > 0 && <h2>Als Nächstes</h2>}
          {playing.next.map((n) => (
            <Row key={n} id={n} src={src} context={playing.next} />
          ))}
        </div>
      )}
    </section>
  );
}
