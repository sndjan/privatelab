"use client";

import { useQueryClient } from "@tanstack/react-query";
import { CheckIcon, LockIcon, MonitorIcon, PlusIcon, RefreshCwIcon, SmartphoneIcon, TabletIcon, Trash2Icon } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { dataQuery } from "@/lib/query/data";
import { cn } from "@/lib/utils";
import type { ZeitfensterState } from "./loaders";
import { Avatar, GROUP_COLORS } from "./overview";
import { cancelPending, createPreset, deletePreset, saveRules, setPro } from "./pro-actions";
import {
  clockTime,
  DAY_NAMES,
  DELAY_H,
  daysLabel,
  minuteLabel,
  spanLabel,
  startOfDay,
  usedOn,
  weekday,
  type Availability,
  type LockMode,
  type Rules,
} from "./rules";

const display = "font-[family-name:var(--font-zf-display)]";
const card = "rounded-[20px] border border-[#1F1F26] bg-[#111116] p-4 lg:p-5";
const cardTitle = cn(display, "text-[17px] font-semibold");
const hint = "text-xs text-zinc-500";
const DAY_MS = 24 * 3600 * 1000;

const chip = (on: boolean) =>
  cn(
    "flex h-9 items-center justify-center rounded-full border text-[13px] font-semibold transition-colors",
    on ? "border-[#FF8A5B] bg-[#FF8A5B] text-[#1A0E08]" : "border-[#2A2A32] text-zinc-400 hover:bg-[#17171C]",
  );

export function ProBadge({ className }: { className?: string }) {
  return (
    <span className={cn("rounded-md bg-[#FF8A5B] px-1.5 py-0.5 text-[10px] font-bold tracking-[0.6px] text-[#1A0E08]", className)}>
      PRO
    </span>
  );
}

// --- PIN prompt -------------------------------------------------------------
// requestPin() opens a small dialog and resolves with the PIN, or null.

type PinRequest = { title: string; resolve: (pin: string | null) => void } | null;
let pinRequest: PinRequest = null;
const pinListeners = new Set<() => void>();
const setPinRequest = (next: PinRequest) => {
  pinRequest = next;
  pinListeners.forEach((listener) => listener());
};

export function requestPin(title = "PIN eingeben"): Promise<string | null> {
  return new Promise((resolve) => setPinRequest({ title, resolve }));
}

export function PinDialogHost() {
  const request = useSyncExternalStore(
    (listener) => {
      pinListeners.add(listener);
      return () => pinListeners.delete(listener);
    },
    () => pinRequest,
    () => null,
  );
  const [pin, setPin] = useState("");
  if (!request) return null;
  const close = (value: string | null) => {
    request.resolve(value);
    setPin("");
    setPinRequest(null);
  };
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-6"
      role="dialog"
      aria-modal="true"
      aria-label={request.title}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (pin.length === 4) close(pin);
        }}
        className="zf-in flex w-full max-w-xs flex-col gap-4 rounded-3xl border border-[#2A2A32] bg-[#111116] p-6 text-center"
      >
        <LockIcon className="mx-auto size-7 text-[#FF8A5B]" aria-hidden="true" />
        <span className={cn(display, "text-xl font-semibold")}>{request.title}</span>
        <input
          autoFocus
          inputMode="numeric"
          autoComplete="off"
          value={pin}
          onChange={(event) => setPin(event.target.value.replace(/\D/g, "").slice(0, 4))}
          aria-label="PIN"
          className="h-14 rounded-2xl border border-[#2A2A32] bg-[#0A0A0C] text-center text-2xl font-bold tracking-[0.6em] outline-none focus:border-[#FF8A5B]"
        />
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => close(null)}
            className="h-11 flex-1 rounded-full border border-[#2A2A32] text-sm font-medium text-zinc-300"
          >
            Abbrechen
          </button>
          <button
            type="submit"
            disabled={pin.length !== 4}
            className="h-11 flex-1 rounded-full bg-[#FF8A5B] text-sm font-semibold text-[#1A0E08] disabled:opacity-50"
          >
            OK
          </button>
        </div>
      </form>
    </div>
  );
}

// With a PIN lock: asks for it first. Returns undefined without a lock, null when cancelled.
export async function pinFor(rules: Rules): Promise<string | undefined | null> {
  if (rules.lockMode !== "pin") return undefined;
  return requestPin("Einstellungen sind gesperrt");
}

// --- The Pro switch ---------------------------------------------------------

export function useSetPro() {
  const queryClient = useQueryClient();
  return (pro: boolean) => {
    queryClient.setQueryData(dataQuery("zeitfenster", "state").queryKey, (old) =>
      old ? { ...old, settings: { ...old.settings, pro } } : old,
    );
    setPro(pro)
      .catch(() => toast.error("Speichern hat nicht geklappt."))
      .finally(() => void queryClient.invalidateQueries({ queryKey: ["zeitfenster"] }));
  };
}

// For now at the very top of the page: switches between Free and Pro.
export function ProBar({ pro }: { pro: boolean }) {
  const set = useSetPro();
  return (
    <div className="flex h-9 flex-none items-center justify-center gap-3 border-b border-[#16161B] bg-[#0E0E12] text-xs text-zinc-400">
      <span className={cn(!pro && "font-semibold text-zinc-100")}>Free</span>
      <button
        type="button"
        role="switch"
        aria-checked={pro}
        aria-label="Pro"
        onClick={() => set(!pro)}
        className={cn("flex h-[22px] w-10 items-center rounded-full p-0.5 transition-colors", pro ? "bg-[#FF8A5B]" : "bg-[#2A2A32]")}
      >
        <span className={cn("size-[18px] rounded-full bg-white transition-transform", pro && "translate-x-[18px]")} />
      </button>
      <span className={cn("flex items-center gap-1.5", pro && "font-semibold text-zinc-100")}>
        Pro <ProBadge />
      </span>
    </div>
  );
}

