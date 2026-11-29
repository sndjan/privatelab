"use client";

import { BellIcon, BellOffIcon } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { deletePushSubscription, savePlan, savePrefs, savePushSubscription } from "./actions";
import { addDays, formatDay, mondayOf, planFor, WEEKDAYS, WEEKDAY_NAMES } from "./calc";
import { defaultPrefs, type Prefs } from "./data";
import { useChange, type GymData } from "./store";
import { Chips, Panel, SubHeader, Switch } from "./ui";

export function PlanView({ data, today }: { data: GymData; today: string }) {
  const memberId = data.me.memberId;
  if (!memberId) return null;
  return (
    <div className="mx-auto max-w-xl space-y-4">
      <SubHeader title="Planen & Mitteilungen" />
      <PlanPanel data={data} today={today} memberId={memberId} />
      <NotifyPanel data={data} memberId={memberId} />
    </div>
  );
}

function PlanPanel({ data, today, memberId }: { data: GymData; today: string; memberId: string }) {
  const change = useChange();
  const thisWeek = mondayOf(today);
  const [weekStart, setWeekStart] = useState(thisWeek);
  const plan = planFor(memberId, weekStart, data.prefs, data.planWeeks);
  const repeat = !plan.override;
  const n = plan.days.length;
  const perWeek = data.settings!.perWeek;

  const save = (days: number[], nextRepeat: boolean) =>
    void change(
      (current) => ({
        prefs: nextRepeat ? { ...current.prefs, [memberId]: { ...(current.prefs[memberId] ?? defaultPrefs), planDays: days } } : current.prefs,
        planWeeks: nextRepeat
          ? current.planWeeks.filter((entry) => !(entry.memberId === memberId && entry.weekStart >= thisWeek))
          : [...current.planWeeks.filter((entry) => !(entry.memberId === memberId && entry.weekStart === weekStart)), { memberId, weekStart, days }],
      }),
      () => savePlan({ weekStart, days, repeat: nextRepeat }),
    );

  const toggle = (day: number) => {
    const days = plan.days.includes(day) ? plan.days.filter((entry) => entry !== day) : [...plan.days, day].sort();
    save(days, repeat);
  };

  return (
    <Panel title="Gym-Tage planen" aside={<span className="text-sm text-muted-foreground">{formatDay(weekStart)} – {formatDay(addDays(weekStart, 6))}</span>}>
      <Chips
        label="Woche"
        value={weekStart}
        onChange={setWeekStart}
        options={[
          { id: thisWeek, label: "Diese Woche" },
          { id: addDays(thisWeek, 7), label: "Nächste Woche" },
        ]}
      />
      <div className="grid grid-cols-7 gap-1.5">
        {WEEKDAYS.map((label, day) => {
          const date = addDays(weekStart, day);
          const on = plan.days.includes(day);
          return (
            <button
              key={label}
              type="button"
              aria-pressed={on}
              aria-label={`${WEEKDAY_NAMES[day]}, ${formatDay(date)}${on ? ", geplant" : ""}`}
              onClick={() => toggle(day)}
              className={cn(
                "flex h-14 cursor-pointer flex-col items-center justify-center rounded-xl border text-sm font-semibold transition-colors",
                on ? "border-brand bg-brand text-brand-foreground" : "bg-card hover:bg-muted",
                date < today && "opacity-60",
              )}
            >
              {label}
              <span className="text-[11px] font-normal opacity-80">{date.slice(8, 10).replace(/^0/, "")}.</span>
            </button>
          );
        })}
      </div>
      <p className={cn("text-sm font-semibold", n < perWeek ? "text-destructive" : "text-good-foreground")}>
        {n} {n === 1 ? "Tag" : "Tage"} geplant{n < perWeek ? " – das reicht nicht" : n === perWeek ? " – passt genau" : " – mit Puffer"}
      </p>
      <Switch
        checked={repeat}
        onChange={(checked) => save(plan.days, checked)}
        label="Jede Woche so"
        description={repeat ? "Gilt für alle Wochen, bis du eine Woche anders planst." : "Nur für diese eine Woche."}
      />
      <p className="text-sm text-muted-foreground">
        Der Plan ist für deine Erinnerungen. Die anderen sehen deine geplanten Tage gestrichelt im Wochenboard.
      </p>
    </Panel>
  );
}

const noop = () => () => {};

function urlBase64ToUint8Array(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (char) => char.charCodeAt(0));
}

