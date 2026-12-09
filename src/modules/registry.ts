// Every live module of the app. To add one: add (or switch to "live") its
// entry in meta.ts, a folder under src/modules/<id>/ with a default-exported
// page component (attached below), and a row in public.modules (see
// supabase/migrations).
import type { ComponentType } from "react";
import type { CurrentUser } from "@/lib/auth";
import CrosswordModule from "./crossword";
import EventsModule from "./events";
import FireModule from "./fire";
import FokusModule from "./fokus";
import GymModule from "./gym";
import KanzleiModule from "./kanzlei";
import KegelnModule from "./kegeln";
import { moduleMeta, type ModuleMeta } from "./meta";
import NochmalModule from "./nochmal";
import PackingModule from "./packing";
import PomodoroModule from "./pomodoro";
import SportModule from "./sport";
import TennisModule from "./tennis";
import ThesisModule from "./thesis";
import TvbModule from "./tvb";
import WasteModule from "./waste";
import WeightModule from "./weight";
import WishlistModule from "./wishlist";
import WorktimeModule from "./worktime";
import ZeitfensterModule from "./zeitfenster";

export type ModulePageProps = {
  user: CurrentUser | null;
  // True for admins and users with a module_access row. False for visitors
  // of a public module.
  hasAccess: boolean;
  // The page's query string, for modules with several views.
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export type ModuleDefinition = ModuleMeta & {
  Page: ComponentType<ModulePageProps>;
};

const pages: Record<string, ComponentType<ModulePageProps>> = {
  crossword: CrosswordModule,
  events: EventsModule,
  fire: FireModule,
  fokus: FokusModule,
  gym: GymModule,
  kanzlei: KanzleiModule,
  kegeln: KegelnModule,
  nochmal: NochmalModule,
  packing: PackingModule,
  pomodoro: PomodoroModule,
  sport: SportModule,
  tennis: TennisModule,
  thesis: ThesisModule,
  tvb: TvbModule,
  waste: WasteModule,
  weight: WeightModule,
  wishlist: WishlistModule,
  worktime: WorktimeModule,
  zeitfenster: ZeitfensterModule,
};

export const modules: ModuleDefinition[] = moduleMeta
  .filter((meta) => meta.status === "live")
  .map((meta) => {
    const Page = pages[meta.id];
    if (!Page) throw new Error(`Live module "${meta.id}" has no page in registry.ts`);
    return { ...meta, Page };
  });

// Ideas that aren't built yet, shown to admins on the dashboard.
export const plannedModules = moduleMeta.filter((meta) => meta.status === "planned");

export function getModule(id: string) {
  return modules.find((module) => module.id === id);
}
