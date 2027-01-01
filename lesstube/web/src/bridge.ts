// The Android side (MainActivity.kt): files, network without CORS, sharing.
// Messages are JSON strings; an answer carries the id of its question.
// Without it (npm run dev in a browser) the data goes to localStorage and
// nothing can be loaded from YouTube.

type Port = { postMessage(message: string): void; onmessage: ((event: { data: string }) => void) | null };
type Answer = { id: number; ok: boolean; status?: number; body?: string };
export type NativeEvent = { event: "back" } | { event: "text"; text: string; play: boolean };

const port = (window as unknown as { LessTubeNative?: Port }).LessTubeNative;
const waiting = new Map<number, (answer: Answer) => void>();
let nextId = 1;
let listener: (event: NativeEvent) => void = () => {};

if (port)
  port.onmessage = ({ data }) => {
    const message = JSON.parse(data) as Answer | NativeEvent;
    if ("event" in message) return listener(message);
    waiting.get(message.id)?.(message);
    waiting.delete(message.id);
  };

const ask = (op: string, args: Record<string, unknown> = {}) =>
  new Promise<Answer>((resolve) => {
    if (!port) return resolve({ id: 0, ok: false, body: "Nur in der App möglich." });
    const id = nextId++;
    waiting.set(id, resolve);
    port.postMessage(JSON.stringify({ id, op, ...args }));
  });

export const native = {
  // Tells Android the page is up; what was shared to the app arrives after it.
  ready(onEvent: (event: NativeEvent) => void) {
    listener = onEvent;
    void ask("ready");
  },
  async load<T>(name: string): Promise<T | null> {
    if (!port) return JSON.parse(localStorage.getItem(name) ?? "null") as T | null;
    const answer = await ask("load", { name });
    if (!answer.ok) throw new Error(answer.body);
    return answer.body ? (JSON.parse(answer.body) as T) : null;
  },
  async save(name: string, data: unknown) {
    const text = JSON.stringify(data);
    if (!port) return localStorage.setItem(name, text);
    const answer = await ask("save", { name, text });
    if (!answer.ok) throw new Error(answer.body);
  },
  // status 0: no connection.
  async fetch(url: string, key?: string): Promise<{ status: number; body: string }> {
    const answer = await ask("fetch", { url, key });
    return { status: answer.ok ? (answer.status ?? 0) : 0, body: answer.body ?? "" };
  },
  share: (text: string) => void ask("share", { text }),
  open: (url: string) => void ask("open", { url }),
  exit: () => void ask("exit"),
  // Hides the system bars while a video fills the turned phone.
  immersive: (on: boolean) => void ask("immersive", { on }),
  exportFile: async (name: string, text: string) => (await ask("export", { name, text })).ok,
};
