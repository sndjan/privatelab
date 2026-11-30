"use client";

import { useQuery, useQueryClient, useSuspenseQuery, type QueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { dataQuery, type LoaderResult } from "@/lib/query/data";
import { createClient } from "@/lib/supabase/client";
import { createCheckin, discardPhoto, sendMessage, updateCheckin } from "./actions";
import { PHOTO_BUCKET, type Checkin, type CheckinKind, type Message } from "./data";
import { preparePhoto } from "./image";

export type GymData = LoaderResult<"gym", "all">;

const query = dataQuery("gym", "all");
const photosQuery = dataQuery("gym", "photos");

// New posts arrive through Supabase Realtime (useLiveUpdates); polling once a
// minute (and when the app comes back to the front) is the fallback.
export function useGymData() {
  return useSuspenseQuery({ ...query, refetchInterval: 60_000, refetchOnWindowFocus: true }).data;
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
        void queryClient.invalidateQueries({ queryKey: query.queryKey });
      }
    },
    [queryClient],
  );
}

// --- Live updates ---------------------------------------------------------------

// Any change to check-ins, messages or reactions refreshes the data (a burst
// of changes refreshes once).
export function useLiveUpdates() {
  const queryClient = useQueryClient();
  useEffect(() => {
    const supabase = createClient();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void queryClient.invalidateQueries({ queryKey: query.queryKey }), 250);
    };
    const channel = supabase.channel("gym-live");
    for (const table of ["gym_checkins", "gym_messages", "gym_reactions"]) {
      channel.on("postgres_changes", { event: "*", schema: "public", table }, refresh);
    }
    channel.subscribe();
    return () => {
      clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [queryClient]);
}

// --- Photos -----------------------------------------------------------------------

// Photos taken on this device show from memory right away, also after they
// were saved, so they are never loaded again.
const localPhotos = new Map<string, string>();
const askedPaths = new Set<string>();

// Signed URLs by path. A path that isn't signed yet (a new photo from someone
// else) asks for the list again, once per path.
export function usePhotoUrls(paths: string[]) {
  const { data, isFetching, refetch } = useQuery({ ...photosQuery, staleTime: 12 * 3600_000, refetchOnWindowFocus: false });
  const key = paths.filter((path) => !localPhotos.has(path) && !data?.[path]).join(",");
  useEffect(() => {
    if (!data || isFetching || !key) return;
    const fresh = key.split(",").filter((path) => !askedPaths.has(path));
    if (fresh.length === 0) return;
    for (const path of fresh) askedPaths.add(path);
    void refetch();
  }, [data, isFetching, key, refetch]);
  return useCallback((path: string | null) => (path ? (localPhotos.get(path) ?? data?.[path] ?? null) : null), [data]);
}

async function upload(path: string, file: File) {
  const photo = await preparePhoto(file);
  const { error } = await createClient().storage.from(PHOTO_BUCKET).upload(path, photo, { contentType: "image/jpeg", upsert: true });
  if (error) throw new Error(`Hochladen hat nicht geklappt: ${error.message}`);
}

// --- Posts that are still being saved --------------------------------------------

export type PendingStatus = "saving" | "failed";
type PendingCheckin = { checkin: Checkin; status: PendingStatus; retry: () => void; discard: () => void };
type PendingMessage = { message: Message; status: PendingStatus; retry: () => void; discard: () => void };

let pending: { checkins: PendingCheckin[]; messages: PendingMessage[] } = { checkins: [], messages: [] };
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
function setPending(next: typeof pending) {
  pending = next;
  for (const listener of listeners) listener();
}
const removeCheckin = (id: string) => setPending({ ...pending, checkins: pending.checkins.filter((entry) => entry.checkin.id !== id) });
const removeMessage = (id: string) => setPending({ ...pending, messages: pending.messages.filter((entry) => entry.message.id !== id) });
function markCheckin(id: string, status: PendingStatus) {
  setPending({ ...pending, checkins: pending.checkins.map((entry) => (entry.checkin.id === id ? { ...entry, status } : entry)) });
}
function markMessage(id: string, status: PendingStatus) {
  setPending({ ...pending, messages: pending.messages.map((entry) => (entry.message.id === id ? { ...entry, status } : entry)) });
}

