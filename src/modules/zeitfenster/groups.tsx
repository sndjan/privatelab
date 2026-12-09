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
import { ChevronLeftIcon, GripVerticalIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useId, useState } from "react";
import { toast } from "sonner";
import { confirmDialog } from "@/components/confirm-dialog";
import { dataQuery } from "@/lib/query/data";
import { cn } from "@/lib/utils";
import { createGroup, deleteGroup, renameGroup, saveLayout } from "./actions";
import type { Channel, ZeitfensterState } from "./loaders";
import { GROUP_COLORS, NO_GROUP_COLOR, tintFor } from "./overview";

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
export function GroupsScreen({
  data,
  onBack,
  onChanged,
}: {
  data: ZeitfensterState;
  onBack: () => void;
  onChanged: () => Promise<unknown>;
}) {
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
      <div className="flex h-[60px] items-center justify-between border-[#16161B] pr-5 pl-2 lg:h-[76px] lg:border-b lg:px-12">
        <button
          type="button"
          onClick={onBack}
          className="flex h-11 items-center gap-1.5 rounded-full pr-3 text-sm font-medium text-zinc-300 hover:text-zinc-100 lg:gap-2"
        >
          <ChevronLeftIcon className="size-[22px] lg:size-5" aria-hidden="true" />
          Zurück
        </button>
        <span className="text-[13px] text-zinc-400 lg:text-sm">Einstellungen</span>
      </div>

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
            />
          ))}
        </div>
        <DragOverlay>{activeChannel && <Row channel={activeChannel} tint={tintFor(activeChannel.id)} overlay />}</DragOverlay>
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
}: {
  column: Column;
  color: string;
  channel: Map<string, Channel>;
  dragging: boolean;
  onChanged: () => Promise<unknown>;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: column.id });
  const [editing, setEditing] = useState(false);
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
        {group && !editing && (
          <button
            type="button"
            onClick={remove}
            aria-label={`Gruppe ${column.name} löschen`}
            className="ml-auto flex size-9 flex-none items-center justify-center rounded-full text-zinc-600 hover:text-zinc-200"
          >
            <Trash2Icon className="size-4" aria-hidden="true" />
          </button>
        )}
      </div>
      <SortableContext items={column.channelIds} strategy={verticalListSortingStrategy}>
        {column.channelIds.map((id) => {
          const c = channel.get(id);
          return c ? <SortableRow key={id} channel={c} tint={tintFor(id)} /> : null;
        })}
      </SortableContext>
      {column.channelIds.length === 0 && (
        <div className={cn("flex h-14 items-center justify-center text-[13px]", isOver ? "text-[#FF8A5B]" : "text-zinc-600")}>
          {dragging ? "Hier ablegen" : "Noch kein Kanal"}
        </div>
      )}
    </section>
  );
}

function SortableRow({ channel, tint }: { channel: Channel; tint: string }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: channel.id });
  return (
    <div ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }} className={cn(isDragging && "opacity-40")}>
      <Row channel={channel} tint={tint} handle={{ ref: setActivatorNodeRef, props: { ...attributes, ...listeners } }} />
    </div>
  );
}

function Row({
  channel,
  tint,
  handle,
  overlay,
}: {
  channel: Channel;
  tint: string;
  handle?: { ref: (node: HTMLElement | null) => void; props: React.HTMLAttributes<HTMLElement> };
  overlay?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex h-[52px] items-center gap-2.5 rounded-xl border border-[#1F1F26] bg-[#131318] pr-3 lg:h-[58px] lg:gap-3 lg:rounded-[14px]",
        overlay && "cursor-grabbing border-[#FF8A5B] shadow-[0_16px_40px_#00000099]",
      )}
    >
      <button
        type="button"
        ref={handle?.ref}
        {...handle?.props}
        aria-label={`${channel.title} verschieben`}
        className="flex h-full w-10 flex-none cursor-grab touch-none items-center justify-center text-zinc-600 hover:text-zinc-300 active:cursor-grabbing"
      >
        <GripVerticalIcon className="size-[18px]" aria-hidden="true" />
      </button>
      <span
        className={cn(
          display,
          "flex size-8 flex-none items-center justify-center rounded-full text-sm font-bold text-white lg:size-9 lg:text-[15px]",
        )}
        style={{ background: tint }}
        aria-hidden="true"
      >
        {channel.title.slice(0, 1).toUpperCase()}
      </span>
      <span className="min-w-0 flex-1 truncate text-sm font-medium lg:text-[15px]">{channel.title}</span>
      <span className="flex-none text-xs text-zinc-600">{channel.enabled ? `${channel.videoCount} Videos` : "aus"}</span>
    </div>
  );
}
