"use client";

import { ArrowDownIcon, ArrowUpIcon, PlusIcon, Redo2Icon, Trash2Icon, Undo2Icon } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { cn } from "@/lib/utils";
import { ArtPanel } from "./art";
import {
  blocksOf,
  checks,
  colors,
  columnPoints,
  EMPTY,
  laneKinds,
  letter,
  limits,
  MAX_LANES,
  maxScore,
  rowBonusKinds,
  rowLetter,
  type ArtSlot,
  type Lane,
  type RowBonus,
  type LaneKind,
  themes,
  type Sheet,
  type ThemeId,
} from "./data";
import { SheetSvg } from "./sheet-svg";
import { StickerPanel } from "./stickers";
import { CartoonDiamond } from "./symbols";
import { ThemedBomb, ThemedBox, ThemedHeart, ThemedStar } from "./themes";
import { Choice, display, Heading, Panel, Segmented, Stepper } from "./ui";

type Mark = "stars" | "gold" | "diamonds";
type SettingsTab = "spiel" | "leisten" | "aussehen" | "sticker";
type Tool = number | Mark;

const marks: { id: Mark; name: string; hint: string; show: (sheet: Sheet) => boolean }[] = [
  { id: "stars", name: "Stern", hint: "Kästchen antippen setzt oder entfernt einen Stern.", show: () => true },
  {
    id: "gold",
    name: "Goldwürfel",
    hint: "Kästchen antippen setzt oder entfernt ein goldenes Würfelfeld.",
    show: (sheet) => sheet.variant === "sogut" || sheet.gold.length > 0,
  },
  {
    id: "diamonds",
    name: "Diamant",
    hint: "Kästchen antippen setzt oder entfernt einen Diamanten.",
    show: (sheet) => sheet.variant === "xmal" || sheet.diamonds.length > 0,
  },
];