// In Free, where a Pro feature would be.
export function ProTeaser({ title, points }: { title: string; points: string[] }) {
  const set = useSetPro();
  return (
    <div className={cn(card, "flex flex-col gap-3 border-[#FF8A5B44] bg-gradient-to-br from-[#24140E] to-[#111116]")}>
      <div className="flex items-center gap-2">
        <ProBadge />
        <span className={cardTitle}>{title}</span>
      </div>
      <ul className="flex flex-col gap-1.5 text-[13px] text-zinc-300">
        {points.map((point) => (
          <li key={point} className="flex items-center gap-2">
            <CheckIcon className="size-4 flex-none text-[#FF8A5B]" strokeWidth={2.6} aria-hidden="true" />
            {point}
          </li>
        ))}
      </ul>
      <button type="button" onClick={() => set(true)} className="mt-1 h-11 rounded-full bg-[#FF8A5B] text-sm font-semibold text-[#1A0E08]">
        Pro einschalten
      </button>
    </div>
  );
}

// --- Locked start screen ----------------------------------------------------

const BLOCK_TEXT = {
  cooldown: { over: "Pause noch", title: "Kurz durchatmen", color: "#7DD3FC" },
  window: { over: "Erlaubt ab", title: "Noch nicht", color: "#A1A1AA" },
  days: { over: "Erlaubt ab", title: "Heute nicht", color: "#A1A1AA" },
  limit: { over: "Heute", title: "Für heute ist Schluss", color: "#FF8A5B" },
} as const;

export function LockedView({
  availability,
  rules,
  now,
}: {
  availability: Extract<Availability, { ok: false }>;
  rules: Rules;
  now: number;
}) {
  const { block, usedS } = availability;
  const text = BLOCK_TEXT[block.reason];
  const left = block.until ? Math.max(0, block.until - now) : 0;
  let big: string;
  let under: string;
  let ring: number;
  let body: string;
  if (block.reason === "limit") {
    big = `${Math.round(usedS / 60)}/${rules.dailyLimitMin}`;
    under = "Minuten geschaut";
    ring = 1;
    body = `Dein Tageslimit ist voll. Morgen hast du wieder ${rules.dailyLimitMin} Minuten.`;
  } else if (block.reason === "cooldown") {
    const total = rules.cooldownMin * 60 * 1000;
    big =
      left >= 3600 * 1000
        ? `${Math.floor(left / 3600000)}:${String(Math.floor((left % 3600000) / 60000)).padStart(2, "0")}`
        : `${Math.ceil(left / 60000)}`;
    under = left >= 3600 * 1000 ? "Stunden" : "Minuten";
    ring = total ? 1 - left / total : 0;
    body = `Nach deiner letzten Session gilt eine Pause von ${spanLabel(rules.cooldownMin * 60)}.${block.until ? ` Um ${clockTime(block.until)} geht es wieder.` : ""}`;
  } else {
    big = block.until ? clockTime(block.until) : "–";
    under = block.until && startOfDay(block.until) !== startOfDay(now) ? DAY_NAMES[weekday(block.until)] : "heute";
    ring = 0;
    const window = rules.from !== null && rules.to !== null ? ` von ${minuteLabel(rules.from)} bis ${minuteLabel(rules.to)} Uhr` : "";
    body = `Erlaubt ist ${daysLabel(rules.days)}${window}. Bis dahin bleibt YouTube zu.`;
  }
  const r = 98;
  const length = 2 * Math.PI * r;
  return (
    <div className="zf-in flex flex-col items-center px-6 text-center">
      <div className="relative size-[230px] lg:size-[300px]">
        <svg viewBox="0 0 230 230" className="size-full" aria-hidden="true">
          <circle cx="115" cy="115" r={r} fill="none" stroke="#1F1F26" strokeWidth="12" />
          <circle
            cx="115"
            cy="115"
            r={r}
            fill="none"
            stroke={text.color}
            strokeWidth="12"
            strokeLinecap="round"
            strokeDasharray={length}
            strokeDashoffset={length * (1 - Math.min(1, Math.max(0, ring)))}
            transform="rotate(-90 115 115)"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1">
          <span className="text-xs font-semibold tracking-[0.6px] text-zinc-500 uppercase">{text.over}</span>
          <span className={cn(display, "text-5xl font-bold tracking-[-2px] tabular-nums lg:text-6xl")}>{big}</span>
          <span className="text-[13px] text-zinc-400">{under}</span>
        </div>
      </div>
      <h2 className={cn(display, "mt-7 text-2xl font-semibold lg:text-3xl")}>{text.title}</h2>
      <p className="mt-2 max-w-xs text-sm leading-relaxed text-zinc-400 lg:max-w-sm lg:text-base">{body}</p>
    </div>
  );
}

// --- Presets on the start screen --------------------------------------------

export function PresetCards({
  data,
  selected,
  onPick,
  onNew,
}: {
  data: ZeitfensterState;
  selected: string | null;
  onPick: (id: string | null) => void;
  onNew: () => void;
}) {
  const groupName = new Map(data.groups.map((g) => [g.id, g.name]));
  return (
    <div className="zf-strip flex gap-2.5 overflow-x-auto px-5 pt-1 pb-1 lg:flex-wrap lg:px-0">
      {data.presets.map((preset) => {
        const on = selected === preset.id;
        const groups = preset.groupIds.map((id) => groupName.get(id)).filter(Boolean);
        return (
          <button
            key={preset.id}
            type="button"
            onClick={() => onPick(on ? null : preset.id)}
            aria-pressed={on}
            className={cn(
              "flex w-[136px] flex-none flex-col gap-1 rounded-[18px] border-[1.5px] p-3 text-left transition-colors",
              on ? "border-[#FF8A5B] bg-[#FF8A5B12]" : "border-[#1F1F26] bg-[#111116] hover:bg-[#16161B]",
            )}
          >
            <span className="truncate text-sm font-semibold">{preset.name}</span>
            <span className="truncate text-xs text-zinc-500">
              {preset.minutes} Min · {groups.length ? groups.join(", ") : "Alle"}
            </span>
          </button>
        );
      })}
      <button
        type="button"
        onClick={onNew}
        className="flex w-[72px] flex-none flex-col items-center justify-center gap-0.5 rounded-[18px] border-[1.5px] border-dashed border-[#2A2A32] py-3 text-xs text-zinc-500 hover:text-zinc-300"
      >
        <PlusIcon className="size-5" aria-hidden="true" />
        Neu
      </button>
    </div>
  );
}

