"use client";

import { XIcon } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { PIN_SPOTS } from "./data";

// Small building blocks for the Kegelkasse, built for the phone first: every
// tap answers at once (a short press-down), sizes never depend on the
// content, so nothing jumps while you work.

// A short press-down on anything tappable.
export const press = "transition-[transform,background-color,color,border-color,box-shadow,opacity] duration-150 ease-out active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100";

// The pin picture of a throw as printed on the Wurfschein: a diamond of 9
// circles, filled = down. Sizes in % so it scales with its box.
export function PinDiagram({
  picture,
  className,
  pinClassName,
  onToggle,
  label,
}: {
  picture: boolean[] | null;
  className?: string;
  pinClassName?: string;
  onToggle?: (pin: number) => void;
  label?: string;
}) {
  return (
    <div className={cn("relative aspect-square", className)} role={onToggle ? "group" : "img"} aria-label={label}>
      {PIN_SPOTS.map((spot, pin) => {
        const down = picture?.[pin] ?? false;
        const style = { left: `${50 + spot.col * 17}%`, top: `${50 + (spot.row - 2) * 17}%` };
        const look = cn(
          "absolute size-[19%] -translate-1/2 rounded-full border-[1.5px] transition-colors duration-150",
          picture === null ? "border-dashed border-muted-foreground/60" : "border-foreground",
          down ? "bg-foreground" : "bg-background",
          pinClassName,
        );
        return onToggle ? (
          <button
            key={pin}
            type="button"
            style={style}
            aria-pressed={down}
            aria-label={`Kegel ${pin + 1}: ${down ? "gefallen" : "steht"}`}
            onClick={() => onToggle(pin)}
            className={cn(look, "cursor-pointer active:scale-90 after:absolute after:-inset-2 after:content-['']")}
          />
        ) : (
          <span key={pin} style={style} className={look} />
        );
      })}
    </div>
  );
}

// A sheet that slides up from the bottom on a phone and sits in the middle
// from sm on. It rides above the on-screen keyboard, so its inputs stay
// visible while typing.
export function Sheet({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  className,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
}) {
  const keyboard = useKeyboardInset(open);
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/40 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <DialogPrimitive.Content
          style={{ "--kb": `${keyboard}px` } as React.CSSProperties}
          className={cn(
            "fixed inset-x-0 bottom-[var(--kb)] z-50 flex max-h-[calc(100dvh-var(--kb)-2rem)] flex-col rounded-t-2xl border-t bg-background shadow-xl outline-none",
            "duration-200 ease-out data-[state=open]:animate-in data-[state=open]:slide-in-from-bottom data-[state=closed]:animate-out data-[state=closed]:slide-out-to-bottom",
            "sm:inset-x-auto sm:bottom-auto sm:top-1/2 sm:left-1/2 sm:w-full sm:max-w-md sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl sm:border",
            "sm:data-[state=open]:slide-in-from-bottom-4 sm:data-[state=open]:fade-in-0 sm:data-[state=closed]:fade-out-0 sm:data-[state=closed]:slide-out-to-bottom-4",
            className,
          )}
        >
          <div className="flex shrink-0 items-start gap-3 px-4 pt-2 pb-3 sm:px-5 sm:pt-5">
            <span aria-hidden className="absolute top-2 left-1/2 h-1.5 w-10 -translate-x-1/2 rounded-full bg-muted-foreground/30 sm:hidden" />
            <div className="min-w-0 flex-1 pt-4 sm:pt-0">
              <DialogPrimitive.Title className="text-lg leading-tight font-semibold">{title}</DialogPrimitive.Title>
              {description ? (
                <DialogPrimitive.Description className="mt-0.5 text-sm text-muted-foreground">{description}</DialogPrimitive.Description>
              ) : (
                <DialogPrimitive.Description className="sr-only">{typeof title === "string" ? title : "Details"}</DialogPrimitive.Description>
              )}
            </div>
            <DialogPrimitive.Close
              className={cn("mt-3 -mr-2 flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-muted sm:mt-0", press)}
              aria-label="Schließen"
            >
              <XIcon className="size-5" />
            </DialogPrimitive.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4 sm:px-5">{children}</div>
          {footer && (
            <div className="shrink-0 border-t px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5 sm:pb-5">{footer}</div>
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

// How much of the layout viewport the on-screen keyboard covers (0 without
// one), from the visual viewport.
function useKeyboardInset(active: boolean) {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!active || !viewport) return;
    const update = () => setInset(Math.max(0, Math.round(window.innerHeight - viewport.height - viewport.offsetTop)));
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
      setInset(0);
    };
  }, [active]);
  return inset;
}

