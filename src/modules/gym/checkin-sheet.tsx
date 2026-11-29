"use client";

import { CameraIcon, CheckIcon, ImageIcon, InfoIcon, Loader2Icon } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createClient } from "@/lib/supabase/client";
import { createCheckin, discardPhoto } from "./actions";
import { addDays, formatDay, WEEKDAY_NAMES, weekday } from "./calc";
import { PHOTO_BUCKET, type CheckinKind, type Settings } from "./data";
import { preparePhoto } from "./image";
import { useChange, type GymData } from "./store";
import { BottomSheet, Chips } from "./ui";

type When = "today" | "yesterday" | "other";

export function CheckinSheet({
  data,
  settings,
  today,
  initialFile,
  jokersLeft,
  weekCount,
  onClose,
}: {
  data: GymData;
  settings: Settings;
  today: string;
  initialFile: File | null;
  jokersLeft: number;
  // How many trainings (and jokers) the week of a day has so far.
  weekCount: (day: string) => number;
  onClose: () => void;
}) {
  const change = useChange();
  const [file, setFile] = useState<File | null>(initialFile);
  const preview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);
  const [when, setWhen] = useState<When>("today");
  const [otherDay, setOtherDay] = useState(addDays(today, -2));
  const [kind, setKind] = useState<CheckinKind>("gym");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);

  const day = when === "today" ? today : when === "yesterday" ? addDays(today, -1) : otherDay;
  const taken = new Set(data.checkins.filter((checkin) => checkin.memberId === data.me.memberId).map((checkin) => checkin.day));
  const dayTaken = taken.has(day);
  const inRange = day >= settings.startDate && day <= settings.endDate && day <= today;
  const after = weekCount(day) + (kind === "sick" ? 0 : 1);
  const dayText = when === "today" ? "heute" : when === "yesterday" ? "gestern" : `${WEEKDAY_NAMES[weekday(day)]}, ${formatDay(day)}`;
  const hint = dayTaken
    ? `Für ${dayText} ist schon etwas eingetragen.`
    : !inRange
      ? "Der Tag liegt nicht in der Challenge."
      : kind === "gym"
        ? file
          ? `Zählt für ${dayText}. Danach ${after}/${settings.perWeek} in dieser Woche.`
          : "Für Gym braucht es ein Foto (ein Screenshot aus der App geht auch)."
        : kind === "sick"
          ? `Krank ${dayText}: die Woche gilt nicht als verpasst. Kein Foto nötig.`
          : `Setzt 1 von ${settings.jokers} Urlaubs-Jokern ein (danach ${jokersLeft - 1} übrig). Zählt wie ein Training.`;
  const canPost = !busy && !dayTaken && inRange && (kind !== "gym" || Boolean(file)) && (kind !== "joker" || jokersLeft > 0);

  async function post() {
    if (!canPost) return;
    setBusy(true);
    let path: string | null = null;
    try {
      if (kind === "gym" && file) {
        const photo = await preparePhoto(file);
        path = `${data.me.userId}/${crypto.randomUUID()}.jpg`;
        const { error } = await createClient().storage.from(PHOTO_BUCKET).upload(path, photo, { contentType: "image/jpeg", upsert: false });
        if (error) throw new Error(`Hochladen hat nicht geklappt: ${error.message}`);
      }
    } catch (error) {
      setBusy(false);
      toast.error(error instanceof Error ? error.message : "Hochladen hat nicht geklappt.");
      return;
    }
    const ok = await change(null, () => createCheckin({ day, kind, photoPath: path, note }));
    if (!ok && path) await discardPhoto(path).catch(() => {});
    setBusy(false);
    if (ok) onClose();
  }

  const pick = (event: React.ChangeEvent<HTMLInputElement>) => {
    const chosen = event.target.files?.[0];
    if (chosen) {
      setFile(chosen);
      setKind("gym");
    }
    event.target.value = "";
  };

  return (
    <BottomSheet title="Einchecken" onClose={onClose}>
      <div className="space-y-5">
        {kind === "gym" && (
          <div className="space-y-2">
            {preview ? (
              // eslint-disable-next-line @next/next/no-img-element -- local preview
              <img src={preview} alt="Dein Foto" className="max-h-72 w-full rounded-2xl bg-muted object-cover" />
            ) : (
              <button
                type="button"
                onClick={() => camera.current?.click()}
                className="flex h-40 w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed text-muted-foreground hover:bg-muted"
              >
                <CameraIcon className="size-8" />
                Foto aufnehmen
              </button>
            )}
            <div className="flex gap-2">
              <Button type="button" variant="outline" className="h-11 flex-1" onClick={() => camera.current?.click()}>
                <CameraIcon /> {preview ? "Neu aufnehmen" : "Kamera"}
              </Button>
              <Button type="button" variant="outline" className="h-11 flex-1" onClick={() => gallery.current?.click()}>
                <ImageIcon /> Galerie / Screenshot
              </Button>
            </div>
            <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden" onChange={pick} />
            <input ref={gallery} type="file" accept="image/*" className="hidden" onChange={pick} />
          </div>
        )}

        <fieldset className="space-y-2">
          <legend className="mb-2 text-sm font-semibold text-muted-foreground">Wann?</legend>
          <Chips<When>
            label="Wann"
            value={when}
            onChange={setWhen}
            options={[
              { id: "today", label: "Heute" },
              { id: "yesterday", label: "Gestern" },
              { id: "other", label: "Anderer Tag" },
            ]}
          />
          {when === "other" && (
            <Input
              type="date"
              aria-label="Tag"
              value={otherDay}
              min={settings.startDate}
              max={today}
              onChange={(event) => event.target.value && setOtherDay(event.target.value)}
              className="h-11 w-auto"
            />
          )}
        </fieldset>

        <fieldset className="space-y-2">
          <legend className="mb-2 text-sm font-semibold text-muted-foreground">Was?</legend>
          <Chips<CheckinKind>
            label="Was"
            value={kind}
            onChange={setKind}
            options={[
              { id: "gym", label: "Gym" },
              { id: "sick", label: "Krank" },
              { id: "joker", label: `Joker (${jokersLeft} übrig)`, disabled: jokersLeft <= 0 },
            ]}
          />
        </fieldset>

        <div className="space-y-1.5">
          <Label htmlFor="gym-note" className="text-sm font-semibold text-muted-foreground">
            Kommentar (optional)
          </Label>
          <Input
            id="gym-note"
            value={note}
            maxLength={200}
            onChange={(event) => setNote(event.target.value)}
            placeholder="z. B. Beine, endlich wieder Kniebeugen"
            className="h-11"
          />
        </div>

        <p className="flex gap-2 rounded-xl bg-muted px-3 py-2.5 text-sm">
          <InfoIcon className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden="true" />
          {hint}
        </p>

        <Button type="button" variant="brand" className="h-14 w-full rounded-2xl text-base" disabled={!canPost} onClick={() => void post()}>
          {busy ? <Loader2Icon className="animate-spin" /> : <CheckIcon />}
          Posten
        </Button>
      </div>
    </BottomSheet>
  );
}
