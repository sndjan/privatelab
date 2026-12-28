"use client";

import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useCallback } from "react";
import { toast } from "sonner";
import { dataQuery, type LoaderResult } from "@/lib/query/data";
import { saveSettings } from "./actions";
import type { Game, Settings } from "./data";

export const PATH = "/m/kegeln";
export type KegelnData = LoaderResult<"kegeln", "all">;

const query = dataQuery("kegeln", "all");

export function useKegelnData() {
  return useSuspenseQuery(query).data;
}

export function useRefresh() {
  const queryClient = useQueryClient();
  return useCallback(() => queryClient.invalidateQueries({ queryKey: ["kegeln"] }), [queryClient]);
}

// Changes the cached data at once (e.g. a "bezahlt" tick), then refreshes.
export function usePatch() {
  const queryClient = useQueryClient();
  return useCallback(
    (patch: (data: KegelnData) => KegelnData) => {
      void queryClient.cancelQueries({ queryKey: query.queryKey });
      queryClient.setQueryData(query.queryKey, (data) => (data ? patch(data) : data));
    },
    [queryClient],
  );
}

// Newest first, as the loader orders them: by date (games without one last),
// then by when they were created.
export function sortGames(games: Game[]) {
  return [...games].sort((a, b) => {
    if (a.playedOn !== b.playedOn) {
      if (!a.playedOn) return 1;
      if (!b.playedOn) return -1;
      return a.playedOn < b.playedOn ? 1 : -1;
    }
    return a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0;
  });
}

// A game saved in the browser before the server confirmed it.
export const isPending = (id: string) => id.startsWith("tmp-");

// Saves the settings: shown at once, undone if the server says no.
export function useSaveSettings() {
  const patch = usePatch();
  const refresh = useRefresh();
  const queryClient = useQueryClient();
  return useCallback(
    (next: Settings, { quiet = false }: { quiet?: boolean } = {}) => {
      const before = queryClient.getQueryData(query.queryKey)?.settings;
      patch((data) => ({ ...data, settings: next }));
      if (!quiet) toast.success("Gespeichert");
      saveSettings(next)
        .then((result) => {
          if (result.error !== undefined) throw new Error(result.error);
        })
        .catch((error: unknown) => {
          if (before) patch((data) => ({ ...data, settings: before }));
          toast.error(error instanceof Error && error.message ? error.message : "Einstellungen nicht gespeichert.");
        })
        .finally(() => void refresh());
    },
    [patch, refresh, queryClient],
  );
}
