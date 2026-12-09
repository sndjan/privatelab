"use client";

import {
  closestCorners,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowRightLeftIcon, ChevronDownIcon, GripVerticalIcon, PlusIcon, StarIcon, Trash2Icon } from "lucide-react";
import { useId, useState } from "react";
import { toast } from "sonner";
import { confirmDialog } from "@/components/confirm-dialog";
import { dataQuery } from "@/lib/query/data";
import { cn } from "@/lib/utils";
import { createGroup, deleteChannel, deleteGroup, renameGroup, saveLayout, setChannelFavorite } from "./actions";
import { pinFor, ProBadge } from "./pro";
import { setChannelMinDuration, setGroupDays } from "./pro-actions";
import { ALL_DAYS, DAY_NAMES } from "./rules";
import type { Channel, ZeitfensterState } from "./loaders";
import { Avatar, GROUP_COLORS, NO_GROUP_COLOR } from "./overview";

const display = "font-[family-name:var(--font-zf-display)]";
const NONE = "none";

// A column: a group (or "none" for channels without one) and its channels.
type Column = { id: string; name: string; channelIds: string[] };

function columnsFrom(data: ZeitfensterState): Column[] {
  const known = new Set(data.groups.map((g) => g.id));
  return [
    ...data.groups.map((group) => ({
      id: group.id,
      name: group.name,
      channelIds: data.channels.filter((c) => c.groupId === group.id).map((c) => c.id),
    })),
    {
      id: NONE,
      name: "Ohne Gruppe",
      channelIds: data.channels.filter((c) => !c.groupId || !known.has(c.groupId)).map((c) => c.id),
    },
  ];
}

const columnOf = (columns: Column[], id: string) =>
  columns.find((column) => column.id === id) ?? columns.find((column) => column.channelIds.includes(id));