// --- Settings: rules --------------------------------------------------------

const COOLDOWNS = [0, 30, 60, 120, 240];
const LOCKS: { mode: LockMode; label: string; text: string }[] = [
  { mode: "off", label: "Aus", text: "Jede Änderung gilt sofort." },
  { mode: "pin", label: "PIN", text: "Änderungen nur mit deinem 4-stelligen PIN. Gut, wenn jemand anderes ihn verwaltet." },
  { mode: "delay", label: "Wartezeit", text: `Lockerungen gelten erst nach ${DELAY_H} Stunden. Strenger stellen geht immer sofort.` },
];

export function RulesPanel({ data, now, onChanged }: { data: ZeitfensterState; now: number; onChanged: () => Promise<unknown> }) {
  const saved = data.settings.rules;
  const [draft, setDraft] = useState<Rules>(saved);
  const [busy, setBusy] = useState(false);
  // A new state from the server replaces the draft.
  const key = JSON.stringify(saved);
  const [seen, setSeen] = useState(key);
  if (seen !== key) {
    setSeen(key);
    setDraft(saved);
  }
  const dirty = JSON.stringify(draft) !== key;
  const set = (patch: Partial<Rules>) => setDraft({ ...draft, ...patch });
  const usedS = usedOn(data.sessions, now, now);

  const save = async () => {
    const pin = draft.lockMode === "pin" || saved.lockMode === "pin" ? await pinFor(saved) : undefined;
    if (pin === null) return;
    let newPin: string | undefined;
    if (draft.lockMode === "pin" && saved.lockMode !== "pin") {
      const chosen = await requestPin("Neuen PIN wählen");
      if (!chosen) return;
      newPin = chosen;
    }
    setBusy(true);
    const result = await saveRules(draft, pin ?? undefined, newPin).catch(() => null);
    setBusy(false);
    if (result?.ok) toast.success(result.message);
    else toast.error(result?.message ?? "Das hat nicht geklappt.");
    await onChanged();
  };

  const pending = data.settings.pending;
  const pendingAt = data.settings.pendingAt ? Date.parse(data.settings.pendingAt) : null;
  const pendingParts = [
    pending?.rules ? "Regeln" : null,
    Object.keys(pending?.channels ?? {}).length ? "Mindestlängen" : null,
    Object.keys(pending?.groups ?? {}).length ? "Gruppen-Tage" : null,
  ].filter(Boolean);

  const windowOn = draft.from !== null;
  const minuteInput = (value: number, onChange: (minute: number) => void, label: string) => (
    <input
      type="time"
      aria-label={label}
      value={minuteLabel(value)}
      onChange={(event) => {
        const [h, m] = event.target.value.split(":").map(Number);
        if (Number.isFinite(h) && Number.isFinite(m)) onChange(h * 60 + m);
      }}
      className="h-10 min-w-0 flex-1 rounded-xl border border-[#2A2A32] bg-transparent px-3 text-center text-[15px] font-semibold text-zinc-100 outline-none [color-scheme:dark] focus:border-[#FF8A5B]"
    />
  );

  return (
    <div className="flex flex-col gap-3 lg:grid lg:grid-cols-2 lg:items-start lg:gap-5">
      <div className={cn(card, draft.lockMode !== "off" && "border-[#FF8A5B55]", "lg:col-span-2")}>
        <div className="flex items-center gap-2.5">
          <LockIcon className="size-5 text-[#FF8A5B]" aria-hidden="true" />
          <span className={cardTitle}>Einstellungen sperren</span>
        </div>
        <div className="mt-3.5 grid grid-cols-3 gap-1 rounded-[14px] bg-[#0A0A0C] p-1 lg:max-w-md">
          {LOCKS.map((lock) => (
            <button
              key={lock.mode}
              type="button"
              onClick={() => set({ lockMode: lock.mode })}
              aria-pressed={draft.lockMode === lock.mode}
              className={cn(
                "h-[38px] rounded-[10px] text-[13px] font-semibold transition-colors",
                draft.lockMode === lock.mode ? "bg-[#FF8A5B] text-[#1A0E08]" : "text-zinc-400",
              )}
            >
              {lock.label}
            </button>
          ))}
        </div>
        <p className="mt-3 text-[13px] leading-relaxed text-zinc-400">{LOCKS.find((l) => l.mode === draft.lockMode)?.text}</p>
        {pending && pendingAt && (
          <div className="mt-3 flex items-center gap-2.5 rounded-xl bg-[#FF8A5B14] px-3 py-2.5">
            <span className="zf-pulse size-2 flex-none rounded-full bg-[#FF8A5B]" />
            <span className="min-w-0 flex-1 text-[13px]">
              {pendingParts.join(", ")} warten · aktiv in {spanLabel(Math.max(0, (pendingAt - now) / 1000))}
            </span>
            <button
              type="button"
              onClick={() =>
                cancelPending()
                  .then(onChanged)
                  .catch(() => toast.error("Das hat nicht geklappt."))
              }
              className="flex-none text-xs font-semibold text-[#FF8A5B]"
            >
              Zurücknehmen
            </button>
          </div>
        )}
      </div>

      <div className={card}>
        <div className="flex items-center justify-between gap-3">
          <div className="flex flex-col gap-0.5">
            <span className={cardTitle}>Tageslimit</span>
            <span className={hint}>über alle Sessions zusammen</span>
          </div>
          {draft.dailyLimitMin === null ? (
            <button type="button" onClick={() => set({ dailyLimitMin: 45 })} className={cn(chip(false), "px-4")}>
              Festlegen
            </button>
          ) : (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label="Weniger"
                onClick={() => set({ dailyLimitMin: Math.max(5, draft.dailyLimitMin! - 5) })}
                className="size-9 rounded-full border border-[#2A2A32] text-xl text-zinc-200"
              >
                –
              </button>
              <span className={cn(display, "min-w-16 text-center text-[22px] font-bold")}>
                {draft.dailyLimitMin}
                <span className="font-[family-name:var(--font-zf-body)] text-xs font-medium text-zinc-500"> Min</span>
              </span>
              <button
                type="button"
                aria-label="Mehr"
                onClick={() => set({ dailyLimitMin: Math.min(600, draft.dailyLimitMin! + 5) })}
                className="size-9 rounded-full border border-[#2A2A32] text-xl text-zinc-200"
              >
                +
              </button>
            </div>
          )}
        </div>
        {draft.dailyLimitMin !== null && (
          <>
            <div className="mt-3.5 h-2 overflow-hidden rounded-full bg-[#1F1F26]">
              <div
                className="h-2 rounded-full bg-[#FF8A5B] transition-[width] duration-500"
                style={{ width: `${Math.min(100, (usedS / 60 / draft.dailyLimitMin) * 100)}%` }}
              />
            </div>
            <div className="mt-2 flex justify-between text-xs text-zinc-500">
              <span>Heute {spanLabel(usedS)} geschaut</span>
              <button
                type="button"
                onClick={() => set({ dailyLimitMin: null })}
                className="text-zinc-500 underline-offset-2 hover:underline"
              >
                Kein Limit
              </button>
            </div>
          </>
        )}
      </div>

      <div className={card}>
        <div className="flex flex-col gap-0.5">
          <span className={cardTitle}>Abkühlphase</span>
          <span className={hint}>Pause nach jeder Session, bevor die nächste startet</span>
        </div>
        <div className="mt-3 grid grid-cols-5 gap-1.5">
          {COOLDOWNS.map((minutes) => (
            <button
              key={minutes}
              type="button"
              onClick={() => set({ cooldownMin: minutes })}
              aria-pressed={draft.cooldownMin === minutes}
              className={chip(draft.cooldownMin === minutes)}
            >
              {minutes === 0
                ? "Aus"
                : spanLabel(minutes * 60)
                    .replace(" Min", "m")
                    .replace(" Std", "h")}
            </button>
          ))}
        </div>
      </div>

      <div className={cn(card, "lg:col-span-2")}>
        <span className={cardTitle}>Erlaubte Zeit</span>
        <div className="mt-3 grid grid-cols-7 gap-1.5 lg:max-w-md">
          {DAY_NAMES.map((name, i) => {
            const on = Boolean(draft.days & (1 << i));
            return (
              <button
                key={name}
                type="button"
                onClick={() => set({ days: draft.days ^ (1 << i) })}
                aria-pressed={on}
                className={cn(chip(on), "rounded-[10px]")}
              >
                {name}
              </button>
            );
          })}
        </div>
        <div className="relative mt-4 h-7 rounded-lg bg-[#1F1F26]">
          <div
            className="absolute inset-y-0 rounded-lg bg-[#FF8A5B] transition-all"
            style={{ left: `${((draft.from ?? 0) / 1440) * 100}%`, width: `${(((draft.to ?? 1440) - (draft.from ?? 0)) / 1440) * 100}%` }}
          />
          <div
            className="absolute -inset-y-0.5 w-0.5 rounded bg-zinc-100"
            style={{ left: `${((now - startOfDay(now)) / DAY_MS) * 100}%` }}
          />
        </div>
        <div className="mt-1.5 flex justify-between text-[11px] text-zinc-600">
          <span>0</span>
          <span>6</span>
          <span>12</span>
          <span>18</span>
          <span>24 Uhr</span>
        </div>
        {windowOn ? (
          <div className="mt-3 flex items-center gap-2 lg:max-w-md">
            {minuteInput(draft.from!, (from) => set({ from: Math.min(from, (draft.to ?? 1440) - 15) }), "Von")}
            <span className="text-zinc-500">bis</span>
            {minuteInput(draft.to! === 1440 ? 1439 : draft.to!, (to) => set({ to: Math.max(to, (draft.from ?? 0) + 15) }), "Bis")}
            <button type="button" onClick={() => set({ from: null, to: null })} className="px-2 text-xs text-zinc-500 hover:text-zinc-300">
              Ganztags
            </button>
          </div>
        ) : (
          <button type="button" onClick={() => set({ from: 18 * 60, to: 21 * 60 })} className={cn(chip(false), "mt-3 px-4")}>
            Uhrzeit festlegen
          </button>
        )}
      </div>

      <div className="sticky bottom-4 z-10 flex gap-2 lg:col-span-2 lg:justify-end">
        {dirty && (
          <>
            <button
              type="button"
              onClick={() => setDraft(saved)}
              className="h-12 flex-1 rounded-full border border-[#2A2A32] bg-[#0A0A0C] text-sm font-medium text-zinc-300 lg:flex-none lg:px-6"
            >
              Verwerfen
            </button>
            <button
              type="button"
              onClick={save}
              disabled={busy}
              className="h-12 flex-[2] rounded-full bg-[#FF8A5B] text-sm font-semibold text-[#1A0E08] shadow-[0_12px_34px_#FF8A5B44] disabled:opacity-60 lg:flex-none lg:px-8"
            >
              Speichern
            </button>
          </>
        )}
      </div>
    </div>
  );
}

