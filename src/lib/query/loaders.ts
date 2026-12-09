import type { CurrentUser } from "@/lib/auth";
import { eventsLoaders } from "@/modules/events/loaders";
import { fireLoaders } from "@/modules/fire/loaders";
import { fokusLoaders } from "@/modules/fokus/loaders";
import { gymLoaders } from "@/modules/gym/loaders";
import { kanzleiLoaders } from "@/modules/kanzlei/loaders";
import { kegelnLoaders } from "@/modules/kegeln/loaders";
import { nochmalLoaders } from "@/modules/nochmal/loaders";
import { packingLoaders } from "@/modules/packing/loaders";
import { sportLoaders } from "@/modules/sport/loaders";
import { tennisLoaders } from "@/modules/tennis/loaders";
import { thesisLoaders } from "@/modules/thesis/loaders";
import { wasteLoaders } from "@/modules/waste/loaders";
import { weightLoaders } from "@/modules/weight/loaders";
import { wishlistLoaders } from "@/modules/wishlist/loaders";
import { worktimeLoaders } from "@/modules/worktime/loaders";
import { zeitfensterLoaders } from "@/modules/zeitfenster/loaders";

// Server only. Every server loader the browser cache can ask for, by module and name.
// A loader reads with the user's own Supabase client, so RLS decides what
// it returns. Params come from the query string; check them in the loader.
export type Loader = (params: Record<string, string>, user: CurrentUser) => Promise<unknown>;

export const loaders = {
  events: eventsLoaders,
  fire: fireLoaders,
  fokus: fokusLoaders,
  gym: gymLoaders,
  kanzlei: kanzleiLoaders,
  kegeln: kegelnLoaders,
  nochmal: nochmalLoaders,
  packing: packingLoaders,
  sport: sportLoaders,
  tennis: tennisLoaders,
  thesis: thesisLoaders,
  waste: wasteLoaders,
  weight: weightLoaders,
  wishlist: wishlistLoaders,
  worktime: worktimeLoaders,
  zeitfenster: zeitfensterLoaders,
} satisfies Record<string, Record<string, Loader>>;

export type Loaders = typeof loaders;