// Settings: which channel belongs to which group, by dragging.
export function GroupsScreen({ data, pro, onChanged }: { data: ZeitfensterState; pro: boolean; onChanged: () => Promise<unknown> }) {
  const queryClient = useQueryClient();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const dndId = useId();
  // While dragging, the columns as they are moved around; else from the data.
  const [dragging, setDragging] = useState<Column[] | null>(null);
  const [active, setActive] = useState<string | null>(null);
  const [name, setName] = useState("");
  const columns = dragging ?? columnsFrom(data);
  const channel = new Map(data.channels.map((c) => [c.id, c]));

  // Saves new columns: right away in the cache, then on the server.
  const commit = (next: Column[]) => {
    const before = columnsFrom(data);
    if (JSON.stringify(before) === JSON.stringify(next)) return;

    // Right away in the cache, then saved.
    queryClient.setQueryData(dataQuery("zeitfenster", "state").queryKey, (old) => {
      if (!old) return old;
      const byId = new Map(old.channels.map((c) => [c.id, c]));
      const channels = next.flatMap((column) =>
        column.channelIds.flatMap((id) => {
          const c = byId.get(id);
          return c ? [{ ...c, groupId: column.id === NONE ? null : column.id }] : [];
        }),
      );
      return { ...old, channels };
    });
    saveLayout(
      next.filter((c) => c.id !== NONE).map((c) => c.id),
      next.map((c) => ({ groupId: c.id === NONE ? null : c.id, channelIds: c.channelIds })),
    )
      .catch(() => toast.error("Speichern hat nicht geklappt."))
      .finally(() => void onChanged());
  };

  // Without dragging: to the end of another group.
  const moveTo = (id: string, groupId: string) => {
    const current = columnsFrom(data);
    commit(
      current.map((column) => {
        const rest = column.channelIds.filter((c) => c !== id);
        return column.id === groupId ? { ...column, channelIds: [...rest, id] } : { ...column, channelIds: rest };
      }),
    );
  };

  const setFavorite = (c: Channel) => {
    const favorite = !c.favorite;
    queryClient.setQueryData(dataQuery("zeitfenster", "state").queryKey, (old) =>
      old ? { ...old, channels: old.channels.map((x) => (x.id === c.id ? { ...x, favorite } : x)) } : old,
    );
    setChannelFavorite(c.id, favorite)
      .catch(() => toast.error("Speichern hat nicht geklappt."))
      .finally(() => void onChanged());
  };

  const remove = async (c: Channel) => {
    if (
      !(await confirmDialog({
        title: `„${c.title}“ entfernen?`,
        description: "Der Kanal und seine Videos verschwinden aus deiner Liste.",
      }))
    )
      return;
    await deleteChannel(c.id).catch(() => toast.error("Das hat nicht geklappt."));
    await onChanged();
  };

  // Pro: rules per channel and group (with the lock of the rules).
  const ruled = async (run: (pin: string | undefined) => Promise<{ ok: boolean; message: string }>) => {
    const pin = await pinFor(data.settings.rules);
    if (pin === null) return;
    const result = await run(pin).catch(() => null);
    if (!result?.ok) toast.error(result?.message ?? "Das hat nicht geklappt.");
    else if (result.message !== "Gespeichert.") toast.success(result.message);
    await onChanged();
  };
  const setMinDuration = (c: Channel, seconds: number) => ruled((pin) => setChannelMinDuration(c.id, seconds, pin));
  const setDays = (groupId: string, days: number) => ruled((pin) => setGroupDays(groupId, days, pin));

  const targets = [...data.groups.map((g) => ({ id: g.id, name: g.name })), { id: NONE, name: "Ohne Gruppe" }];
  const rowActions = { targets, moveTo, setFavorite, remove, pro, setMinDuration };

  const onDragStart = ({ active }: DragStartEvent) => {
    setDragging(columnsFrom(data));
    setActive(String(active.id));
  };

  // Into another column as soon as the pointer is over it.
  const onDragOver = ({ active, over }: DragOverEvent) => {
    if (!over || !dragging) return;
    const from = columnOf(dragging, String(active.id));
    const to = columnOf(dragging, String(over.id));
    if (!from || !to || from === to) return;
    const id = String(active.id);
    const at = to.channelIds.indexOf(String(over.id));
    setDragging(
      dragging.map((column) => {
        if (column === from) return { ...column, channelIds: column.channelIds.filter((c) => c !== id) };
        if (column === to) {
          const ids = [...column.channelIds];
          ids.splice(at < 0 ? ids.length : at, 0, id);
          return { ...column, channelIds: ids };
        }
        return column;
      }),
    );
  };

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    const current = dragging;
    setDragging(null);
    setActive(null);
    if (!current) return;
    let next = current;
    if (over) {
      const column = columnOf(current, String(active.id));
      const from = column?.channelIds.indexOf(String(active.id)) ?? -1;
      const to = column?.channelIds.indexOf(String(over.id)) ?? -1;
      if (column && from >= 0 && to >= 0 && from !== to) {
        next = current.map((c) => (c === column ? { ...c, channelIds: arrayMove(c.channelIds, from, to) } : c));
      }
    }
    commit(next);
  };

  const add = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    const result = await createGroup(name).catch(() => null);
    if (!result?.ok) return toast.error(result?.message ?? "Das hat nicht geklappt.");
    setName("");
    await onChanged();
  };

  const activeChannel = active ? channel.get(active) : undefined;

  return (
    <div className="zf-screen flex flex-1 flex-col">
      <div className="flex flex-col gap-1.5 px-5 pt-1 pb-5 lg:flex-row lg:items-end lg:justify-between lg:px-12 lg:pt-9 lg:pb-7">
        <div>
          <h2 className={cn(display, "text-[28px] font-semibold tracking-[-0.6px] lg:text-4xl lg:tracking-[-1px]")}>Gruppen</h2>
          <p className="mt-1.5 text-[13px] leading-relaxed text-zinc-400 lg:mt-2 lg:text-[15px]">
            Zieh einen Kanal am Griff in eine andere Gruppe. Die Übersicht zeigt die Gruppen in dieser Reihenfolge.
          </p>
        </div>
        <form onSubmit={add} className="mt-3 flex gap-2 lg:mt-0">
          <label htmlFor="zf-group" className="sr-only">
            Name der neuen Gruppe
          </label>
          <input
            id="zf-group"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={40}
            placeholder="Neue Gruppe"
            autoComplete="off"
            className="h-11 min-w-0 flex-1 rounded-full border border-dashed border-[#2A2A32] bg-transparent px-4 text-sm text-zinc-100 outline-none placeholder:text-zinc-500 focus:border-solid focus:border-[#FF8A5B] lg:w-56 lg:flex-none"
          />
          <button
            type="submit"
            aria-label="Gruppe anlegen"
            className="flex size-11 flex-none items-center justify-center rounded-full border border-[#2A2A32] text-zinc-200 transition-colors hover:bg-[#17171C]"
          >
            <PlusIcon className="size-[18px]" aria-hidden="true" />
          </button>
        </form>
      </div>

      <DndContext
        id={dndId}
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={onDragStart}
        onDragOver={onDragOver}
        onDragEnd={onDragEnd}
        onDragCancel={() => {
          setDragging(null);
          setActive(null);
        }}
      >
        <div className="flex flex-col gap-4 px-5 pb-12 lg:grid lg:grid-cols-3 lg:items-start lg:gap-6 lg:px-12">
          {columns.map((column) => (
            <GroupColumn
              key={column.id}
              column={column}
              color={
                column.id === NONE ? NO_GROUP_COLOR : GROUP_COLORS[data.groups.findIndex((g) => g.id === column.id) % GROUP_COLORS.length]
              }
              channel={channel}
              dragging={Boolean(dragging)}
              onChanged={onChanged}
              actions={rowActions}
              days={data.groups.find((g) => g.id === column.id)?.days ?? ALL_DAYS}
              onDays={pro && column.id !== NONE ? (days) => setDays(column.id, days) : undefined}
            />
          ))}
        </div>
        <DragOverlay>{activeChannel && <Row channel={activeChannel} overlay />}</DragOverlay>
      </DndContext>
    </div>
  );
}