async function registration() {
  const existing = await navigator.serviceWorker.getRegistration("/");
  if (!existing) await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
  return navigator.serviceWorker.ready;
}

function NotifyPanel({ data, memberId }: { data: GymData; memberId: string }) {
  const change = useChange();
  const prefs = data.prefs[memberId] ?? defaultPrefs;
  const [endpoint, setEndpoint] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const support = useSyncExternalStore(
    noop,
    () => ("serviceWorker" in navigator && "PushManager" in window && "Notification" in window ? "ok" : "unsupported"),
    () => "checking" as const,
  );
  const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

  useEffect(() => {
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) return;
    void navigator.serviceWorker.getRegistration("/").then(async (reg) => setEndpoint((await reg?.pushManager.getSubscription())?.endpoint ?? null));
  }, []);
  const active = endpoint != null && data.pushEndpoints.includes(endpoint);

  const set = (patch: Partial<Prefs>) =>
    void change((current) => ({ prefs: { ...current.prefs, [memberId]: { ...prefs, ...patch } } }), () => savePrefs(patch));

  async function enable() {
    if (!vapidPublicKey) return void toast.error("NEXT_PUBLIC_VAPID_PUBLIC_KEY fehlt.");
    setBusy(true);
    try {
      if ((await Notification.requestPermission()) !== "granted") throw new Error("Mitteilungen sind für diese Seite blockiert.");
      const reg = await registration();
      const subscription =
        (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(vapidPublicKey) }));
      const json = subscription.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
      const ok = await change(null, () => savePushSubscription(json, window.location.origin));
      if (ok) {
        setEndpoint(subscription.endpoint);
        toast.success("Mitteilungen auf diesem Gerät an");
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Nicht geklappt.");
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    if (!endpoint) return;
    setBusy(true);
    const ok = await change(null, () => deletePushSubscription(endpoint));
    if (ok) toast.success("Auf diesem Gerät aus");
    setBusy(false);
  }

  return (
    <Panel title="Mitteilungen">
      <div className="divide-y">
        <div className="pb-2">
          <Switch
            checked={prefs.notifyCheckin}
            onChange={(checked) => set({ notifyCheckin: checked })}
            label="Wenn jemand eingecheckt hat"
            description="Mit Wochenstand, z. B. „war im Gym 💪 · 3/3 diese Woche“"
          />
        </div>
        <div className="py-2">
          <Switch
            checked={prefs.notifyChat}
            onChange={(checked) => set({ notifyChat: checked })}
            label="Nachrichten und Reaktionen"
            description="Wenn jemand schreibt oder auf deinen Beweis reagiert"
          />
        </div>
        <div className="space-y-3 pt-2">
          <Switch
            checked={prefs.notifyRemind}
            onChange={(checked) => set({ notifyRemind: checked })}
            label="Erinnerung an geplanten Tagen"
            description="Nur wenn du an dem Tag bis dahin noch nichts eingetragen hast"
          />
          {prefs.notifyRemind && (
            <Chips
              label="Uhrzeit der Erinnerung"
              className="flex-nowrap gap-1.5 [&>button]:flex-1 [&>button]:px-0"
              value={prefs.remindHour}
              onChange={(hour) => set({ remindHour: hour })}
              options={[19, 20, 21, 22, 23].map((hour) => ({ id: hour, label: <span className="font-mono">{hour}:00</span> }))}
            />
          )}
        </div>
      </div>

      {support === "unsupported" ? (
        <p className="text-sm text-muted-foreground">
          Dieser Browser kann keine Mitteilungen. Auf dem iPhone geht es nur in der installierten App (zum Home-Bildschirm).
        </p>
      ) : active ? (
        <Button variant="outline" className="h-11 w-full" disabled={busy} onClick={() => void disable()}>
          <BellOffIcon /> Auf diesem Gerät ausschalten
        </Button>
      ) : (
        <Button variant="brand" className="h-11 w-full" disabled={busy || support === "checking"} onClick={() => void enable()}>
          <BellIcon /> Auf diesem Gerät einschalten
        </Button>
      )}
      <p className="text-sm text-muted-foreground">
        {data.pushEndpoints.length > 0
          ? `Aktiv auf ${data.pushEndpoints.length} Gerät${data.pushEndpoints.length === 1 ? "" : "en"}.`
          : "Noch auf keinem Gerät aktiv."}{" "}
        Erinnerungen kommen kurz nach der vollen Stunde.
      </p>
    </Panel>
  );
}
