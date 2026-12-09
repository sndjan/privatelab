"use client";

import { useEffect, useRef } from "react";

// The embedded YouTube player. It tells the page through the IFrame API's
// messages when the video has played to the end.
// The frame is sandboxed without allow-popups and allow-top-navigation, so
// its links to youtube.com (the logo, the title, "Auf YouTube ansehen")
// open nothing: the video can only be watched here.

const YT = "https://www.youtube.com";

export function Player({ videoId, title, onEnded }: { videoId: string; title: string; onEnded: () => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const ended = useRef(onEnded);
  useEffect(() => {
    ended.current = onEnded;
  });

  useEffect(() => {
    let done = false;
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== YT || event.source !== frame.current?.contentWindow || typeof event.data !== "string") return;
      let data: { event?: string; info?: unknown };
      try {
        data = JSON.parse(event.data);
      } catch {
        return;
      }
      const state =
        data.event === "onStateChange"
          ? data.info
          : data.event === "infoDelivery" && data.info && typeof data.info === "object"
            ? (data.info as { playerState?: number }).playerState
            : undefined;
      // 0 = ended.
      if (state === 0 && !done) {
        done = true;
        ended.current();
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [videoId]);

  // The player answers with its events only after it was asked to.
  const onLoad = () => {
    const el = frame.current;
    for (const delay of [0, 500, 1500, 3000]) {
      setTimeout(() => el?.contentWindow?.postMessage(JSON.stringify({ event: "listening", id: 1, channel: "widget" }), YT), delay);
    }
  };

  const origin = typeof window === "undefined" ? "" : window.location.origin;
  return (
    <iframe
      ref={frame}
      key={videoId}
      title={title}
      src={`${YT}/embed/${videoId}?autoplay=1&enablejsapi=1&playsinline=1&rel=0&modestbranding=1&origin=${encodeURIComponent(origin)}`}
      allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
      allowFullScreen
      sandbox="allow-scripts allow-same-origin allow-presentation"
      referrerPolicy="strict-origin-when-cross-origin"
      onLoad={onLoad}
      className="aspect-video w-full border-0 bg-black"
    />
  );
}