function GroupColumn({
  column,
  color,
  channel,
  dragging,
  onChanged,
  actions,
  days,
  onDays,
}: {
  column: Column;
  color: string;
  channel: Map<string, Channel>;
  dragging: boolean;
  onChanged: () => Promise<unknown>;
  actions: RowActions;
  days: number;
  onDays?: (days: number) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: column.id });
  const [editing, setEditing] = useState(false);
  // Long groups can be folded away; a folded group still takes channels.
  const [open, setOpen] = useState(true);
  const group = column.id !== NONE;

  const rename = async (value: string) => {
    setEditing(false);
    if (!value.trim() || value.trim() === column.name) return;
    const result = await renameGroup(column.id, value).catch(() => null);
    if (!result?.ok) toast.error(result?.message ?? "Das hat nicht geklappt.");
    await onChanged();
  };
  const remove = async () => {
    if (
      !(await confirmDialog({
        title: `Gruppe „${column.name}“ löschen?`,
        description: "Ihre Kanäle bleiben erhalten und stehen danach ohne Gruppe da.",
      }))
    )
      return;
    await deleteGroup(column.id).catch(() => toast.error("Das hat nicht geklappt."));
    await onChanged();
  };

  return (
    <section
      ref={setNodeRef}
      aria-label={column.name}
      className={cn(
        "flex flex-col gap-2 rounded-[18px] border border-dashed p-3 transition-colors lg:gap-2.5 lg:rounded-[22px] lg:p-[18px]",
        isOver ? "border-[#FF8A5B] bg-[#FF8A5B12]" : "border-[#1F1F26]",
        group && !isOver && "lg:bg-[#0E0E12]",
      )}
    >
      <div className="flex h-9 items-center gap-2 pl-1 lg:gap-2.5">
        <span className="size-2 flex-none rounded-full lg:size-2.5" style={{ background: color }} />
        {editing ? (
          <input
            autoFocus
            defaultValue={column.name}
            maxLength={40}
            aria-label="Name der Gruppe"
            onBlur={(event) => void rename(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") event.currentTarget.blur();
              if (event.key === "Escape") setEditing(false);
            }}
            className={cn(
              display,
              "h-9 min-w-0 flex-1 rounded-lg border border-[#2A2A32] bg-[#131318] px-2 text-base font-semibold outline-none focus:border-[#FF8A5B] lg:text-[19px]",
            )}
          />
        ) : (
          <button
            type="button"
            disabled={!group}
            onClick={() => setEditing(true)}
            title={group ? "Umbenennen" : undefined}
            className={cn(display, "min-w-0 truncate text-left text-base font-semibold lg:text-[19px]")}
          >
            {column.name}
          </button>
        )}
        <span className="flex-none text-xs text-zinc-600 lg:text-[13px]">{column.channelIds.length}</span>
        {!editing && (
          <div className="ml-auto flex flex-none">
            {group && (
              <button
                type="button"
                onClick={remove}
                aria-label={`Gruppe ${column.name} löschen`}
                className="flex size-9 items-center justify-center rounded-full text-zinc-600 hover:text-zinc-200"
              >
                <Trash2Icon className="size-4" aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setOpen(!open)}
              aria-expanded={open}
              aria-label={open ? `${column.name} zuklappen` : `${column.name} aufklappen`}
              className="flex size-9 items-center justify-center rounded-full text-zinc-500 hover:text-zinc-200"
            >
              <ChevronDownIcon className={cn("size-[18px] transition-transform", !open && "-rotate-90")} aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
      {onDays && open && (
        <div className="flex items-center gap-1 pb-1 pl-1" role="group" aria-label={`${column.name}: sichtbar an`}>
          <ProBadge className="mr-1" />
          {DAY_NAMES.map((name, i) => {
            const on = Boolean(days & (1 << i));
            return (
              <button
                key={name}
                type="button"
                aria-pressed={on}
                onClick={() => onDays(days ^ (1 << i))}
                className={cn(
                  "h-7 flex-1 rounded-md border text-[11px] font-semibold transition-colors",
                  on ? "border-[#FF8A5B66] bg-[#FF8A5B1A] text-[#FFB08F]" : "border-[#1F1F26] text-zinc-600",
                )}
              >
                {name}
              </button>
            );
          })}
        </div>
      )}
      {open && (
        <SortableContext items={column.channelIds} strategy={verticalListSortingStrategy}>
          {column.channelIds.map((id) => {
            const c = channel.get(id);
            return c ? <SortableRow key={id} channel={c} column={column.id} actions={actions} /> : null;
          })}
        </SortableContext>
      )}
      {!open && dragging && (
        <div className={cn("flex h-11 items-center justify-center text-[13px]", isOver ? "text-[#FF8A5B]" : "text-zinc-600")}>
          Hier ablegen
        </div>
      )}
      {open && column.channelIds.length === 0 && (
        <div className={cn("flex h-14 items-center justify-center text-[13px]", isOver ? "text-[#FF8A5B]" : "text-zinc-600")}>
          {dragging ? "Hier ablegen" : "Noch kein Kanal"}
        </div>
      )}
    </section>
  );
}

type RowActions = {
  targets: { id: string; name: string }[];
  moveTo: (id: string, groupId: string) => void;
  setFavorite: (channel: Channel) => void;
  remove: (channel: Channel) => void;
  pro: boolean;
  setMinDuration: (channel: Channel, seconds: number) => void;
};

const MIN_LENGTHS = [0, 300, 600, 1200, 1800];

function SortableRow({ channel, column, actions }: { channel: Channel; column: string; actions: RowActions }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: channel.id });
  return (
    <div ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }} className={cn(isDragging && "opacity-40")}>
      <Row
        channel={channel}
        column={column}
        actions={actions}
        handle={{ ref: setActivatorNodeRef, props: { ...attributes, ...listeners } }}
      />
    </div>
  );
}

