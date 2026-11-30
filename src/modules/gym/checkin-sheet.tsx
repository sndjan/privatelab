"use client";

import { CameraIcon, CheckIcon, ImageIcon, InfoIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { addDays, formatDay, WEEKDAY_NAMES, weekday } from "./calc";
import type { Checkin, CheckinKind, Settings } from "./data";
import { useEditCheckin, usePostCheckin, type GymData } from "./store";
import { BottomSheet, Chips } from "./ui";

type When = "today" | "yesterday" | "other";

// Entering later, sick days and jokers, and changing an own check-in. Posting
// closes the sheet at once; saving (and the upload) runs in the background.
export function CheckinSheet({
  data,
  settings,
  today,
  initialFile,
  edit,
  jokersLeft,
  weekCount,
  photoUrl,
  onClose,
}: {
  data: GymData;
  settings: Settings;
  today: string;
  initialFile: File | null;
  edit?: Checkin;
  jokersLeft: number;
  // How many trainings (and jokers) the week of a day has so far.
  weekCount: (day: string) => number;
  photoUrl: (path: string | null) => string | null;
  onClose: () => void;
}) {
  const post = usePostCheckin();
  const save = useEditCheckin();
  const [file, setFile] = useState<File | null>(initialFile);
  const preview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);
  const startWhen: When = edit
    ? edit.day === today
      ? "today"
      : edit.day === addDays(today, -1)
        ? "yesterday"
        : "other"
    : initialFile
      ? "yesterday"
      : "today";
  const [when, setWhen] = useState<When>(startWhen);
  const [otherDay, setOtherDay] = useState(edit?.day ?? addDays(today, -2));
  const [kind, setKind] = useState<CheckinKind>(edit?.kind ?? "gym");
  const [note, setNote] = useState(edit?.note ?? "");
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);

  const day = when === "today" ? today : when === "yesterday" ? addDays(today, -1) : otherDay;
  const taken = new Set(
    data.checkins.filter((checkin) => checkin.memberId === data.me.memberId && checkin.id !== edit?.id).map((checkin) => checkin.day),
  );
  const dayTaken = taken.has(day);
  const inRange = day >= settings.startDate && day <= settings.endDate && day <= today;
  const photo = preview ?? (edit?.kind === "gym" ? photoUrl(edit.photoPath) : null);
  const hasPhoto = Boolean(file) || (edit?.kind === "gym" && Boolean(edit.photoPath));
  const jokers = jokersLeft + (edit?.kind === "joker" ? 1 : 0);
  const after = weekCount(day) - (edit && edit.kind !== "sick" && weekOfSame(edit.day, day) ? 1 : 0) + (kind === "sick" ? 0 : 1);
  const dayText = when === "today" ? "heute" : when === "yesterday" ? "gestern" : `${WEEKDAY_NAMES[weekday(day)]}, ${formatDay(day)}`;
  const hint = dayTaken
    ? `Für ${dayText} ist schon etwas eingetragen.`
    : !inRange
      ? "Der Tag liegt nicht in der Challenge."
      : kind === "gym"
        ? hasPhoto
          ? `Zählt für ${dayText}. Danach ${after}/${settings.perWeek} in dieser Woche.`
          : "Für Gym braucht es ein Foto (ein Screenshot aus der App geht auch)."
        : kind === "sick"
          ? `Krank ${dayText}: die Woche gilt nicht als verpasst. Kein Foto nötig.`
          : `Setzt 1 von ${settings.jokers} Urlaubs-Jokern ein (danach ${jokers - 1} übrig). Zählt wie ein Training.`;
  const canPost = !dayTaken && inRange && (kind !== "gym" || hasPhoto) && (kind !== "joker" || jokers > 0);

  function submit() {
    if (!canPost || !data.me.memberId) return;
    const input = { userId: data.me.userId, day, kind, note, file };
    if (edit) save(edit, input);
    else post({ ...input, memberId: data.me.memberId });
    onClose();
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
    <BottomSheet title={edit ? "Eintrag bearbeiten" : "Einchecken"} onClose={onClose}>
      <div className="space-y-5">
        {kind === "gym" && (
          <div className="space-y-2">
            {photo ? (
              // eslint-disable-next-line @next/next/no-img-element -- local preview or signed URL
              <img src={photo} alt="Dein Foto" className="max-h-72 w-full rounded-2xl bg-muted object-cover" />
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
                <CameraIcon /> {photo ? "Neu aufnehmen" : "Kamera"}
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
              { id: "joker", label: `Joker (${jokers} übrig)`, disabled: jokers <= 0 },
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

        <Button type="button" variant="brand" className="h-14 w-full rounded-2xl text-base" disabled={!canPost} onClick={submit}>
          <CheckIcon />
          {edit ? "Speichern" : "Posten"}
        </Button>
      </div>
    </BottomSheet>
  );
}

// Whether two days are in the same Monday-to-Sunday week.
function weekOfSame(a: string, b: string) {
  const monday = (day: string) => addDays(day, -weekday(day));
  return monday(a) === monday(b);
}
