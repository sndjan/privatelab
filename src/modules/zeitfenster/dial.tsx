"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

// The time picker: a ring you turn with a finger (1 to 60 minutes), with a
// tick for every minute. It glides to a new value from the buttons and
// follows the finger without delay while dragging. The hidden range input
// underneath works with the keyboard and screen readers.

const SIZE = 300;
const C = SIZE / 2;
const R = 112;
const CIRCUMFERENCE = 2 * Math.PI * R;
const EASE = "cubic-bezier(0.2, 0.8, 0.2, 1)";

const ticks = Array.from({ length: 60 }, (_, i) => {
  const angle = (i / 60) * Math.PI * 2;
  const big = i % 5 === 0;
  const outer = 146;
  const inner = big ? 132 : 138;
  const x = Math.sin(angle);
  const y = -Math.cos(angle);
  return {
    i,
    big,
    x1: C + x * outer,
    y1: C + y * outer,
    x2: C + x * inner,
    y2: C + y * inner,
  };
});

// className sets its size (a square); the drawing scales with it.
export function Dial({ minutes, onChange, className }: { minutes: number; onChange: (minutes: number) => void; className?: string }) {
  const [dragging, setDragging] = useState(false);
  const last = useRef(minutes);
  useEffect(() => {
    last.current = minutes;
  }, [minutes]);

  const fromPointer = (event: React.PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const dx = event.clientX - (box.left + box.width / 2);
    const dy = event.clientY - (box.top + box.height / 2);
    let angle = Math.atan2(dx, -dy);
    if (angle < 0) angle += Math.PI * 2;
    let next = Math.round((angle / (Math.PI * 2)) * 60);
    // Turning past the top doesn't jump from 60 to 1 or back.
    if (last.current > 45 && next < 15) next = 60;
    else if (last.current < 15 && next > 45) next = 1;
    next = Math.max(1, Math.min(60, next || 60));
    if (next !== last.current) {
      last.current = next;
      onChange(next);
      if (navigator.vibrate && next % 5 === 0) navigator.vibrate(4);
    }
  };

  const transition = dragging ? "none" : `stroke-dashoffset 0.45s ${EASE}, transform 0.45s ${EASE}`;

  return (
    <div className={cn("relative mx-auto aspect-square", className)}>
      <label htmlFor="zf-minutes" className="sr-only">
        Zeit in Minuten
      </label>
      <input
        id="zf-minutes"
        type="range"
        min={1}
        max={60}
        value={minutes}
        onChange={(event) => onChange(Number(event.target.value))}
        className="peer sr-only"
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 cursor-grab touch-none select-none rounded-full active:cursor-grabbing peer-focus-visible:ring-2 peer-focus-visible:ring-[#FF8A5B]"
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          setDragging(true);
          fromPointer(event);
        }}
        onPointerMove={(event) => dragging && fromPointer(event)}
        onPointerUp={() => setDragging(false)}
        onPointerCancel={() => setDragging(false)}
      >
        <div className="zf-glow absolute inset-[16%] rounded-full bg-[#FF8A5B] opacity-40 blur-[48px] lg:blur-[70px]" />
        <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="absolute inset-0 size-full">
          {ticks.map((tick) => (
            <line
              key={tick.i}
              x1={tick.x1}
              y1={tick.y1}
              x2={tick.x2}
              y2={tick.y2}
              strokeWidth={tick.big ? 2.5 : 1.5}
              strokeLinecap="round"
              stroke={tick.i < minutes ? (tick.big ? "#FF8A5B" : "#FF8A5B99") : tick.big ? "#3A3A44" : "#24242C"}
              style={{ transition: "stroke 0.25s" }}
            />
          ))}
          <circle cx={C} cy={C} r={R} fill="#0B0B0E" stroke="#1C1C22" strokeWidth={14} />
          <circle
            cx={C}
            cy={C}
            r={R}
            fill="none"
            stroke="#FF8A5B"
            strokeWidth={14}
            strokeLinecap="round"
            strokeDasharray={CIRCUMFERENCE}
            strokeDashoffset={CIRCUMFERENCE * (1 - minutes / 60)}
            transform={`rotate(-90 ${C} ${C})`}
            style={{ transition }}
          />
          <g
            style={{
              transform: `rotate(${(minutes / 60) * 360}deg)`,
              transformOrigin: `${C}px ${C}px`,
              transition,
            }}
          >
            <circle cx={C} cy={C - R} r={17} fill="#FFFFFF" />
            <circle cx={C} cy={C - R} r={6} fill="#FF8A5B" />
          </g>
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-[family-name:var(--font-zf-display)] text-[92px] leading-none font-bold tracking-[-4px] tabular-nums lg:text-[136px] lg:tracking-[-6px]">
            {minutes}
          </span>
          <span className="mt-1.5 text-sm text-zinc-400 lg:text-base">Minuten</span>
        </div>
      </div>
    </div>
  );
}
