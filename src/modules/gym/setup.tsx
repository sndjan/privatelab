"use client";

import { PlusIcon, Trash2Icon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { confirmDialog } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { createMember, deleteMember, saveSettings, updateMember } from "./actions";
import { colors, type Member, type MemberInput, type Settings } from "./data";
import { useChange, type GymData } from "./store";
import { Panel, SubHeader } from "./ui";

export function SetupView({ data }: { data: GymData }) {
  return (
    <div className="mx-auto max-w-xl space-y-4">
      <SubHeader title="Setup" />
      {data.settings && <SettingsForm settings={data.settings} />}
      <Panel title="Teilnehmer">
        <div className="space-y-4">
          {data.members.map((member) => (
            <MemberForm key={member.id} member={member} data={data} />
          ))}
          <MemberForm data={data} />
        </div>
        <p className="text-sm text-muted-foreground">
          Freunde bekommen auf /admin Zugriff auf das Modul und werden hier ihrem Konto zugeordnet. Wer aussteigt, bekommt ein Datum bei
          „Ausgestiegen am“: ab der Woche danach zählt nichts mehr, in der Jahreswertung steht er hinter allen, die noch dabei sind.
        </p>
      </Panel>
    </div>
  );
}

function Field({ id, label, children, hint }: { id: string; label: string; children: React.ReactNode; hint?: string }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function SettingsForm({ settings }: { settings: Settings }) {
  const change = useChange();
  const [form, setForm] = useState(settings);
  const set = (patch: Partial<Settings>) => setForm((current) => ({ ...current, ...patch }));
  const number = (key: keyof Settings) => ({
    value: String(form[key]),
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => set({ [key]: event.target.value } as Partial<Settings>),
    inputMode: "decimal" as const,
    className: "h-11",
  });

  return (
    <Panel title="Challenge">
      <form
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          void change(null, () => saveSettings(form)).then((ok) => ok && toast.success("Gespeichert"));
        }}
      >
        <Field id="gym-title" label="Name">
          <Input id="gym-title" value={form.title} onChange={(event) => set({ title: event.target.value })} className="h-11" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field id="gym-start" label="Start (Montag)">
            <Input id="gym-start" type="date" value={form.startDate} onChange={(event) => set({ startDate: event.target.value })} className="h-11" />
          </Field>
          <Field id="gym-end" label="Ende">
            <Input id="gym-end" type="date" value={form.endDate} onChange={(event) => set({ endDate: event.target.value })} className="h-11" />
          </Field>
          <Field id="gym-per-week" label="Trainings pro Woche">
            <Input id="gym-per-week" {...number("perWeek")} />
          </Field>
          <Field id="gym-jokers" label="Joker pro Person">
            <Input id="gym-jokers" {...number("jokers")} />
          </Field>
          <Field id="gym-penalty" label="Spende je verpasste Woche (€)">
            <Input id="gym-penalty" {...number("penaltyEur")} />
          </Field>
          <Field id="gym-tracked" label="In der App ab (Montag)" hint="Wochen davor zählen als geschafft.">
            <Input id="gym-tracked" type="date" value={form.trackedFrom} onChange={(event) => set({ trackedFrom: event.target.value })} className="h-11" />
          </Field>
          <Field id="gym-prize-2" label="Platz 2 zahlt (€)">
            <Input id="gym-prize-2" {...number("prizeSecond")} />
          </Field>
          <Field id="gym-prize-3" label="Platz 3 zahlt (€)">
            <Input id="gym-prize-3" {...number("prizeThird")} />
          </Field>
        </div>
        <Button type="submit" className="h-11">
          Speichern
        </Button>
      </form>
    </Panel>
  );
}

function MemberForm({ member, data }: { member?: Member; data: GymData }) {
  const change = useChange();
  const empty: MemberInput = { name: "", color: colors[data.members.length % colors.length].id, userId: null, leftOn: null, jokersBefore: 0 };
  const [form, setForm] = useState<MemberInput>(member ?? empty);
  const [open, setOpen] = useState(Boolean(member) === false && data.members.length === 0);
  const set = (patch: Partial<MemberInput>) => setForm((current) => ({ ...current, ...patch }));
  const id = member?.id ?? "new";

  if (!member && !open) {
    return (
      <Button variant="outline" className="h-11" onClick={() => setOpen(true)}>
        <PlusIcon /> Teilnehmer hinzufügen
      </Button>
    );
  }

  const submit = async () => {
    const ok = await change(null, () => (member ? updateMember(member.id, form) : createMember(form)));
    if (ok && !member) {
      setForm(empty);
      setOpen(false);
    }
  };

  return (
    <form
      className="space-y-3 rounded-xl border p-3"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <div className="grid grid-cols-2 gap-3">
        <Field id={`gym-name-${id}`} label="Name">
          <Input id={`gym-name-${id}`} value={form.name} maxLength={30} onChange={(event) => set({ name: event.target.value })} className="h-11" />
        </Field>
        <Field id={`gym-account-${id}`} label="Konto">
          <select
            id={`gym-account-${id}`}
            value={form.userId ?? ""}
            onChange={(event) => set({ userId: event.target.value || null })}
            className="h-11 w-full rounded-md border bg-background px-2 text-sm"
          >
            <option value="">– keins –</option>
            {data.accounts.map((account) => (
              <option key={account.id} value={account.id}>
                {account.email}
              </option>
            ))}
          </select>
        </Field>
        <Field id={`gym-left-${id}`} label="Ausgestiegen am">
          <Input
            id={`gym-left-${id}`}
            type="date"
            value={form.leftOn ?? ""}
            onChange={(event) => set({ leftOn: event.target.value || null })}
            className="h-11"
          />
        </Field>
        <Field id={`gym-jokers-before-${id}`} label="Joker vor der App">
          <Input
            id={`gym-jokers-before-${id}`}
            inputMode="numeric"
            value={String(form.jokersBefore)}
            onChange={(event) => set({ jokersBefore: Number(event.target.value.replace(/\D/g, "") || 0) })}
            className="h-11"
          />
        </Field>
      </div>
      <div role="radiogroup" aria-label="Farbe" className="flex flex-wrap gap-2">
        {colors.map((color) => (
          <button
            key={color.id}
            type="button"
            role="radio"
            aria-checked={form.color === color.id}
            aria-label={color.label}
            onClick={() => set({ color: color.id })}
            className={cn("size-9 cursor-pointer rounded-full border-2", form.color === color.id ? "border-foreground" : "border-transparent")}
            style={{ backgroundColor: color.hex }}
          />
        ))}
      </div>
      <div className="flex gap-2">
        <Button type="submit" className="h-11">
          {member ? "Speichern" : "Hinzufügen"}
        </Button>
        {member ? (
          <Button
            type="button"
            variant="ghost"
            className="h-11 text-destructive"
            onClick={async () => {
              const ok = await confirmDialog({
                title: `${member.name} löschen?`,
                description: "Alle Einträge, Nachrichten und Fotos gehen mit. Wer nur aussteigt, bekommt besser ein Datum bei „Ausgestiegen am“.",
              });
              if (ok) void change(null, () => deleteMember(member.id));
            }}
          >
            <Trash2Icon /> Löschen
          </Button>
        ) : (
          <Button type="button" variant="ghost" className="h-11" onClick={() => setOpen(false)}>
            Abbrechen
          </Button>
        )}
      </div>
    </form>
  );
}
