"use client";

import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useCallback } from "react";
import { toast } from "sonner";
import { dataQuery, type LoaderResult } from "@/lib/query/data";

export type GymData = LoaderResult<"gym", "all">;

const query = dataQuery("gym", "all");

// The chat refreshes every 20 seconds while the page is open (and when the
// app comes back to the front).
export function useGymData() {
  return useSuspenseQuery({ ...query, refetchInterval: 20_000, refetchOnWindowFocus: true }).data;
}

// Changes the cached data at once and saves in the background. If saving
// fails, a toast says why; either way the data refreshes afterwards.
export function useChange() {
  const queryClient = useQueryClient();
  return useCallback(
    async (patch: ((data: GymData) => Partial<GymData>) | null, action: () => Promise<{ error?: string }>) => {
      void queryClient.cancelQueries({ queryKey: query.queryKey });
      if (patch) queryClient.setQueryData(query.queryKey, (data) => (data ? { ...data, ...patch(data) } : data));
      try {
        const result = await action();
        if (result.error) toast.error(result.error);
        return !result.error;
      } catch {
        toast.error("Nicht gespeichert.");
        return false;
      } finally {
        void queryClient.invalidateQueries({ queryKey: ["gym"] });
      }
    },
    [queryClient],
  );
}

// Signed photo URLs change with every load; keep the first one per photo so
// the pictures aren't loaded again every 20 seconds.
const photoUrls = new Map<string, string>();
export function stablePhotoUrl(path: string | null, url: string | null) {
  if (!path || !url) return url;
  if (!photoUrls.has(path)) photoUrls.set(path, url);
  return photoUrls.get(path)!;
}
