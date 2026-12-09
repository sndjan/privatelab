"use client";

import { ChevronLeftIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { GroupsScreen } from "./groups";
import type { ZeitfensterState } from "./loaders";
import { AccountPanel, PresetsPanel, ProBadge, ProTeaser, RulesPanel } from "./pro";

const display = "font-[family-name:var(--font-zf-display)]";

export type SettingsTab = "channels" | "rules" | "presets" | "account";
const TABS: { id: SettingsTab; label: string; pro?: boolean }[] = [
  { id: "channels", label: "Kanäle" },
  { id: "rules", label: "Regeln", pro: true },
  { id: "presets", label: "Presets", pro: true },
  { id: "account", label: "Account" },
];

// Settings: channels and groups, the Pro rules and presets, the account.
export function SettingsScreen({
  data,
  now,
  tab,
  onTab,
  onBack,
  onChanged,
}: {
  data: ZeitfensterState;
  now: number;
  tab: SettingsTab;
  onTab: (tab: SettingsTab) => void;
  onBack: () => void;
  onChanged: () => Promise<unknown>;
}) {
  const pro = data.settings.pro;
  const pad = "px-5 pb-12 lg:px-12";
  return (
    <div className="zf-screen flex flex-1 flex-col">
      <div className="flex h-[60px] items-center justify-between pr-5 pl-2 lg:h-[72px] lg:border-b lg:border-[#16161B] lg:px-12">
        <button
          type="button"
          onClick={onBack}
          className="flex h-11 items-center gap-1.5 rounded-full pr-3 text-sm font-medium text-zinc-300 hover:text-zinc-100 lg:gap-2"
        >
          <ChevronLeftIcon className="size-[22px] lg:size-5" aria-hidden="true" />
          Zurück
        </button>
        <span className={cn(display, "text-[15px] font-semibold lg:text-base")}>Einstellungen</span>
      </div>

      <div className="zf-strip flex gap-1.5 overflow-x-auto px-5 pt-1 pb-4 lg:px-12 lg:pt-6 lg:pb-2" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => onTab(t.id)}
            className={cn(
              "flex h-10 flex-none items-center gap-1.5 rounded-full border px-4 text-sm font-semibold transition-colors",
              tab === t.id ? "border-zinc-100 bg-zinc-100 text-[#0A0A0C]" : "border-[#2A2A32] text-zinc-400 hover:bg-[#17171C]",
            )}
          >
            {t.label}
            {t.pro && <ProBadge className={tab === t.id ? "" : "opacity-80"} />}
          </button>
        ))}
      </div>

      {tab === "channels" && <GroupsScreen data={data} pro={pro} onChanged={onChanged} />}
      {tab === "rules" && (
        <div className={cn(pad, "lg:pt-6")}>
          {pro ? (
            <RulesPanel data={data} now={now} onChanged={onChanged} />
          ) : (
            <ProTeaser
              title="Regeln"
              points={[
                "Einstellungen mit PIN oder 24 h Wartezeit sperren",
                "Tageslimit über alle Sessions",
                "Erlaubte Tage und Uhrzeiten",
                "Abkühlphase nach jeder Session",
              ]}
            />
          )}
        </div>
      )}
      {tab === "presets" && (
        <div className={cn(pad, "lg:pt-6")}>
          {pro ? (
            <PresetsPanel data={data} onChanged={onChanged} />
          ) : (
            <ProTeaser
              title="Presets"
              points={["Feste Starts wie „Mittagspause · 20 Min · Wissen“", "Ein Tipp auf dem Startscreen statt Ring drehen"]}
            />
          )}
        </div>
      )}
      {tab === "account" && (
        <div className={cn(pad, "lg:pt-6")}>
          <AccountPanel data={data} now={now} onChanged={onChanged} />
        </div>
      )}
    </div>
  );
}