// On/off with a sliding knob; the whole row is the target.
export function Switch({
  checked,
  onChange,
  label,
  hint,
  className,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: React.ReactNode;
  hint?: React.ReactNode;
  className?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={cn("flex min-h-12 w-full cursor-pointer items-center justify-between gap-3 px-3 text-left active:bg-muted/60", press, "active:scale-100", className)}
    >
      <span className="min-w-0">
        <span className="block text-[15px]">{label}</span>
        {hint && <span className="block text-xs text-muted-foreground">{hint}</span>}
      </span>
      <Knob on={checked} />
    </button>
  );
}

export function Knob({ on, tone = "dark" }: { on: boolean; tone?: "dark" | "blue" }) {
  return (
    <span
      aria-hidden
      className={cn(
        "relative h-7 w-12 shrink-0 rounded-full transition-colors duration-200",
        on ? (tone === "blue" ? "bg-sky-800" : "bg-foreground") : "bg-muted-foreground/30",
      )}
    >
      <span
        className={cn(
          "absolute top-0.5 left-0.5 size-6 rounded-full bg-background shadow-sm transition-transform duration-200 ease-out motion-reduce:transition-none",
          on && "translate-x-5",
        )}
      />
    </span>
  );
}

// A row of equal options; the chosen one is lifted.
export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  label,
  className,
  size = "md",
}: {
  value: T | null;
  options: { value: T; label: React.ReactNode; tone?: "dark" | "blue" }[];
  onChange: (value: T) => void;
  label: string;
  className?: string;
  size?: "sm" | "md";
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn("grid rounded-lg bg-muted p-0.5", className)}
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={String(option.value)}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(option.value)}
            className={cn(
              "cursor-pointer truncate rounded-md px-2 font-medium",
              size === "sm" ? "h-8 text-xs" : "h-10 text-sm",
              press,
              active
                ? option.tone === "blue"
                  ? "bg-sky-800 text-white shadow-sm"
                  : option.tone === "dark"
                    ? "bg-foreground text-background shadow-sm"
                    : "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

// − value +, with a field to type into; fixed width, so nothing shifts.
export function Stepper({
  label,
  value,
  onChange,
  max = 99,
  className,
}: {
  label: string;
  value: number | null;
  onChange: (value: number | null) => void;
  max?: number;
  className?: string;
}) {
  const set = (next: number) => onChange(Math.max(0, Math.min(max, next)));
  return (
    <label className={cn("flex flex-col gap-1 text-xs text-muted-foreground", className)}>
      {label}
      <span className="grid h-11 grid-cols-[2.75rem_minmax(0,1fr)_2.75rem] overflow-hidden rounded-lg border bg-background">
        <button
          type="button"
          aria-label={`${label} weniger`}
          onClick={(event) => {
            event.preventDefault();
            set((value ?? 0) - 1);
          }}
          className={cn("cursor-pointer border-r bg-muted/40 text-xl text-foreground active:bg-muted", press, "active:scale-100")}
        >
          −
        </button>
        <input
          inputMode="numeric"
          enterKeyHint="done"
          value={value ?? ""}
          onFocus={(event) => event.target.select()}
          onChange={(event) => {
            const digits = event.target.value.replace(/\D/g, "");
            onChange(digits === "" ? null : Math.min(max, Number(digits)));
          }}
          className="w-full min-w-0 bg-transparent text-center text-[17px] font-semibold text-foreground tabular-nums outline-none focus:bg-muted/30"
        />
        <button
          type="button"
          aria-label={`${label} mehr`}
          onClick={(event) => {
            event.preventDefault();
            set((value ?? 0) + 1);
          }}
          className={cn("cursor-pointer border-l bg-muted/40 text-xl text-foreground active:bg-muted", press, "active:scale-100")}
        >
          +
        </button>
      </span>
    </label>
  );
}
