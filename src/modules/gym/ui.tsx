"use client";

import { ChevronLeftIcon, XIcon } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { ViewLink as Link } from "@/lib/query/view-link";
import { cn } from "@/lib/utils";
import { colorOf, type Member } from "./data";

export const PATH = "/m/gym";

export function Avatar({ member, className }: { member: Member; className?: string }) {
  const color = colorOf(member.color);
  return (
    <span
      aria-hidden="true"
      className={cn("flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-bold", className)}
      style={{ backgroundColor: color.hex, color: color.on }}
    >
      {member.name.slice(0, 1).toUpperCase()}
    </span>
  );
}

export function Panel({ title, aside, children, className }: { title?: string; aside?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("space-y-3 rounded-2xl border bg-card p-4", className)}>
      {title && (
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold">{title}</h2>
          {aside}
        </div>
      )}
      {children}
    </section>
  );
}

// A sub page: back to the chat, a title.
export function SubHeader({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2">
      <Link
        href={PATH}
        aria-label="Zurück zum Chat"
        className="-ml-2 flex size-11 items-center justify-center rounded-xl text-muted-foreground hover:bg-muted hover:text-foreground"
      >
        <ChevronLeftIcon className="size-6" />
      </Link>
      <h2 className="flex-1 text-xl font-bold">{title}</h2>
      {children}
    </div>
  );
}

export function Switch({
  checked,
  onChange,
  label,
  description,
  disabled,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="flex min-h-11 w-full cursor-pointer items-center gap-3 text-left disabled:cursor-default disabled:opacity-50"
    >
      <span className="min-w-0 flex-1">
        <span className="block font-medium">{label}</span>
        {description && <span className="block text-sm text-muted-foreground">{description}</span>}
      </span>
      <span className={cn("relative h-6 w-11 shrink-0 rounded-full transition-colors", checked ? "bg-brand" : "bg-input")}>
        <span className={cn("absolute top-0.5 size-5 rounded-full bg-white shadow transition-all", checked ? "left-[22px]" : "left-0.5")} />
      </span>
    </button>
  );
}

// A row of buttons where one is chosen.
export function Chips<T extends string | number>({
  options,
  value,
  onChange,
  label,
  className,
}: {
  options: { id: T; label: React.ReactNode; disabled?: boolean }[];
  value: T;
  onChange: (value: T) => void;
  label: string;
  className?: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className={cn("flex flex-wrap gap-2", className)}>
      {options.map((option) => (
        <button
          key={String(option.id)}
          type="button"
          role="radio"
          aria-checked={option.id === value}
          disabled={option.disabled}
          onClick={() => onChange(option.id)}
          className={cn(
            "h-11 cursor-pointer rounded-full border px-4 text-[15px] transition-colors disabled:cursor-default disabled:opacity-40",
            option.id === value ? "border-foreground bg-foreground font-semibold text-background" : "bg-card hover:bg-muted",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

// A sheet that slides up from the bottom on phones and is a centred dialog
// from sm on.
export function BottomSheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <DialogPrimitive.Root open onOpenChange={(open) => !open && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/50 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          className={cn(
            "fixed inset-x-0 bottom-0 z-50 flex max-h-[94dvh] flex-col rounded-t-2xl border-t bg-background shadow-lg",
            "pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)]",
            "data-[state=open]:animate-in data-[state=open]:slide-in-from-bottom data-[state=open]:duration-200",
            "sm:inset-x-auto sm:top-1/2 sm:bottom-auto sm:left-1/2 sm:w-full sm:max-w-md sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl sm:border sm:data-[state=open]:slide-in-from-bottom-0 sm:data-[state=open]:zoom-in-95",
          )}
        >
          <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-border sm:hidden" aria-hidden="true" />
          <div className="flex shrink-0 items-center justify-between px-4 pt-2 pb-1 sm:pt-4">
            <DialogPrimitive.Title className="text-lg font-semibold">{title}</DialogPrimitive.Title>
            <DialogPrimitive.Close className="-mr-2 flex size-10 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-muted">
              <XIcon className="size-5" />
              <span className="sr-only">Schließen</span>
            </DialogPrimitive.Close>
          </div>
          <div className="min-h-0 overflow-y-auto px-4 pt-2 pb-4">{children}</div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