// Paint boxes by hand: pick a colour (or "Ohne Farbe" to clear) and tap or
// drag over boxes, or a mark (star, golden die, diamond) to set and remove it. Tapping a column letter
// makes it the start column. The panel says whether the sheet still plays well.
export function SheetEditor({ sheet, onChange }: { sheet: Sheet; onChange: (sheet: Sheet) => void }) {
  const [tool, setTool] = useState<Tool>(0);
  const [past, setPast] = useState<Sheet[]>([]);
  const [future, setFuture] = useState<Sheet[]>([]);
  const latest = useRef(sheet);
  const painting = useRef<Sheet | null>(null);
  const [sticker, setSticker] = useState<number | null>(null);
  const [tab, setTab] = useState<SettingsTab>("spiel");
  // Dragging a sticker: where the pointer and the sticker started, and the sheet before.
  const dragging = useRef<{ index: number; from: { x: number; y: number }; origin: { x: number; y: number }; before: Sheet } | null>(null);
  useLayoutEffect(() => {
    latest.current = sheet;
  }, [sheet]);

  const commit = useCallback(
    (next: Sheet, remember = true) => {
      if (remember) {
        setPast((list) => [...list.slice(-59), latest.current]);
        setFuture([]);
      }
      latest.current = next;
      onChange(next);
    },
    [onChange],
  );

  const undo = useCallback(() => {
    const previous = past.at(-1);
    if (!previous) return;
    setPast(past.slice(0, -1));
    setFuture([latest.current, ...future].slice(0, 60));
    latest.current = previous;
    onChange(previous);
  }, [past, future, onChange]);

  const redo = useCallback(() => {
    const next = future[0];
    if (!next) return;
    setFuture(future.slice(1));
    setPast([...past, latest.current].slice(-60));
    latest.current = next;
    onChange(next);
  }, [past, future, onChange]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.target as HTMLElement).closest("input, textarea, select")) return;
      if (!(event.metaKey || event.ctrlKey)) return;
      const key = event.key.toLowerCase();
      if (key === "z" || key === "y") {
        event.preventDefault();
        if (key === "y" || event.shiftKey) redo();
        else undo();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo]);

  function paint(cell: number) {
    const current = latest.current;
    if (typeof tool !== "number" || current.cells[cell] === tool) return;
    commit({ ...current, cells: current.cells.map((value, i) => (i === cell ? tool : value)) }, false);
  }

  function onCellDown(cell: number, event: PointerEvent) {
    if (event.button !== 0) return;
    const current = latest.current;
    if (typeof tool !== "number") {
      const list = current[tool];
      const next = list.includes(cell) ? list.filter((entry) => entry !== cell) : [...list, cell].sort((a, b) => a - b);
      commit({ ...current, [tool]: next });
      return;
    }
    painting.current = current;
    (event.currentTarget as SVGElement).ownerSVGElement?.setPointerCapture(event.pointerId);
    paint(cell);
  }

  // The pointer's position in sheet units.
  function sheetPoint(svg: SVGSVGElement, event: PointerEvent) {
    const point = svg.createSVGPoint();
    point.x = event.clientX;
    point.y = event.clientY;
    const matrix = svg.getScreenCTM();
    return matrix ? point.matrixTransform(matrix.inverse()) : { x: 0, y: 0 };
  }

  function onStickerDown(index: number, event: PointerEvent) {
    if (event.button !== 0) return;
    const svg = (event.currentTarget as SVGElement).ownerSVGElement;
    const current = latest.current;
    const placed = current.stickers[index];
    if (!svg || !placed) return;
    event.stopPropagation();
    svg.setPointerCapture(event.pointerId);
    dragging.current = { index, from: sheetPoint(svg, event), origin: { x: placed.x, y: placed.y }, before: current };
  }

  // A row bonus (Noch mal so gut!): tapping switches special die → bomb → heart.
  function cycleRowBonus(row: number, event: PointerEvent) {
    if (event.button !== 0) return;
    const current = latest.current;
    const next = rowBonusKinds[(rowBonusKinds.indexOf(current.rowBonuses[row]) + 1) % rowBonusKinds.length];
    commit({ ...current, rowBonuses: current.rowBonuses.map((kind, i) => (i === row ? next : kind)) });
  }

  function onMove(event: PointerEvent<SVGSVGElement>) {
    const drag = dragging.current;
    if (drag) {
      const point = sheetPoint(event.currentTarget, event);
      const current = latest.current;
      const x = Math.round((drag.origin.x + point.x - drag.from.x) * 10) / 10;
      const y = Math.round((drag.origin.y + point.y - drag.from.y) * 10) / 10;
      commit({ ...current, stickers: current.stickers.map((entry, i) => (i === drag.index ? { ...entry, x, y } : entry)) }, false);
      return;
    }
    if (!painting.current) return;
    const target = document.elementFromPoint(event.clientX, event.clientY)?.closest("[data-cell]");
    if (target) paint(Number(target.getAttribute("data-cell")));
  }

  function onUp() {
    // One drag is one undo step.
    const drag = dragging.current;
    dragging.current = null;
    if (drag && drag.before !== latest.current) {
      setPast((list) => [...list.slice(-59), drag.before]);
      setFuture([]);
    }
    // One stroke is one undo step.
    const before = painting.current;
    painting.current = null;
    if (before && before !== latest.current) {
      setPast((list) => [...list.slice(-59), before]);
      setFuture([]);
    }
  }

  // A box in a row under the columns: tap adds or removes it; with the
  // golden die chosen, tap puts a golden die behind it or takes it away.
  function toggleLaneBox(lane: number, col: number, event: PointerEvent) {
    if (event.button !== 0) return;
    const current = latest.current;
    const toggle = (list: number[]) => (list.includes(col) ? list.filter((value) => value !== col) : [...list, col].sort((a, b) => a - b));
    commit({
      ...current,
      lanes: current.lanes.map((entry, i) =>
        i !== lane ? entry : tool === "gold" && !entry.skip.includes(col) ? { ...entry, gold: toggle(entry.gold) } : { ...entry, skip: toggle(entry.skip) },
      ),
    });
  }

  function setStart(col: number) {
    if (col === sheet.start) return;
    // Golden dice under the old start column move along.
    const lanes = sheet.lanes.map((lane) =>
      lane.gold.includes(sheet.start) ? { ...lane, gold: [...new Set(lane.gold.map((value) => (value === sheet.start ? col : value)))].sort((a, b) => a - b) } : lane,
    );
    commit({ ...sheet, start: col, points: columnPoints(sheet.cols, col, sheet.variant), lanes });
  }

  const results = useMemo(() => checks(sheet), [sheet]);
  const tooBig = useMemo(
    () => new Set(blocksOf(sheet).filter((block) => block.cells.length > 6).flatMap((block) => block.cells)),
    [sheet],
  );
  const counts = colors.map((_, c) => sheet.cells.filter((value) => value === c).length);
  const fair = Math.floor(sheet.cells.length / colors.length);
  const toolButton = (active: boolean) =>
    cn(
      "flex h-11 cursor-pointer items-center gap-1.5 rounded-xl border-2 pr-2.5 pl-1.5 text-[13px] font-extrabold transition-colors",
      active ? "border-[#ff9a2e] bg-(--nm-chosen)" : "border-(--nm-line) bg-(--nm-field) hover:border-(--nm-line-hover)",
    );
  // Applied to the latest sheet, so changes that land after an await (an
  // upload) don't undo what happened meanwhile.
  const set = (patch: Partial<Sheet>) => commit({ ...latest.current, ...patch });
  const setArt = (slot: ArtSlot, url: string | null) => {
    const art = { ...latest.current.art };
    if (url) art[slot] = url;
    else delete art[slot];
    set({ art });
  };
  const setStickers = (update: Sheet["stickers"] | ((current: Sheet["stickers"]) => Sheet["stickers"])) => {
    const stickers = typeof update === "function" ? update(latest.current.stickers) : update;
    set({ stickers });
    return stickers;
  };
  // The own theme's slots: the box, heart and bomb only where the game has them.
  const sogut = sheet.variant === "sogut";
  const ownSlots: ArtSlot[] = [
    ...(marks[1].show(sheet) || sheet.art.gold ? (["gold"] as const) : []),
    "star",
    ...(sogut || sheet.art.heart ? (["heart", "bomb"] as const) : []),
    ...(marks[2].show(sheet) || sheet.art.diamond ? (["diamond"] as const) : []),
  ];

  const allOk = results.every((result) => result.ok);
  const settingsTabs: { id: SettingsTab; name: string; count?: number }[] = [
    { id: "spiel", name: "Spiel" },
    { id: "leisten", name: "Leisten", count: sheet.lanes.length },
    { id: "aussehen", name: "Aussehen" },
    { id: "sticker", name: "Sticker", count: sheet.stickers.length },
  ];

  // The sheet with its tools stays in view on the left; the settings sit on
  // the right in four tabs, each short enough to need no scrolling.
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_400px]">
      <div className="flex min-w-0 flex-col gap-3 lg:sticky lg:top-4">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2 rounded-[18px] border border-(--nm-line) bg-(--nm-panel) p-2.5">
          <div role="toolbar" aria-label="Werkzeuge" className="flex flex-wrap gap-1.5">
            {colors.map((color, c) => (
              <button key={color.name} type="button" aria-pressed={tool === c} onClick={() => setTool(c)} className={toolButton(tool === c)}>
                <span className="size-6 rounded-[6px]" style={{ background: color.fill }} />
                {color.name}
                <span
                  title="Kästchen in dieser Farbe"
                  className={cn(
                    "rounded-md bg-(--nm-sunken) px-1.5 py-0.5 text-xs tabular-nums",
                    Math.abs(counts[c] - fair) > 1 ? "text-(--nm-warn)" : "text-(--nm-muted)",
                  )}
                >
                  {counts[c]}
                </span>
              </button>
            ))}
            <button type="button" aria-pressed={tool === EMPTY} onClick={() => setTool(EMPTY)} className={toolButton(tool === EMPTY)}>
              <span className="size-6 rounded-[6px] border-2 border-dashed border-(--nm-faint) bg-white" />
              Ohne Farbe
            </button>
            {marks
              .filter((mark) => mark.show(sheet))
              .map((mark) => (
                <button key={mark.id} type="button" aria-pressed={tool === mark.id} onClick={() => setTool(mark.id)} className={toolButton(tool === mark.id)}>
                  <span className="flex size-6 items-center justify-center rounded-[6px] bg-[#2f363d]">
                    <MarkIcon mark={mark.id} theme={sheet.theme} />
                  </span>
                  {mark.name}
                </button>
              ))}
          </div>
          <div className="flex gap-1.5">
            <button type="button" aria-label="Rückgängig" onClick={undo} disabled={past.length === 0} className={historyButton}>
              <Undo2Icon />
            </button>
            <button type="button" aria-label="Wiederholen" onClick={redo} disabled={future.length === 0} className={historyButton}>
              <Redo2Icon />
            </button>
          </div>
        </div>

        <div className="overflow-x-auto rounded-[22px] border border-(--nm-line) bg-(--nm-well) p-3 sm:p-4">
          <SheetSvg
            sheet={sheet}
            highlight={tooBig}
            // Small screens scroll sideways; next to the settings it fits the column.
            className="block h-auto w-full min-w-(--sheet-min) touch-none select-none lg:min-w-0"
            style={{ "--sheet-min": `${sheet.cols * 2.6}rem` } as CSSProperties}
            onCellDown={onCellDown}
            onHeaderDown={(col) => setStart(col)}
            onLaneDown={toggleLaneBox}
            onRowBonusDown={cycleRowBonus}
            onStickerDown={onStickerDown}
            selectedSticker={sticker}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
          />
        </div>

        <details key={allOk ? "ok" : "warn"} open={!allOk} className="rounded-[16px] border border-(--nm-line) bg-(--nm-panel) px-4 py-3">
          <summary className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 text-sm font-extrabold">
            <span
              className={cn(
                "flex size-[22px] shrink-0 items-center justify-center rounded-full text-[13px] font-black text-[#111417]",
                allOk ? "bg-[#8cc63f]" : "bg-[#ffcf2e]",
              )}
            >
              {allOk ? "✓" : "!"}
            </span>
            {allOk ? "Spielbar" : `${results.filter((result) => !result.ok).length} Hinweise`}
            <span className="font-bold text-(--nm-muted)">
              Startspalte {letter(sheet.start)} · höchstens {maxScore(sheet)} Punkte
            </span>
          </summary>
          <ul className="mt-2.5 flex flex-col gap-1.5">
            {results.map((result) => (
              <li key={result.text} className="flex items-start gap-2 text-[13.5px] leading-snug">
                <span className={cn("font-black", result.ok ? "text-(--nm-ok)" : "text-(--nm-warn)")}>{result.ok ? "✓" : "!"}</span>
                {result.text}
              </li>
            ))}
          </ul>
        </details>

        <p className="text-[13px] font-semibold text-(--nm-muted)">
          {tool === EMPTY
            ? "Über Kästchen wischen nimmt ihnen die Farbe."
            : typeof tool === "number"
              ? "Farbe wählen und über Kästchen wischen."
              : marks.find((mark) => mark.id === tool)!.hint}{" "}
          Buchstabe oben = Startspalte · Kästchen in den Leisten antippen = weg/da · Zeilenbonus antippen = wechseln.
        </p>
      </div>

      <aside className="flex min-w-0 flex-col gap-3">
        <div role="tablist" aria-label="Einstellungen" className="grid grid-cols-4 gap-1 rounded-xl bg-(--nm-panel) p-1">
          {settingsTabs.map((entry) => (
            <button
              key={entry.id}
              type="button"
              role="tab"
              aria-selected={tab === entry.id}
              onClick={() => setTab(entry.id)}
              className={cn(
                "flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-[9px] px-2 text-sm font-extrabold transition-colors",
                tab === entry.id ? "bg-[#ff9a2e] text-[#1a1205]" : "text-(--nm-text-soft) hover:bg-(--nm-hover)",
              )}
            >
              {entry.name}
              {entry.count ? <span className="rounded-md bg-black/10 px-1.5 text-xs tabular-nums">{entry.count}</span> : null}
            </button>
          ))}
        </div>

        {tab === "spiel" && (
          <>
            <Panel className="grid grid-cols-2 gap-3">
              <Stepper label="Farbe zuerst" value={sheet.bonus[0]} min={0} max={20} onChange={(value) => set({ bonus: [value, sheet.bonus[1]] })} />
              <Stepper label="Farbe später" value={sheet.bonus[1]} min={0} max={20} onChange={(value) => set({ bonus: [sheet.bonus[0], value] })} />
              <Stepper label="Joker" value={sheet.jokers} {...limits.jokers} onChange={(jokers) => set({ jokers })} />
              <Stepper label="Stern leer" value={sheet.starPenalty} min={0} max={10} shown={`−${sheet.starPenalty}`} onChange={(starPenalty) => set({ starPenalty })} />
              {sheet.variant === "sogut" && (
                <>
                  <Stepper label="Herzen" value={sheet.hearts} {...limits.hearts} onChange={(hearts) => set({ hearts })} />
                  <Stepper label="Sonderwürfel" value={sheet.specials} {...limits.specials} onChange={(specials) => set({ specials })} />
                  <Stepper label="Volle Zeile" value={sheet.rowScore} min={0} max={20} onChange={(rowScore) => set({ rowScore })} />
                </>
              )}
              {sheet.variant === "xmal" && (
                <>
                  <Stepper label="Pass-Felder" value={sheet.passes} {...limits.passes} onChange={(passes) => set({ passes })} />
                  <Stepper label="X-Chips" value={sheet.chips} {...limits.chips} onChange={(chips) => set({ chips })} />
                </>
              )}
            </Panel>
            {sheet.scoring && (
              <Panel>
                <Segmented
                  label="Name & Datum unter TOTAL"
                  value={sheet.nameDate ? "an" : "aus"}
                  options={[
                    { id: "an", name: "An" },
                    { id: "aus", name: "Aus" },
                  ]}
                  onChange={(value) => set({ nameDate: value === "an" })}
                />
              </Panel>
            )}
            {sheet.rowBonuses.length > 0 && <RowBonusPanel sheet={sheet} onChange={(rowBonuses) => set({ rowBonuses })} />}
          </>
        )}

        {tab === "leisten" && <LanesPanel sheet={sheet} onChange={(lanes) => set({ lanes })} />}

        {tab === "aussehen" && (
          <>
            <ThemePanel value={sheet.theme} art={sheet.art} onChange={(theme) => set({ theme })} />
            {sheet.theme === "eigenes" && (
              <ArtPanel
                sheet={sheet}
                slots={ownSlots}
                title="Eigenes Theme"
                hint="Für jedes Symbol ein Foto hochladen und zuschneiden oder selbst zeichnen. Ohne Bild bleibt das Original-Symbol."
                onChange={setArt}
              />
            )}
            <ArtPanel
              sheet={sheet}
              slots={["background"]}
              title="Hintergrund"
              hint="Ein eigenes Bild hinter den Kästchen, passt zu jedem Theme."
              onChange={setArt}
            />
          </>
        )}

        {tab === "sticker" && <StickerPanel sheet={sheet} selected={sticker} onSelect={setSticker} onChange={setStickers} />}
      </aside>
    </div>
  );
}

