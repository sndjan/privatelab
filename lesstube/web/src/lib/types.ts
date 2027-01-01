export type Video = {
  id: string;
  title: string;
  channel: string;
  channelId?: string;
  // The channel's @name, when its id isn't known.
  handle?: string;
  // Seconds. Unknown until the API or the player tells it.
  dur?: number;
  // Upload time (ms).
  at?: number;
  // Private, deleted or not embeddable: never offered.
  dead?: boolean;
};

export type Channel = {
  id: string;
  title: string;
  avatar?: string;
  // Subscribed: shows in Abos.
  sub: boolean;
  // Ids of the topics it feeds.
  topics: string[];
  // Its newest videos, newest first.
  videos: string[];
  syncedAt?: number;
};

export type Topic = {
  id: string;
  name: string;
  on: boolean;
  // Search words, used with an API key.
  query: string;
  // Channels still to be looked up (@handle).
  pending: string[];
  // Videos found by the search.
  found: string[];
  searchedAt?: number;
};

export type Later = { id: string; added: number };

// Where a video was started from.
export type Source = "later" | "subs" | "topic" | "other";

export type Watch = { v: string; title: string; channel: string; channelId?: string; src: Source; at: number; secs: number };

export type Progress = { pos: number; dur: number; at: number; done?: boolean };

export type Settings = {
  apiKey: string;
  homeLater: boolean;
  homeSubs: boolean;
  lang: "de" | "en" | "any";
  autoplay: boolean;
  introDone: boolean;
};

export type Library = {
  version: 1;
  settings: Settings;
  channels: Channel[];
  topics: Topic[];
  later: Later[];
  hidden: string[];
};

export type History = { progress: Record<string, Progress>; watches: Watch[] };