// The data with the posts still being saved mixed in. A pending post goes
// once the server has it (same id).
export function useGymView() {
  const data = useGymData();
  const local = useSyncExternalStore(subscribe, () => pending, () => pending);
  useEffect(() => {
    const saved = new Set([...data.checkins.map((checkin) => checkin.id), ...data.messages.map((message) => message.id)]);
    const done = [...local.checkins.map((entry) => entry.checkin.id), ...local.messages.map((entry) => entry.message.id)].filter((id) => saved.has(id));
    if (done.length > 0)
      setPending({
        checkins: pending.checkins.filter((entry) => !done.includes(entry.checkin.id)),
        messages: pending.messages.filter((entry) => !done.includes(entry.message.id)),
      });
  }, [data, local]);
  return useMemo(() => {
    const checkinIds = new Set(data.checkins.map((checkin) => checkin.id));
    const messageIds = new Set(data.messages.map((message) => message.id));
    const extraCheckins = local.checkins.filter((entry) => !checkinIds.has(entry.checkin.id));
    const extraMessages = local.messages.filter((entry) => !messageIds.has(entry.message.id));
    const pendingStatus = new Map<string, PendingStatus>();
    for (const entry of extraCheckins) pendingStatus.set(entry.checkin.id, entry.status);
    for (const entry of extraMessages) pendingStatus.set(entry.message.id, entry.status);
    return {
      data: {
        ...data,
        checkins: [...data.checkins, ...extraCheckins.map((entry) => entry.checkin)],
        messages: [...data.messages, ...extraMessages.map((entry) => entry.message)],
      },
      pending: {
        status: (id: string) => pendingStatus.get(id) ?? null,
        retry: (id: string) => (extraCheckins.find((entry) => entry.checkin.id === id) ?? extraMessages.find((entry) => entry.message.id === id))?.retry(),
        discard: (id: string) => (extraCheckins.find((entry) => entry.checkin.id === id) ?? extraMessages.find((entry) => entry.message.id === id))?.discard(),
      },
    };
  }, [data, local]);
}

async function refreshThen(queryClient: QueryClient) {
  await queryClient.invalidateQueries({ queryKey: query.queryKey });
}

// Posts a check-in at once: it shows in the chat and the board right away
// while the photo uploads and the server saves it in the background. If that
// fails, the post stays with "Nochmal" and "Verwerfen".
export function usePostCheckin() {
  const queryClient = useQueryClient();
  return useCallback(
    (input: { userId: string; memberId: string; day: string; kind: CheckinKind; note: string; file: File | null }) => {
      const id = crypto.randomUUID();
      const path = input.kind === "gym" && input.file ? `${input.userId}/${id}.jpg` : null;
      if (path && input.file) localPhotos.set(path, URL.createObjectURL(input.file));
      const checkin: Checkin = {
        id,
        memberId: input.memberId,
        day: input.day,
        kind: input.kind,
        photoPath: path,
        photoUrl: null,
        note: input.note.trim() || null,
        createdAt: new Date().toISOString(),
      };
      let uploaded = false;
      const run = async () => {
        markCheckin(id, "saving");
        try {
          if (path && input.file && !uploaded) {
            await upload(path, input.file);
            uploaded = true;
          }
          const result = await createCheckin({ id, day: checkin.day, kind: checkin.kind, photoPath: path, note: checkin.note });
          if (result.error) {
            toast.error(result.error);
            markCheckin(id, "failed");
            return;
          }
          await refreshThen(queryClient);
        } catch (error) {
          toast.error(error instanceof Error && error.message.startsWith("Hochladen") ? error.message : "Nicht gespeichert.");
          markCheckin(id, "failed");
        }
      };
      const discard = () => {
        removeCheckin(id);
        if (uploaded && path) void discardPhoto(path).catch(() => {});
      };
      setPending({ ...pending, checkins: [...pending.checkins, { checkin, status: "saving", retry: () => void run(), discard }] });
      void run();
    },
    [queryClient],
  );
}

// Changes an own check-in at once; a new photo uploads in the background.
export function useEditCheckin() {
  const change = useChange();
  return useCallback(
    (checkin: Checkin, input: { userId: string; day: string; kind: CheckinKind; note: string; file: File | null }) => {
      const newPath = input.kind === "gym" && input.file ? `${input.userId}/${crypto.randomUUID()}.jpg` : null;
      if (newPath && input.file) localPhotos.set(newPath, URL.createObjectURL(input.file));
      const photoPath = input.kind === "gym" ? (newPath ?? checkin.photoPath) : null;
      const note = input.note.trim() || null;
      void change(
        (current) => ({
          checkins: current.checkins.map((entry) => (entry.id === checkin.id ? { ...entry, day: input.day, kind: input.kind, note, photoPath } : entry)),
        }),
        async () => {
          if (newPath && input.file) await upload(newPath, input.file);
          const result = await updateCheckin({ id: checkin.id, day: input.day, kind: input.kind, note, photoPath });
          if (result.error && newPath) void discardPhoto(newPath).catch(() => {});
          return result;
        },
      );
    },
    [change],
  );
}

// Sends a message at once; it shows right away and saves in the background.
export function useSendMessage() {
  const queryClient = useQueryClient();
  return useCallback(
    (memberId: string, body: string) => {
      const id = crypto.randomUUID();
      const message: Message = { id, memberId, body, createdAt: new Date().toISOString() };
      const run = async () => {
        markMessage(id, "saving");
        try {
          const result = await sendMessage(id, body);
          if (result.error) throw new Error(result.error);
          await refreshThen(queryClient);
        } catch {
          toast.error("Nachricht nicht gesendet.");
          markMessage(id, "failed");
        }
      };
      setPending({ ...pending, messages: [...pending.messages, { message, status: "saving", retry: () => void run(), discard: () => removeMessage(id) }] });
      void run();
    },
    [queryClient],
  );
}