const iconButton = "flex size-9 flex-none items-center justify-center rounded-full transition-colors hover:bg-[#1F1F26]";

// A channel: grip to drag, picture and name, then favourite, move to another
// group (a menu, easier than dragging through a long list) and remove.
function Row({
  channel,
  column,
  actions,
  handle,
  overlay,
}: {
  channel: Channel;
  column?: string;
  actions?: RowActions;
  handle?: { ref: (node: HTMLElement | null) => void; props: React.HTMLAttributes<HTMLElement> };
  overlay?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex h-[52px] items-center gap-2 rounded-xl border bg-[#131318] pr-1 lg:h-[56px] lg:gap-2.5 lg:rounded-[14px] lg:pr-1.5",
        channel.favorite ? "border-[#FF8A5B4D]" : "border-[#1F1F26]",
        overlay && "cursor-grabbing border-[#FF8A5B] shadow-[0_16px_40px_#00000099]",
      )}
    >
      <button
        type="button"
        ref={handle?.ref}
        {...handle?.props}
        aria-label={`${channel.title} ziehen`}
        className="flex h-full w-9 flex-none cursor-grab touch-none items-center justify-center text-zinc-600 hover:text-zinc-300 active:cursor-grabbing"
      >
        <GripVerticalIcon className="size-[18px]" aria-hidden="true" />
      </button>
      <Avatar channel={channel} title={channel.title} className="size-8 text-sm lg:size-9 lg:text-[15px]" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-medium lg:text-[15px]">{channel.title}</span>
        <span className="text-[11px] text-zinc-600">
          {channel.enabled ? `${channel.videoCount} Videos` : "pausiert"}
          {actions?.pro && channel.minDurationS > 0 && <span className="text-[#FFB08F]"> · ab {channel.minDurationS / 60} Min</span>}
        </span>
      </span>
      {actions && (
        <>
          {actions.pro && (
            <span
              className={cn(
                iconButton,
                "relative text-[11px] font-bold",
                channel.minDurationS ? "text-[#FF8A5B]" : "text-zinc-600 hover:text-zinc-300",
              )}
              title="Mindestlänge"
            >
              {channel.minDurationS ? `≥${channel.minDurationS / 60}` : "≥"}
              <select
                value={MIN_LENGTHS.includes(channel.minDurationS) ? channel.minDurationS : 0}
                onChange={(event) => actions.setMinDuration(channel, Number(event.target.value))}
                aria-label={`${channel.title}: nur Videos ab`}
                className="absolute inset-0 cursor-pointer opacity-0"
              >
                {MIN_LENGTHS.map((s) => (
                  <option key={s} value={s}>
                    {s === 0 ? "Alle Längen" : `Nur ab ${s / 60} Min`}
                  </option>
                ))}
              </select>
            </span>
          )}
          {actions.pro && (
            <button
              type="button"
              onClick={() => actions.setFavorite(channel)}
              aria-pressed={channel.favorite}
              aria-label={`${channel.title} als Favorit`}
              className={cn(iconButton, channel.favorite ? "text-[#FF8A5B]" : "text-zinc-600 hover:text-zinc-300")}
            >
              <StarIcon className={cn("size-[17px]", channel.favorite && "fill-current")} aria-hidden="true" />
            </button>
          )}
          <span className={cn(iconButton, "relative text-zinc-600 focus-within:text-zinc-200 hover:text-zinc-300")}>
            <ArrowRightLeftIcon className="size-4" aria-hidden="true" />
            <select
              value={column}
              onChange={(event) => actions.moveTo(channel.id, event.target.value)}
              aria-label={`${channel.title} in Gruppe verschieben`}
              className="absolute inset-0 cursor-pointer opacity-0"
            >
              {actions.targets.map((target) => (
                <option key={target.id} value={target.id}>
                  {target.name}
                </option>
              ))}
            </select>
          </span>
          <button
            type="button"
            onClick={() => actions.remove(channel)}
            aria-label={`${channel.title} entfernen`}
            className={cn(iconButton, "text-zinc-600 hover:text-red-300")}
          >
            <Trash2Icon className="size-4" aria-hidden="true" />
          </button>
        </>
      )}
    </div>
  );
}