const historyButton =
  "flex size-11 cursor-pointer items-center justify-center rounded-xl border border-(--nm-line-strong) bg-(--nm-field) text-(--nm-text-soft) hover:bg-(--nm-hover) disabled:cursor-default disabled:text-(--nm-faint) [&_svg]:size-5";

function MarkIcon({ mark, theme }: { mark: Mark; theme: ThemeId }) {
  return (
    <svg width="22" height="22" viewBox="0 0 100 100" aria-hidden="true">
      {mark === "gold" ? (
        <ThemedBox theme={theme} cx={50} cy={50} size={100} />
      ) : mark === "diamonds" ? (
        <CartoonDiamond cx={50} cy={50} size={100} />
      ) : (
        <ThemedStar theme={theme} cx={50} cy={50} size={92} />
      )}
    </svg>
  );
}

// Noch mal so gut!: the bonus of every row (P, Q, …) for the first to complete it.
const rowBonusNames: Record<RowBonus, string> = { wuerfel: "Würfel", bombe: "Bombe", herz: "Herz" };

function RowBonusPanel({ sheet, onChange }: { sheet: Sheet; onChange: (rowBonuses: RowBonus[]) => void }) {
  const symbols = sheet.theme === "eigenes" ? "original" : sheet.theme;
  const next = (kind: RowBonus) => rowBonusKinds[(rowBonusKinds.indexOf(kind) + 1) % rowBonusKinds.length];
  return (
    <Panel>
      <Heading className="mb-1">Zeilenbonus</Heading>
      <p className="mb-3 text-sm font-semibold text-(--nm-muted)">Für den Ersten mit voller Zeile. Antippen wechselt Würfel → Bombe → Herz.</p>
      <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${sheet.rowBonuses.length}, minmax(0, 1fr))` }}>
        {sheet.rowBonuses.map((bonus, row) => (
          <button
            key={row}
            type="button"
            aria-label={`Zeile ${rowLetter(sheet, row)}: ${rowBonusNames[bonus]}, antippen für ${rowBonusNames[next(bonus)]}`}
            onClick={() => onChange(sheet.rowBonuses.map((entry, i) => (i === row ? next(entry) : entry)))}
            className="flex cursor-pointer flex-col items-center gap-1 rounded-xl border-2 border-(--nm-line) bg-(--nm-field) py-1.5 hover:border-[#ff9a2e]"
          >
            <span className={cn(display, "text-base")}>{rowLetter(sheet, row)}</span>
            <svg width="26" height="26" viewBox="0 0 100 100" aria-hidden="true">
              {bonus === "wuerfel" && <ThemedBox theme={symbols} cx={50} cy={50} size={96} />}
              {bonus === "bombe" && <ThemedBomb theme={symbols} cx={50} cy={50} size={100} />}
              {bonus === "herz" && <ThemedHeart theme={symbols} cx={50} cy={52} size={96} />}
            </svg>
          </button>
        ))}
      </div>
    </Panel>
  );
}

// Themes swap the box, star, heart and bomb of the whole sheet (themes.tsx).
function ThemePanel({ value, art, onChange }: { value: ThemeId; art: Sheet["art"]; onChange: (theme: ThemeId) => void }) {
  // "Eigenes" previews the uploaded pictures (an empty dashed square for a slot without one).
  const own = (["gold", "star", "heart", "bomb"] as const).map((slot, i) => ({ slot, url: art[slot], x: 50 + i * 100 }));
  return (
    <Panel>
      <Heading className="mb-3">Theme</Heading>
      <div className="grid grid-cols-2 gap-2">
        {themes.map((theme) => (
          <Choice key={theme.id} active={value === theme.id} onClick={() => onChange(theme.id)} className="items-center gap-1.5">
            <svg viewBox="0 0 400 100" className="h-8 w-32 rounded-md bg-[#cfd3d7]" aria-hidden="true">
              {theme.id === "eigenes" ? (
                own.map(({ slot, url, x }) =>
                  url ? (
                    <image key={slot} href={url} x={x - 40} y={10} width={80} height={80} preserveAspectRatio="xMidYMid meet" />
                  ) : (
                    <rect key={slot} x={x - 32} y={18} width={64} height={64} rx={12} fill="none" stroke="#7d848b" strokeWidth={5} strokeDasharray="10 8" />
                  ),
                )
              ) : (
                <>
                  <ThemedBox theme={theme.id} cx={50} cy={50} size={80} />
                  <rect x={115} y={12} width={76} height={76} rx={12} fill="#ef3f80" stroke="#16191c" strokeWidth={3} />
                  <ThemedStar theme={theme.id} cx={153} cy={50} size={62} />
                  <ThemedHeart theme={theme.id} cx={250} cy={52} size={80} />
                  <ThemedBomb theme={theme.id} cx={350} cy={50} size={84} />
                </>
              )}
            </svg>
            <span className="text-sm font-extrabold">{theme.name}</span>
          </Choice>
        ))}
      </div>
    </Panel>
  );
}

// The rows of boxes under the columns: add one (e.g. empty boxes to write
// in), change its kind, move it, remove it, or fill it in every column or
// only under the start column. Single boxes are tapped on the sheet.
function LanesPanel({ sheet, onChange }: { sheet: Sheet; onChange: (lanes: Lane[]) => void }) {
  const lanes = sheet.lanes;
  const update = (i: number, patch: Partial<Lane>) => onChange(lanes.map((lane, j) => (j === i ? { ...lane, ...patch } : lane)));
  const move = (i: number, by: number) => {
    const next = [...lanes];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    onChange(next);
  };
  const allCols = Array.from({ length: sheet.cols }, (_, col) => col);
  const small =
    "flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-(--nm-line-strong) bg-(--nm-field) text-(--nm-text-soft) hover:bg-(--nm-hover) disabled:cursor-default disabled:opacity-35 [&_svg]:size-4";
  const chip =
    "cursor-pointer rounded-full border border-(--nm-line-strong) bg-(--nm-field) px-3 py-1.5 text-xs font-extrabold text-(--nm-text-soft) hover:bg-(--nm-hover)";

  return (
    <Panel>
      <Heading className="mb-1">Leisten unten</Heading>
      <p className="mb-3 text-sm font-semibold text-(--nm-muted)">Kästchenreihen unter den Spalten. Einzelne Kästchen tippst du im Blatt an.</p>
      <ul className="flex flex-col gap-2.5">
        {lanes.map((lane, i) => (
          <li key={i} className="flex flex-col gap-2 rounded-xl bg-(--nm-field) p-2.5">
            <div className="flex items-center gap-1.5">
              <select
                aria-label={`Leiste ${i + 1}`}
                value={lane.kind}
                onChange={(event) => update(i, { kind: event.target.value as LaneKind })}
                className="h-9 min-w-0 flex-1 cursor-pointer rounded-lg border border-(--nm-line-strong) bg-(--nm-panel) px-2 text-sm font-extrabold text-(--nm-text)"
              >
                {laneKinds.map((kind) => (
                  <option key={kind.id} value={kind.id}>
                    {kind.name}
                  </option>
                ))}
              </select>
              <button type="button" aria-label="Nach oben" className={small} disabled={i === 0} onClick={() => move(i, -1)}>
                <ArrowUpIcon />
              </button>
              <button type="button" aria-label="Nach unten" className={small} disabled={i === lanes.length - 1} onClick={() => move(i, 1)}>
                <ArrowDownIcon />
              </button>
              <button
                type="button"
                aria-label="Leiste entfernen"
                className={cn(small, "text-(--nm-danger)")}
                onClick={() => onChange(lanes.filter((_, j) => j !== i))}
              >
                <Trash2Icon />
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-bold text-(--nm-muted)">
                {sheet.cols - lane.skip.length} von {sheet.cols} Kästchen
              </span>
              <button type="button" className={chip} onClick={() => update(i, { skip: [] })}>
                Alle
              </button>
              <button type="button" className={chip} onClick={() => update(i, { skip: allCols.filter((col) => col !== sheet.start) })}>
                Nur Startspalte {letter(sheet.start)}
              </button>
            </div>
          </li>
        ))}
      </ul>
      {lanes.length < MAX_LANES && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {laneKinds.map((kind) => (
            <button
              key={kind.id}
              type="button"
              className={cn(chip, "inline-flex items-center gap-1 [&_svg]:size-3.5")}
              onClick={() => onChange([...lanes, { kind: kind.id, skip: [], gold: [] }])}
            >
              <PlusIcon /> {kind.name}
            </button>
          ))}
        </div>
      )}
    </Panel>
  );
}
