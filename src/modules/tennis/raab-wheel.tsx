"use client";

import { useEffect, useEffectEvent, useRef } from "react";
import { cn } from "@/lib/utils";
import type { RaabGame } from "./raab";
import { playTick } from "./raab-sound";

// The names sit around a drum of this many slots, seen from the front.
const SLOTS = 20;
const STEP = 360 / SLOTS;
const HEIGHT = 68;
const RADIUS = Math.round(HEIGHT / 2 / Math.tan((STEP / 2) * (Math.PI / 180)));
const TURNS = 2;
const DURATION = 4600;

const colors = ["bg-[#1e6a4e] text-white", "bg-[#dfe94b] text-[#16201c]", "bg-[#2563a8] text-white", "bg-[#d9571e] text-white"];

const transformOf = (angle: number) => `translateZ(${-RADIUS}px) rotateX(${angle}deg)`;

// The wheel of games. Once `target` is set it rattles round, slows down and
// stops there, then calls onStop. A tick sounds for every name that passes.
export function RaabWheel({
  games,
  target,
  sound,
  onStop,
}: {
  games: RaabGame[];
  target: RaabGame | null;
  sound: boolean;
  onStop: () => void;
}) {
  const drum = useRef<HTMLDivElement>(null);
  const pointer = useRef<HTMLDivElement>(null);
  const angle = useRef(0);
  // Fewer games than slots: they repeat.
  const slots = games.length ? Array.from({ length: SLOTS }, (_, i) => games[i % games.length]) : [];

  const spin = useEffectEvent((game: RaabGame) => {
    let frame = 0;
    const from = angle.current;
    const slot = slots.findIndex((entry) => entry.id === game.id);
    const distance = ((((from - slot * STEP) % 360) + 360) % 360) + TURNS * 360;
    const quick = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const duration = quick ? 1 : DURATION;
    const start = performance.now();
    let passed = Math.round(from / STEP);

    const draw = (now: number) => {
      const t = Math.min(1, Math.max(0, now - start) / duration);
      const next = from - distance * (1 - (1 - t) ** 2.6);
      angle.current = next;
      if (drum.current) drum.current.style.transform = transformOf(next);
      const current = Math.round(next / STEP);
      if (current !== passed && !quick) {
        passed = current;
        if (sound) playTick();
        navigator.vibrate?.(6);
        // The pointer gets knocked by every name.
        pointer.current?.animate([{ transform: "rotate(-22deg)" }, { transform: "rotate(0deg)" }], { duration: 110, easing: "ease-out" });
      }
      if (t < 1) frame = requestAnimationFrame(draw);
      else {
        angle.current = next % 360;
        onStop();
      }
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  });

  useEffect(() => (target ? spin(target) : undefined), [target]);

  return (
    <div aria-hidden className="relative mx-auto w-full max-w-md">
      <div
        className="relative h-[22rem] max-h-[48dvh] overflow-hidden rounded-3xl border-4 border-white/15 bg-black/40 [perspective:900px]"
      >
        <div
          ref={drum}
          className="absolute inset-x-3 top-1/2 [transform-style:preserve-3d] will-change-transform"
          style={{ height: HEIGHT, marginTop: -HEIGHT / 2, transform: transformOf(0) }}
        >
          {slots.map((game, i) => (
            <div
              key={i}
              className={cn(
                "absolute inset-0 flex items-center justify-center rounded-lg border-y border-black/25 px-7 text-center text-2xl leading-none font-bold tracking-tight [backface-visibility:hidden]",
                colors[i % colors.length],
              )}
              style={{ transform: `rotateX(${-i * STEP}deg) translateZ(${RADIUS}px)` }}
            >
              {game.name}
            </div>
          ))}
        </div>
        {/* Darker towards the edges, so the drum looks round. */}
        <div className="absolute inset-0 bg-linear-to-b from-black/85 via-transparent to-black/85" />
        <div
          className="absolute inset-x-1.5 top-1/2 rounded-xl border-4 border-white shadow-[0_0_24px_rgb(255_255_255/0.45)]"
          style={{ height: HEIGHT + 10, marginTop: -(HEIGHT + 10) / 2 }}
        />
      </div>
      <div ref={pointer} className="absolute top-1/2 -right-2 -mt-4 origin-right">
        <div className="h-8 w-8 bg-white drop-shadow-lg [clip-path:polygon(100%_0,100%_100%,0_50%)]" />
      </div>
    </div>
  );
}