// --- Settings: presets ------------------------------------------------------

export function PresetsPanel({ data, onChanged }: { data: ZeitfensterState; onChanged: () => Promise<unknown> }) {
  const [name, setName] = useState("");
  const [minutes, setMinutes] = useState(20);
  const [groups, setGroups] = useState<string[]>([]);
  const groupName = new Map(data.groups.map((g) => [g.id, g.name]));

  const add = async (event: React.FormEvent) => {
    event.preventDefault();
    const result = await createPreset(name, minutes, groups).catch(() => null);
    if (!result?.ok) return toast.error(result?.message ?? "Das hat nicht geklappt.");
    toast.success(result.message);
    setName("");
    setGroups([]);
    await onChanged();
  };

  return (
    <div className="flex flex-col gap-3 lg:grid lg:grid-cols-2 lg:items-start lg:gap-5">
      <form onSubmit={add} className={cn(card, "flex flex-col gap-3.5")}>
        <span className={cardTitle}>Neues Preset</span>
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={40}
          placeholder="z. B. Mittagspause"
          aria-label="Name"
          className="h-11 rounded-full border border-[#2A2A32] bg-[#0A0A0C] px-4 text-sm outline-none placeholder:text-zinc-600 focus:border-[#FF8A5B]"
        />
        <div className="flex items-center justify-between">
          <span className="text-sm text-zinc-300">Dauer</span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Weniger"
              onClick={() => setMinutes(Math.max(5, minutes - 5))}
              className="size-9 rounded-full border border-[#2A2A32] text-xl"
            >
              –
            </button>
            <span className={cn(display, "min-w-16 text-center text-xl font-bold")}>{minutes} Min</span>
            <button
              type="button"
              aria-label="Mehr"
              onClick={() => setMinutes(Math.min(60, minutes + 5))}
              className="size-9 rounded-full border border-[#2A2A32] text-xl"
            >
              +
            </button>
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <span className="text-sm text-zinc-300">Gruppen</span>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setGroups([])}
              aria-pressed={groups.length === 0}
              className={cn(chip(groups.length === 0), "px-3.5")}
            >
              Alle
            </button>
            {data.groups.map((group) => {
              const on = groups.includes(group.id);
              return (
                <button
                  key={group.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setGroups(on ? groups.filter((id) => id !== group.id) : [...groups, group.id])}
                  className={cn(chip(on), "px-3.5")}
                >
                  {group.name}
                </button>
              );
            })}
          </div>
        </div>
        <button type="submit" className="h-11 rounded-full bg-[#FF8A5B] text-sm font-semibold text-[#1A0E08]">
          Speichern
        </button>
      </form>

      <div className="flex flex-col gap-2">
        {data.presets.length === 0 && (
          <p className="px-1 py-4 text-sm text-zinc-500">Noch keine Presets. Sie erscheinen auf dem Startscreen über dem Ring.</p>
        )}
        {data.presets.map((preset) => (
          <div key={preset.id} className="flex items-center gap-3 rounded-2xl border border-[#1F1F26] bg-[#131318] py-2.5 pr-1.5 pl-4">
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-[15px] font-semibold">{preset.name}</span>
              <span className="truncate text-xs text-zinc-500">
                {preset.minutes} Min ·{" "}
                {preset.groupIds.length ? preset.groupIds.map((id) => groupName.get(id) ?? "?").join(", ") : "Alle Gruppen"}
              </span>
            </div>
            <button
              type="button"
              aria-label={`${preset.name} löschen`}
              onClick={() =>
                deletePreset(preset.id)
                  .then(onChanged)
                  .catch(() => toast.error("Das hat nicht geklappt."))
              }
              className="flex size-10 items-center justify-center rounded-full text-zinc-600 hover:text-red-300"
            >
              <Trash2Icon className="size-4" aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

// --- Settings: account & sync -----------------------------------------------

export function AccountPanel({ data, now, onChanged }: { data: ZeitfensterState; now: number; onChanged: () => Promise<unknown> }) {
  const setProState = useSetPro();
  const [spin, setSpin] = useState(0);
  const pro = data.settings.pro;
  // Devices: the last session of each.
  const devices = new Map<string, number>();
  for (const s of data.sessions) {
    const at = Date.parse(s.startedAt);
    if (s.device && (devices.get(s.device) ?? 0) < at) devices.set(s.device, at);
  }
  const deviceIcon = (label: string) => (/Android|iPhone/.test(label) ? SmartphoneIcon : /iPad/.test(label) ? TabletIcon : MonitorIcon);

  return (
    <div className="flex flex-col gap-3 lg:grid lg:grid-cols-2 lg:items-start lg:gap-5">
      <div className={cn(card, pro && "border-[#FF8A5B55] bg-gradient-to-br from-[#24140E] to-[#111116]")}>
        <div className="flex items-center gap-2.5">
          <span className={cn(display, "text-lg font-bold")}>TimeYourTube {pro ? "Pro" : "Free"}</span>
          {pro && <ProBadge />}
        </div>
        <div className="mt-3 flex items-baseline gap-1.5">
          <span className={cn(display, "text-3xl font-bold whitespace-nowrap")}>{pro ? "2,49 €" : "0 €"}</span>
          <span className="text-[13px] text-zinc-400">/ Monat {pro && "· Vorschau, noch ohne Bezahlung"}</span>
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {["Regeln & Lock", "Tageslimit", "Presets", "Statistik", "Unbegrenzt Kanäle", "Favoriten"].map((perk) => (
            <span
              key={perk}
              className={cn(
                "rounded-full px-2.5 py-1 text-xs font-semibold",
                pro ? "bg-[#FF8A5B1F] text-[#FFB08F]" : "bg-[#1F1F26] text-zinc-500",
              )}
            >
              {perk}
            </span>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setProState(!pro)}
          className={cn(
            "mt-4 h-11 w-full rounded-full text-sm font-semibold",
            pro ? "border border-[#2A2A32] text-zinc-300" : "bg-[#FF8A5B] text-[#1A0E08]",
          )}
        >
          {pro ? "Zurück zu Free" : "Pro einschalten"}
        </button>
      </div>

      <div className={card}>
        <div className="flex items-center justify-between pb-2">
          <span className={cardTitle}>Geräte</span>
          <button
            type="button"
            onClick={() => {
              setSpin(spin + 1);
              void onChanged();
            }}
            className="flex h-8 items-center gap-1.5 rounded-full border border-[#2A2A32] px-3 text-xs font-semibold text-zinc-300"
          >
            <RefreshCwIcon
              className="size-3.5 transition-transform duration-700"
              style={{ transform: `rotate(${spin * 360}deg)` }}
              aria-hidden="true"
            />
            Jetzt syncen
          </button>
        </div>
        {devices.size === 0 && <p className="py-3 text-[13px] text-zinc-500">Erscheint nach deiner ersten Session.</p>}
        {[...devices.entries()]
          .sort((a, b) => b[1] - a[1])
          .map(([label, at]) => {
            const Icon = deviceIcon(label);
            const ago = now - at;
            return (
              <div key={label} className="flex items-center gap-3 border-t border-[#1A1A20] py-3">
                <span className="flex size-10 items-center justify-center rounded-xl bg-[#16161B]">
                  <Icon className="size-5 text-zinc-300" aria-hidden="true" />
                </span>
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm font-semibold">{label}</span>
                  <span className="text-xs text-zinc-500">
                    {ago < 3600000
                      ? "gerade aktiv"
                      : ago < DAY_MS
                        ? `vor ${Math.round(ago / 3600000)} Std`
                        : `vor ${Math.round(ago / DAY_MS)} Tagen`}
                  </span>
                </div>
                <span className="size-2 rounded-full bg-[#4ADE80]" />
              </div>
            );
          })}
        <p className="mt-2 text-xs leading-relaxed text-zinc-500">
          Alles liegt in deinem Account: Kanäle, Gruppen, gesehene Videos, Regeln, Presets und die laufende Session. Wer am Handy aufhört,
          sieht am Laptop dieselbe Restzeit.
        </p>
      </div>
    </div>
  );
}

// --- Statistics -------------------------------------------------------------

type DayStat = { day: number; byGroup: Map<string, number>; total: number; usedS: number };

function dayStats(data: ZeitfensterState, from: number, count: number, now: number): DayStat[] {
  return Array.from({ length: count }, (_, i) => {
    const day = from + i * DAY_MS;
    const byGroup = new Map<string, number>();
    let total = 0;
    for (const w of data.watches) {
      const at = Date.parse(w.watchedAt);
      if (at < day || at >= day + DAY_MS) continue;
      const key = w.groupName ?? "Ohne Gruppe";
      byGroup.set(key, (byGroup.get(key) ?? 0) + w.seconds);
      total += w.seconds;
    }
    return { day, byGroup, total, usedS: usedOn(data.sessions, day, now) };
  });
}

// Consecutive days within the daily limit, back from today (today counts
// once it is within the limit so far).
function streaks(data: ZeitfensterState, now: number) {
  const limit = data.settings.rules.dailyLimitMin;
  if (limit === null) return null;
  const first = data.sessions.reduce((min, s) => Math.min(min, Date.parse(s.startedAt)), now);
  const days = dayStats(data, startOfDay(first), Math.round((startOfDay(now) - startOfDay(first)) / DAY_MS) + 1, now);
  let current = 0;
  for (let i = days.length - 1; i >= 0 && days[i].usedS <= limit * 60; i--) current++;
  let best = 0;
  let run = 0;
  for (const d of days) {
    run = d.usedS <= limit * 60 ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return { current, best, days, limit };
}

const groupColor = (data: ZeitfensterState, name: string) => {
  const index = data.groups.findIndex((g) => g.name === name);
  return index < 0 ? "#52525B" : GROUP_COLORS[index % GROUP_COLORS.length];
};

export function StatsScreen({ data, now }: { data: ZeitfensterState; now: number }) {
  const [tab, setTab] = useState<"week" | "month">("week");
  return (
    <div className="flex flex-col gap-3 lg:gap-5">
      <div className="grid w-full grid-cols-2 gap-1 rounded-xl bg-[#131318] p-1 lg:w-80">
        {(["week", "month"] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            aria-pressed={tab === t}
            className={cn("h-9 rounded-[9px] text-[13px] font-semibold", tab === t ? "bg-[#FF8A5B] text-[#1A0E08]" : "text-zinc-400")}
          >
            {t === "week" ? "Woche" : "Monatsrückblick"}
          </button>
        ))}
      </div>
      {tab === "week" ? <Week data={data} now={now} /> : <Month data={data} now={now} />}
    </div>
  );
}

function Week({ data, now }: { data: ZeitfensterState; now: number }) {
  const monday = startOfDay(now) - weekday(now) * DAY_MS;
  const days = dayStats(data, monday, 7, now);
  const before = dayStats(data, monday - 7 * DAY_MS, 7, now);
  const [selected, setSelected] = useState(weekday(now));
  const total = days.reduce((sum, d) => sum + d.total, 0);
  const diff = total - before.reduce((sum, d) => sum + d.total, 0);
  const limit = data.settings.rules.dailyLimitMin;
  const scale = Math.max(limit ? limit * 60 : 0, ...days.map((d) => d.total), 30 * 60);
  const groups = new Map<string, number>();
  for (const d of days) for (const [name, s] of d.byGroup) groups.set(name, (groups.get(name) ?? 0) + s);
  const order = [...data.groups.map((g) => g.name), "Ohne Gruppe"].filter((name) => groups.has(name));
  const streak = streaks(data, now);
  const sel = days[selected];
  const dateLabel = (ms: number) => new Date(ms).toLocaleDateString("de-DE", { day: "numeric", month: "long" });

  return (
    <div className="flex flex-col gap-3 lg:grid lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start lg:gap-5">
      <div className={card}>
        <div className="flex items-baseline justify-between gap-3">
          <div className="flex flex-col">
            <span className="text-xs text-zinc-500">
              {dateLabel(monday)} – {dateLabel(monday + 6 * DAY_MS)}
            </span>
            <span className={cn(display, "text-[34px] font-bold tracking-[-1px]")}>{spanLabel(total)}</span>
          </div>
          {diff !== 0 && (
            <span className={cn("text-xs font-semibold", diff < 0 ? "text-[#4ADE80]" : "text-[#FCA5A5]")}>
              {diff < 0 ? "−" : "+"}
              {spanLabel(Math.abs(diff))} zur Vorwoche
            </span>
          )}
        </div>
        <div className="relative mt-5 flex h-[150px] items-end gap-2.5">
          {limit && (
            <>
              <div
                className="absolute inset-x-0 border-t border-dashed border-[#3A3A44]"
                style={{ bottom: `${((limit * 60) / scale) * 150}px` }}
              />
              <span className="absolute right-0 text-[10px] text-zinc-600" style={{ bottom: `${((limit * 60) / scale) * 150 + 3}px` }}>
                Limit {limit}
              </span>
            </>
          )}
          {days.map((d, i) => (
            <button
              key={d.day}
              type="button"
              onClick={() => setSelected(i)}
              aria-label={`${DAY_NAMES[i]}: ${spanLabel(d.total)}`}
              className="flex h-full flex-1 flex-col-reverse gap-0.5"
              style={{ opacity: i === selected ? 1 : 0.55 }}
            >
              {order.map((name) => {
                const s = d.byGroup.get(name) ?? 0;
                return s ? (
                  <span
                    key={name}
                    className="rounded-[4px]"
                    style={{ height: `${(s / scale) * 150}px`, background: groupColor(data, name) }}
                  />
                ) : null;
              })}
            </button>
          ))}
        </div>
        <div className="mt-1.5 flex gap-2.5">
          {DAY_NAMES.map((name, i) => (
            <span key={name} className={cn("flex-1 text-center text-[11px]", i === selected ? "font-bold text-zinc-100" : "text-zinc-600")}>
              {name}
            </span>
          ))}
        </div>
        <div className="mt-3.5 flex justify-between gap-3 rounded-xl bg-[#0A0A0C] px-3 py-2.5 text-[13px]">
          <span className="text-zinc-400">
            {new Date(sel.day).toLocaleDateString("de-DE", { weekday: "long" })} · {spanLabel(sel.total)}
          </span>
          <span className="truncate">
            {order
              .filter((name) => sel.byGroup.get(name))
              .map((name) => (
                <span key={name} className="ml-2 font-semibold" style={{ color: groupColor(data, name) }}>
                  {spanLabel(sel.byGroup.get(name)!)} {name}
                </span>
              ))}
          </span>
        </div>
      </div>

      <div className="flex flex-col gap-3 lg:gap-5">
        {total > 0 && (
          <div className={cn(card, "flex flex-col gap-2.5")}>
            <div className="flex h-3 gap-0.5 overflow-hidden rounded-full">
              {order.map((name) => (
                <span key={name} style={{ width: `${(groups.get(name)! / total) * 100}%`, background: groupColor(data, name) }} />
              ))}
            </div>
            <div className="flex flex-wrap justify-between gap-2 text-[13px]">
              {order.map((name) => (
                <span key={name} className="flex items-center gap-1.5">
                  <span className="size-2 rounded-full" style={{ background: groupColor(data, name) }} />
                  {name} <b>{Math.round((groups.get(name)! / total) * 100)} %</b>
                </span>
              ))}
            </div>
          </div>
        )}
        <div className={cn(card, "border-[#FF8A5B44] bg-gradient-to-br from-[#1A1210] to-[#111116]")}>
          {streak ? (
            <>
              <div className="flex items-center gap-3.5">
                <svg viewBox="0 0 24 24" className="size-10 flex-none" aria-hidden="true">
                  <path d="M12 2c1 4 5 5.5 5 10a5 5 0 0 1-10 0c0-2 1-3.5 2-4.5 0 2 1 3 2 3 0-3-1-5 1-8.5z" fill="#FF8A5B" />
                </svg>
                <div className="flex flex-col">
                  <span className={cn(display, "text-[22px] font-bold")}>
                    {streak.current} {streak.current === 1 ? "Tag" : "Tage"} im Limit
                  </span>
                  <span className="text-xs text-zinc-400">Rekord: {streak.best} Tage</span>
                </div>
              </div>
              <div className="mt-3.5 grid grid-cols-7 gap-1.5">
                {days.map((d, i) => {
                  const future = d.day > now;
                  const ok = !future && d.usedS <= streak.limit * 60;
                  return (
                    <span
                      key={d.day}
                      className={cn(
                        "flex h-[30px] items-center justify-center rounded-lg border text-[11px] font-semibold",
                        future
                          ? "border-[#1F1F26] text-zinc-700"
                          : ok
                            ? "border-[#FF8A5B] bg-[#FF8A5B] text-[#1A0E08]"
                            : "border-[#7A2E3B] text-zinc-500",
                      )}
                    >
                      {DAY_NAMES[i]}
                    </span>
                  );
                })}
              </div>
            </>
          ) : (
            <p className="text-[13px] leading-relaxed text-zinc-400">
              Leg in den Regeln ein Tageslimit fest, dann zählt hier deine Serie: Tage am Stück im Limit.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function Month({ data, now }: { data: ZeitfensterState; now: number }) {
  const [slide, setSlide] = useState(0);
  // The month so far; compared with the same days of the month before.
  const d = new Date(now);
  const start = new Date(d.getFullYear(), d.getMonth(), 1).getTime();
  const prevStart = new Date(d.getFullYear(), d.getMonth() - 1, 1).getTime();
  const dayCount = Math.round((startOfDay(now) - start) / DAY_MS) + 1;
  const watches = data.watches.filter((w) => Date.parse(w.watchedAt) >= start);
  const total = watches.reduce((sum, w) => sum + w.seconds, 0);
  const prev = data.watches
    .filter((w) => {
      const at = Date.parse(w.watchedAt);
      return at >= prevStart && at < prevStart + dayCount * DAY_MS && at < start;
    })
    .reduce((sum, w) => sum + w.seconds, 0);
  const sessions = data.sessions.filter((s) => Date.parse(s.startedAt) >= start);
  const byChannel = new Map<string, { title: string; seconds: number; id: string | null }>();
  for (const w of watches) {
    const key = w.channelId ?? w.channelTitle;
    const entry = byChannel.get(key) ?? { title: w.channelTitle || "Eigene Links", seconds: 0, id: w.channelId };
    entry.seconds += w.seconds;
    byChannel.set(key, entry);
  }
  const top = [...byChannel.values()].sort((a, b) => b.seconds - a.seconds).slice(0, 3);
  const streak = streaks(data, now);
  const inLimit = streak ? streak.days.filter((day) => day.day >= start && day.usedS <= streak.limit * 60).length : null;
  const month = d.toLocaleDateString("de-DE", { month: "long" });
  const channels = new Map(data.channels.map((c) => [c.id, c]));

  const slides = [
    {
      kicker: "Geschaut",
      big: spanLabel(total),
      text: sessions.length
        ? `Verteilt auf ${sessions.length} ${sessions.length === 1 ? "Session" : "Sessions"}. Im Schnitt ${spanLabel(total / sessions.length)}.`
        : "Noch keine Session in diesem Monat.",
    },
    {
      kicker: prev >= total ? "Gespart" : "Mehr als zuletzt",
      big: spanLabel(Math.abs(prev - total)),
      text:
        prev >= total
          ? `So viel weniger als in den ersten ${dayCount} Tagen des Vormonats.`
          : `So viel mehr als in den ersten ${dayCount} Tagen des Vormonats.`,
    },
    {
      kicker: "Lieblingskanäle",
      big: top.length ? `Top ${top.length}` : "–",
      text: top.length ? `Wer dich im ${month} am meisten begleitet hat:` : "Schau ein paar Videos, dann steht hier deine Top 3.",
      list: true,
    },
    {
      kicker: "Durchgehalten",
      big: inLimit === null ? "–" : `${inLimit} von ${dayCount}`,
      text:
        inLimit === null
          ? "Mit einem Tageslimit zählt hier, an wie vielen Tagen du drin geblieben bist."
          : `Tagen im Limit geblieben. Längste Serie: ${streak!.best} Tage.`,
    },
  ];
  const s = slides[slide];

  // The slides move on by themselves, like a story.
  useEffect(() => {
    const timer = setTimeout(() => setSlide((i) => (i + 1) % slides.length), 6000);
    return () => clearTimeout(timer);
  }, [slide, slides.length]);

  return (
    <div className="flex min-h-[560px] flex-col overflow-hidden rounded-[24px] border border-[#1F1F26] bg-[radial-gradient(120%_60%_at_50%_0%,#3B1D12_0%,#0A0A0C_65%)] p-5 lg:mx-auto lg:w-[420px]">
      <div className="flex gap-1">
        {slides.map((_, i) => (
          <span key={i} className={cn("h-[3px] flex-1 rounded-full transition-colors", i <= slide ? "bg-[#FF8A5B]" : "bg-[#3A3A44]")} />
        ))}
      </div>
      <span className="mt-4 text-[13px] text-zinc-300">Dein {month}</span>
      <div key={slide} className="zf-in flex flex-1 flex-col justify-center gap-2.5">
        <span className="text-[13px] font-semibold tracking-[0.6px] text-[#FF8A5B] uppercase">{s.kicker}</span>
        <span className={cn(display, "text-[52px] leading-none font-bold tracking-[-2px]")}>{s.big}</span>
        <span className="max-w-xs text-base leading-relaxed text-zinc-300">{s.text}</span>
        {s.list && (
          <div className="mt-3 flex flex-col gap-2.5">
            {top.map((t, i) => (
              <div key={t.title} className="flex items-center gap-3">
                <span className={cn(display, "w-5 font-bold text-zinc-500")}>{i + 1}</span>
                <Avatar channel={t.id ? channels.get(t.id) : undefined} title={t.title} className="size-10 text-base" />
                <span className="min-w-0 flex-1 truncate text-[15px] font-semibold">{t.title}</span>
                <span className="text-[13px] text-zinc-400">{spanLabel(t.seconds)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="flex gap-2.5">
        <button
          type="button"
          onClick={() => setSlide(Math.max(0, slide - 1))}
          className="h-[52px] flex-1 rounded-full border border-[#2A2A32] text-sm font-semibold text-zinc-300"
        >
          Zurück
        </button>
        <button
          type="button"
          onClick={async () => {
            if (slide < slides.length - 1) return setSlide(slide + 1);
            const text = `Mein ${month} mit TimeYourTube: ${spanLabel(total)} YouTube${inLimit !== null ? `, ${inLimit} von ${dayCount} Tagen im Limit` : ""}.`;
            if (navigator.share) await navigator.share({ text }).catch(() => {});
            else await navigator.clipboard.writeText(text).then(() => toast.success("In die Zwischenablage kopiert."));
          }}
          className="h-[52px] flex-[2] rounded-full bg-[#FF8A5B] text-[15px] font-semibold text-[#1A0E08]"
        >
          {slide === slides.length - 1 ? "Teilen" : "Weiter"}
        </button>
      </div>
    </div>
  );
}
