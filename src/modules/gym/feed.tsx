"use client";

import { AlertCircleIcon, Loader2Icon, PencilIcon, PlaneIcon, RotateCcwIcon, SmartphoneIcon, ThermometerIcon, Trash2Icon, XIcon } from "lucide-react";
import { Fragment, useState } from "react";
import { confirmDialog } from "@/components/confirm-dialog";
import { cn } from "@/lib/utils";
import { deleteCheckin, deleteMessage, toggleReaction } from "./actions";
import { dayOfTimestamp, formatTime, relativeDayLabel } from "./calc";
import { colorOf, EMOJIS, type Checkin, type Emoji, type Member, type Message, type Reaction } from "./data";
import { useChange, type GymData, type PendingStatus } from "./store";

type Item =
  | { type: "checkin"; id: string; memberId: string; createdAt: string; checkin: Checkin }
  | { type: "message"; id: string; memberId: string; createdAt: string; message: Message };

// The chat: check-ins and messages in the order they were posted, grouped by
// the day they were posted. Tapping one opens the reactions (and, for your
// own, Löschen).
type Pending = {
  status: (id: string) => PendingStatus | null;
  retry: (id: string) => void;
  discard: (id: string) => void;
};

export function Feed({
  data,
  pending,
  photoUrl,
  today,
  count,
  onEdit,
}: {
  data: GymData;
  pending: Pending;
  photoUrl: (path: string | null) => string | null;
  today: string;
  count: (checkin: Checkin) => string;
  onEdit: (checkin: Checkin) => void;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const change = useChange();
  const members = new Map(data.members.map((member) => [member.id, member]));
  const items: Item[] = [
    ...data.checkins.map((checkin) => ({ type: "checkin" as const, id: checkin.id, memberId: checkin.memberId, createdAt: checkin.createdAt, checkin })),
    ...data.messages.map((message) => ({ type: "message" as const, id: message.id, memberId: message.memberId, createdAt: message.createdAt, message })),
  ].sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  if (items.length === 0) {
    return (
      <p className="py-10 text-center text-sm text-muted-foreground">
        Noch nichts gepostet. Nach dem nächsten Training: „Ich war im Gym“ antippen und ein Foto machen.
      </p>
    );
  }

  const react = (item: Item, emoji: Emoji) => {
    const me = data.me.memberId;
    if (!me) return;
    const target = item.type === "checkin" ? { checkinId: item.id } : { messageId: item.id };
    setOpen(null);
    void change(
      (current) => {
        const mine = current.reactions.find(
          (reaction) =>
            reaction.memberId === me &&
            reaction.emoji === emoji &&
            (item.type === "checkin" ? reaction.checkinId === item.id : reaction.messageId === item.id),
        );
        return {
          reactions: mine
            ? current.reactions.filter((reaction) => reaction !== mine)
            : [...current.reactions, { id: `new-${Date.now()}`, memberId: me, emoji, checkinId: target.checkinId ?? null, messageId: target.messageId ?? null }],
        };
      },
      () => toggleReaction(target, emoji),
    );
  };

  const remove = async (item: Item) => {
    setOpen(null);
    const ok = await confirmDialog({ title: item.type === "checkin" ? "Eintrag löschen?" : "Nachricht löschen?" });
    if (!ok) return;
    void change(
      (current) =>
        item.type === "checkin"
          ? { checkins: current.checkins.filter((checkin) => checkin.id !== item.id) }
          : { messages: current.messages.filter((message) => message.id !== item.id) },
      () => (item.type === "checkin" ? deleteCheckin(item.id) : deleteMessage(item.id)),
    );
  };

  const days = items.map((item) => dayOfTimestamp(item.createdAt));
  return (
    <ol className="flex flex-col gap-2.5" aria-label="Chat">
      {items.map((item, index) => {
        const member = members.get(item.memberId);
        if (!member) return null;
        const day = days[index];
        const newDay = index === 0 || day !== days[index - 1];
        const showName = newDay || items[index - 1].memberId !== item.memberId;
        const mine = item.memberId === data.me.memberId;
        const status = pending.status(item.id);
        const reactions = data.reactions.filter((reaction) =>
          item.type === "checkin" ? reaction.checkinId === item.id : reaction.messageId === item.id,
        );
        return (
          <Fragment key={`${item.type}-${item.id}`}>
            {newDay && (
              <li className="mt-2 self-center rounded-full bg-muted px-3 py-1 text-xs font-semibold text-muted-foreground">
                {relativeDayLabel(day, today)}
              </li>
            )}
            <li className={cn("flex max-w-[85%] flex-col gap-1", mine ? "items-end self-end" : "items-start self-start")}>
              {!mine && showName && (
                <span className="px-3 text-xs font-semibold" style={{ color: colorOf(member.color).hex }}>
                  {member.name}
                </span>
              )}
              <button
                type="button"
                onClick={() => !status && setOpen(open === item.id ? null : item.id)}
                aria-expanded={open === item.id}
                aria-label={`${item.type === "checkin" ? "Eintrag" : "Nachricht"} von ${member.name}: reagieren`}
                className="cursor-pointer text-left"
              >
                {item.type === "checkin" ? (
                  <CheckinCard checkin={item.checkin} member={member} mine={mine} today={today} count={count(item.checkin)} url={photoUrl(item.checkin.photoPath)} saving={status === "saving"} />
                ) : (
                  <span
                    className={cn(
                      "block rounded-2xl px-3 py-2 text-[15px] leading-snug whitespace-pre-wrap break-words",
                      mine ? "rounded-tr-sm bg-brand text-brand-foreground" : "rounded-tl-sm border bg-card",
                      status === "saving" && "opacity-70",
                    )}
                  >
                    {item.message.body}
                  </span>
                )}
              </button>

              {open === item.id && (
                <div className="flex items-center gap-1 rounded-full bg-foreground p-1" role="group" aria-label="Reaktion wählen">
                  {data.me.memberId &&
                    EMOJIS.map((emoji) => {
                      const chosen = reactions.some((reaction) => reaction.memberId === data.me.memberId && reaction.emoji === emoji);
                      return (
                        <button
                          key={emoji}
                          type="button"
                          onClick={() => react(item, emoji)}
                          aria-pressed={chosen}
                          className={cn(
                            "flex size-10 cursor-pointer items-center justify-center rounded-full text-2xl leading-none transition-transform active:scale-90",
                            chosen && "bg-background/25",
                          )}
                        >
                          {emoji}
                        </button>
                      );
                    })}
                  {mine && item.type === "checkin" && (
                    <button
                      type="button"
                      onClick={() => {
                        setOpen(null);
                        onEdit(item.checkin);
                      }}
                      aria-label="Bearbeiten"
                      className="ml-1 flex size-10 cursor-pointer items-center justify-center rounded-full text-background/80 hover:text-background"
                    >
                      <PencilIcon className="size-5" />
                    </button>
                  )}
                  {(mine || data.me.isAdmin) && (
                    <button
                      type="button"
                      onClick={() => void remove(item)}
                      aria-label="Löschen"
                      className="ml-1 flex size-10 cursor-pointer items-center justify-center rounded-full text-background/80 hover:text-background"
                    >
                      <Trash2Icon className="size-5" />
                    </button>
                  )}
                </div>
              )}

              {status === "failed" && (
                <div className="flex items-center gap-1 text-xs text-destructive">
                  <AlertCircleIcon className="size-4" /> Nicht gespeichert
                  <button type="button" onClick={() => pending.retry(item.id)} className="ml-1 flex h-8 cursor-pointer items-center gap-1 rounded-full border px-2.5 font-medium text-foreground">
                    <RotateCcwIcon className="size-3.5" /> Nochmal
                  </button>
                  <button type="button" onClick={() => pending.discard(item.id)} className="flex h-8 cursor-pointer items-center gap-1 rounded-full border px-2.5 font-medium text-foreground">
                    <XIcon className="size-3.5" /> Verwerfen
                  </button>
                </div>
              )}

              {reactions.length > 0 && <ReactionChips reactions={reactions} data={data} onToggle={(emoji) => react(item, emoji)} />}

              <span className="px-3 text-[11px] text-muted-foreground">
                {status === "saving" ? "wird gesendet …" : item.type === "message" ? formatTime(item.createdAt) : checkinFootnote(item.checkin)}
              </span>
            </li>
          </Fragment>
        );
      })}
    </ol>
  );
}

function checkinFootnote(checkin: Checkin) {
  return dayOfTimestamp(checkin.createdAt) !== checkin.day ? "nachgetragen" : "";
}

function ReactionChips({ reactions, data, onToggle }: { reactions: Reaction[]; data: GymData; onToggle: (emoji: Emoji) => void }) {
  const names = new Map(data.members.map((member) => [member.id, member.name]));
  const groups = EMOJIS.map((emoji) => ({ emoji, list: reactions.filter((reaction) => reaction.emoji === emoji) })).filter(
    (group) => group.list.length > 0,
  );
  return (
    <div className="-mt-2 flex flex-wrap gap-1 px-2">
      {groups.map(({ emoji, list }) => {
        const mine = list.some((reaction) => reaction.memberId === data.me.memberId);
        const who = list.map((reaction) => names.get(reaction.memberId) ?? "?").join(", ");
        return (
          <button
            key={emoji}
            type="button"
            onClick={() => data.me.memberId && onToggle(emoji)}
            aria-pressed={mine}
            title={who}
            aria-label={`${emoji} von ${who}${mine ? ", deine Reaktion zurücknehmen" : ", mitreagieren"}`}
            className={cn(
              "flex h-7 cursor-pointer items-center gap-1 rounded-full border px-2 text-sm",
              mine ? "border-brand bg-good" : "bg-card",
            )}
          >
            <span>{emoji}</span>
            {list.length > 1 && <span className="font-mono text-xs">{list.length}</span>}
          </button>
        );
      })}
    </div>
  );
}

function CheckinCard({
  checkin,
  member,
  mine,
  today,
  count,
  url,
  saving,
}: {
  checkin: Checkin;
  member: Member;
  mine: boolean;
  today: string;
  count: string;
  url: string | null;
  saving: boolean;
}) {
  const color = colorOf(member.color);
  const forDay = checkin.day !== dayOfTimestamp(checkin.createdAt) ? relativeDayLabel(checkin.day, today) : null;
  const title = checkin.kind === "gym" ? "Gym" : checkin.kind === "joker" ? "Joker" : "Krank";
  return (
    <span className={cn("block w-64 overflow-hidden rounded-2xl border bg-card", mine ? "rounded-tr-sm" : "rounded-tl-sm")}>
      {checkin.kind === "gym" ? (
        <span className="relative block aspect-[4/5] max-h-80 w-full bg-muted">
          {url ? (
            // eslint-disable-next-line @next/next/no-img-element -- signed storage URLs, no optimisation
            <img src={url} alt={`Beweisfoto von ${member.name}`} loading="lazy" decoding="async" className="size-full object-cover" />
          ) : (
            <span className="flex size-full items-center justify-center text-sm text-muted-foreground">
              <SmartphoneIcon className="mr-1 size-4" /> Foto lädt …
            </span>
          )}
          <Tag color={color.hex} on={color.on}>
            {count}
          </Tag>
          {saving && (
            <span className="absolute right-2 bottom-2 flex items-center gap-1 rounded-full bg-black/60 px-2 py-1 text-xs text-white">
              <Loader2Icon className="size-3.5 animate-spin" /> lädt hoch
            </span>
          )}
        </span>
      ) : (
        <span className="relative flex h-24 w-full items-center justify-center" style={{ backgroundColor: color.soft, color: color.hex }}>
          {checkin.kind === "joker" ? <PlaneIcon className="size-8" /> : <ThermometerIcon className="size-8" />}
          {checkin.kind === "joker" && (
            <Tag color={color.hex} on={color.on}>
              {count}
            </Tag>
          )}
        </span>
      )}
      <span className="flex items-baseline justify-between gap-2 px-3 py-2 text-sm">
        <span className="font-semibold">{title}</span>
        {forDay && <span className="text-xs text-muted-foreground">für {forDay}</span>}
      </span>
      {checkin.note && <span className="block px-3 pb-2 text-sm whitespace-pre-wrap break-words">{checkin.note}</span>}
    </span>
  );
}

function Tag({ color, on, children }: { color: string; on: string; children: React.ReactNode }) {
  return (
    <span className="absolute top-2 left-2 rounded-full px-2 py-0.5 font-mono text-sm font-medium" style={{ backgroundColor: color, color: on }}>
      {children}
    </span>
  );
}
