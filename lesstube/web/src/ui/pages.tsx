import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import { native } from "../bridge.ts";
import { makeTopic } from "../defaults.ts";
import { ago, count, hoursMinutes } from "../lib/format.ts";
import { channelRef } from "../lib/parse.ts";
import { type ImportResult, readTakeout } from "../lib/takeout.ts";
import type { Settings, Video } from "../lib/types.ts";
import { addVideos, back, backup, changed, channelById, hide, history, isDone, isLater, library, newest, open, type Page, removeLater, reshuffle, restore, saveLater, setDone, toast, topicVideos, ui, upsertChannel, videos } from "../store.ts";
import { addChannel, subscribeTo, sync, take, unusedTopics } from "../sync.ts";
import { findChannel, search } from "../youtube.ts";
import { shareVideo, SubButton } from "./feeds.tsx";
import { Icon, type IconName } from "./icons.tsx";
import { Avatar, Card, Empty, IconButton, Lazy, Line, PageFrame, Row, Toggle } from "./parts.tsx";

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));
const TAKEOUT = "https://takeout.google.com/settings/takeout/custom/youtube";

export function PageView({ page }: { page: Page }) {
  switch (page.kind) {
    case "settings":
      return <SettingsPage />;
    case "import":
      return <ImportPage />;
    case "later":
      return <LaterPage />;
    case "topics":
      return <TopicsPage />;
    case "topic":
      return <TopicPage id={page.id} />;
    case "channels":
      return <ChannelsPage />;
    case "channel":
      return <ChannelPage id={page.id} />;
    case "search":
      return <SearchPage />;
    case "history":
      return <HistoryPage />;
  }
}

function SettingsPage() {
  const { settings } = library;
  const [key, setKey] = useState(settings.apiKey);
  const [state, setState] = useState<string | null>(null);
  const set = (patch: Partial<Settings>) => {
    Object.assign(settings, patch);
    changed("library");
  };
  const saveKey = async () => {
    const value = key.trim();
    if (!value) {
      set({ apiKey: "" });
      return setState("Schlüssel entfernt.");
    }
    setState("Wird geprüft …");
    try {
      await findChannel(value, { handle: "@YouTube" });
      set({ apiKey: value });
      for (const topic of library.topics) topic.searchedAt = undefined;
      setState("Funktioniert. Die Themen werden jetzt auch durchsucht.");
      void sync(true);
    } catch (error) {
      setState(`Nicht gespeichert: ${message(error)}`);
    }
  };
  const onRestore = async (file?: File) => {
    if (!file) return;
    try {
      restore(await file.text());
      toast("Sicherung eingespielt");
      void sync();
    } catch (error) {
      toast(error instanceof SyntaxError ? "Das ist keine LessTube-Sicherung." : message(error));
    }
  };
  return (
    <PageFrame title="Einstellungen">
      <h2 class="section">Startseite</h2>
      <Toggle
        label="Später ansehen zeigen"
        on={settings.homeLater}
        onChange={(homeLater) => {
          set({ homeLater });
          reshuffle();
        }}
      />
      <Toggle
        label="Abos mit einmischen"
        on={settings.homeSubs}
        onChange={(homeSubs) => {
          set({ homeSubs });
          reshuffle();
        }}
      />
      <Line icon="spark" label="Themen" note={library.topics.filter((t) => t.on).map((t) => t.name).join(", ") || "Keine an"} onClick={() => open({ kind: "topics" })} />

      <h2 class="section">Deine Videos</h2>
      <Line icon="download" label="Aus YouTube laden" note="Später ansehen und Abos übernehmen" onClick={() => open({ kind: "import" })} />
      <Line icon="clock" label="Später ansehen" note={count(library.later.length, "Video", "Videos")} onClick={() => open({ kind: "later" })} />
      <Line icon="user" label="Kanäle" note={count(library.channels.filter((c) => c.sub).length, "Abo", "Abos")} onClick={() => open({ kind: "channels" })} />

      <h2 class="section">Wiedergabe</h2>
      <Toggle label="Nächstes Video automatisch starten" on={settings.autoplay} onChange={(autoplay) => set({ autoplay })} />

      <h2 class="section">YouTube-Schlüssel</h2>
      <div class="block">
        <p>
          Ohne Schlüssel kommen die Videos zu deinen Themen nur aus Kanälen. Mit einem YouTube-API-Schlüssel sucht LessTube auch selbst danach und zeigt überall die Videolänge. Du kannst denselben nehmen wie
          für TimeYourTube (YOUTUBE_API_KEY). Er bleibt auf dem Handy.
        </p>
        <div class="field">
          <input type="password" value={key} placeholder="AIza…" aria-label="YouTube-API-Schlüssel" autocomplete="off" onInput={(e) => setKey(e.currentTarget.value)} />
          <button type="button" class="button small" onClick={() => void saveKey()}>
            Speichern
          </button>
        </div>
        {state && (
          <p role="status" class="note">
            {state}
          </p>
        )}
        <p class="label">Sprache der gesuchten Videos</p>
        <div class="ranges">
          {(
            [
              ["any", "Egal"],
              ["de", "Deutsch"],
              ["en", "Englisch"],
            ] as const
          ).map(([id, name]) => (
            <button
              key={id}
              type="button"
              class={settings.lang === id ? "on" : ""}
              aria-pressed={settings.lang === id}
              onClick={() => {
                for (const topic of library.topics) topic.searchedAt = undefined;
                set({ lang: id });
                void sync();
              }}
            >
              {name}
            </button>
          ))}
        </div>
      </div>

      <h2 class="section">Sicherung</h2>
      <Line
        icon="upload"
        label="Sicherung speichern"
        note="Alles außer dem Schlüssel, als Datei"
        onClick={() =>
          void native.exportFile(`lesstube-${new Date().toISOString().slice(0, 10)}.json`, backup()).then((ok) => {
            if (ok) toast("Sicherung gespeichert");
          })
        }
      />
      <label class="line">
        <Icon name="download" size={22} />
        <span class="line-text">
          <b>Sicherung einspielen</b>
          <span>Ersetzt alles, was jetzt in der App ist</span>
        </span>
        <input type="file" hidden onChange={(e) => void onRestore(e.currentTarget.files?.[0])} />
      </label>
      {library.hidden.length > 0 && (
        <Line
          icon="hide"
          label="Ausgeblendete wieder zeigen"
          note={count(library.hidden.length, "Video", "Videos")}
          onClick={() => {
            library.hidden = [];
            changed("library");
          }}
        />
      )}
    </PageFrame>
  );
}

function ImportPage() {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [found, setFound] = useState<ImportResult | null>(null);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [withSubs, setWithSubs] = useState(true);

  const run = async (work: () => Promise<string | null>) => {
    setBusy(true);
    setNote(null);
    try {
      setNote(await work());
    } catch (error) {
      setNote(message(error));
    }
    setBusy(false);
  };
  const onFiles = (files: FileList | null) => {
    if (!files?.length) return;
    void run(async () => {
      const result = await readTakeout([...files].map((f) => ({ name: f.name, blob: f })));
      if (!result.lists.length && !result.channels.length) return "Darin sind keine Playlists und keine Abos. Hast du beim Export „Playlists“ und „Abos“ angehakt?";
      setFound(result);
      const later = result.lists.flatMap((l, i) => (l.later ? [i] : []));
      setPicked(new Set(later.length || result.lists.length !== 1 ? later : [0]));
      return null;
    });
  };
  const takeOver = () => {
    if (!found) return;
    const added = saveLater(found.lists.filter((_, i) => picked.has(i)).flatMap((l) => l.ids));
    let subs = 0;
    if (withSubs)
      for (const channel of found.channels) {
        if (!channelById(channel.id)?.sub) subs++;
        upsertChannel(channel, { sub: true });
      }
    library.settings.introDone = true;
    setFound(null);
    setNote(`Fertig: ${count(added, "neues Video", "neue Videos")} und ${count(subs, "neues Abo", "neue Abos")}. Titel und neue Videos werden im Hintergrund geladen.`);
    void sync();
  };

  return (
    <PageFrame title="Aus YouTube laden">
      <div class="block">
        <h2>Alles auf einmal</h2>
        <p>YouTube gibt „Später ansehen“ nur dir selbst heraus, über Google Takeout. Das dauert ein paar Minuten und geht am Handy.</p>
        <ol class="steps">
          <li>
            Öffne Google Takeout und tippe auf „Alle YouTube-Daten einbezogen“. Lass nur <b>Playlists</b> und <b>Abos</b> angehakt.
          </li>
          <li>Erstelle den Export als ZIP. Google schickt dir eine Mail mit dem Download.</li>
          <li>Lade die ZIP-Datei herunter und wähle sie hier aus.</li>
        </ol>
        <div class="buttons">
          <button type="button" class="button quiet" onClick={() => native.open(TAKEOUT)}>
            Takeout öffnen
          </button>
          <label class={`button${busy ? " busy" : ""}`}>
            {busy ? "Wird gelesen …" : "Datei wählen"}
            <input
              type="file"
              multiple
              hidden
              disabled={busy}
              onChange={(e) => {
                onFiles(e.currentTarget.files);
                e.currentTarget.value = "";
              }}
            />
          </label>
        </div>
        {found && (
          <div class="found">
            {found.lists.map((list, i) => (
              <label key={i} class="check">
                <input
                  type="checkbox"
                  checked={picked.has(i)}
                  onChange={() => {
                    const next = new Set(picked);
                    if (!next.delete(i)) next.add(i);
                    setPicked(next);
                  }}
                />
                <span>{list.name}</span>
                <span class="dim">{count(list.ids.length, "Video", "Videos")}</span>
              </label>
            ))}
            {found.channels.length > 0 && (
              <label class="check">
                <input type="checkbox" checked={withSubs} onChange={() => setWithSubs(!withSubs)} />
                <span>Abos</span>
                <span class="dim">{count(found.channels.length, "Kanal", "Kanäle")}</span>
              </label>
            )}
            {!found.lists.some((l) => l.later) && found.lists.length > 0 && <p class="note">„Später ansehen“ ist nicht dabei. Du kannst andere Playlists übernehmen oder die Links unten einfügen.</p>}
            <button type="button" class="button" disabled={!picked.size && !(withSubs && found.channels.length)} onClick={takeOver}>
              Übernehmen
            </button>
          </div>
        )}
      </div>

      <div class="block">
        <h2>Links einfügen</h2>
        <p>Beliebig viele Video-Links, auch mitten im Text. Ein Link zu einer öffentlichen Playlist oder einem Kanal geht auch.</p>
        <textarea rows={5} value={text} placeholder="https://www.youtube.com/watch?v=…" aria-label="Links" onInput={(e) => setText(e.currentTarget.value)} />
        <button
          type="button"
          class="button"
          disabled={busy || !text.trim()}
          onClick={() =>
            void run(async () => {
              const result = await take(text);
              setText("");
              return result;
            })
          }
        >
          Hinzufügen
        </button>
      </div>
      {note && (
        <p class="block note" role="status">
          {note}
        </p>
      )}

      <div class="block">
        <h2>Einzelne Videos</h2>
        <p>Tippe in der YouTube-App auf „Teilen“ und wähle LessTube. Das Video landet direkt in „Später ansehen“.</p>
      </div>
    </PageFrame>
  );
}

function LaterPage() {
  const [seen, setSeen] = useState(false);
  const ids = [...library.later].sort((a, b) => b.added - a.added).map((l) => l.id).filter((id) => isDone(id) === seen);
  return (
    <PageFrame title="Später ansehen" action={<IconButton name="plus" label="Videos laden" onClick={() => open({ kind: "import" })} />}>
      <div class="chips inline">
        {[false, true].map((value) => (
          <button key={String(value)} type="button" class={`chip${seen === value ? " on" : ""}`} aria-pressed={seen === value} onClick={() => setSeen(value)}>
            {value ? "Gesehen" : "Offen"} {library.later.filter((l) => isDone(l.id) === value).length.toLocaleString("de")}
          </button>
        ))}
      </div>
      {ids.length ? (
        <Lazy key={String(seen)} ids={ids} step={20} render={(id) => <Row key={id} id={id} src="later" context={ids} />} />
      ) : (
        <Empty icon="clock" title={seen ? "Noch nichts gesehen" : "Nichts offen"} text={seen ? "Zu Ende geschaute Videos sammeln sich hier." : "Gespeicherte Videos stehen hier, die neuesten zuerst."} />
      )}
    </PageFrame>
  );
}

function TopicsPage() {
  const [name, setName] = useState("");
  const add = (topic = makeTopic(name.trim())) => {
    library.topics.push(topic);
    setName("");
    changed("library");
    void sync();
    if (!topic.pending.length) open({ kind: "topic", id: topic.id });
  };
  return (
    <PageFrame title="Themen">
      <p class="block dim">Aus diesen Themen mischt die Startseite zufällige Videos ein.</p>
      {library.topics.map((topic) => (
        <div key={topic.id} class="split-line">
          <button type="button" class="line" onClick={() => open({ kind: "topic", id: topic.id })}>
            <span class="line-text">
              <b>{topic.name}</b>
              <span>
                {count(library.channels.filter((c) => c.topics.includes(topic.id)).length, "Kanal", "Kanäle")}, {count(topicVideos(topic).length, "Video", "Videos")}
              </span>
            </span>
          </button>
          <button
            type="button"
            role="switch"
            aria-checked={topic.on}
            aria-label={`${topic.name} auf der Startseite`}
            class="switch-button"
            onClick={() => {
              topic.on = !topic.on;
              changed("library");
              if (topic.on) void sync();
            }}
          >
            <span class={`switch${topic.on ? " on" : ""}`} />
          </button>
        </div>
      ))}
      <h2 class="section">Neues Thema</h2>
      <form
        class="block field"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) add();
        }}
      >
        <input value={name} placeholder="Zum Beispiel Kochen" aria-label="Name des Themas" maxLength={40} onInput={(e) => setName(e.currentTarget.value)} />
        <button type="submit" class="button small" disabled={!name.trim()}>
          Anlegen
        </button>
      </form>
      {unusedTopics().length > 0 && (
        <div class="chips inline wrap">
          {unusedTopics().map((t) => (
            <button key={t.id} type="button" class="chip" onClick={() => add(makeTopic(t.name, t.query, t.handles, t.id))}>
              <Icon name="plus" size={16} /> {t.name}
            </button>
          ))}
        </div>
      )}
    </PageFrame>
  );
}

// A field for a channel: @handle or link.
function ChannelField({ onAdd }: { onAdd: (input: NonNullable<ReturnType<typeof channelRef>>) => Promise<unknown> }) {
  const [input, setInput] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form
      class="block"
      onSubmit={async (e) => {
        e.preventDefault();
        const ref = channelRef(input) ?? channelRef(`@${input.trim()}`);
        if (!ref) return setNote("Gib den Kanal als @name oder als Link an.");
        setBusy(true);
        setNote(null);
        try {
          await onAdd(ref);
          setInput("");
        } catch (error) {
          setNote(message(error));
        }
        setBusy(false);
      }}
    >
      <div class="field">
        <input value={input} placeholder="@kanalname oder Link" aria-label="Kanal" autocapitalize="off" autocomplete="off" onInput={(e) => setInput(e.currentTarget.value)} />
        <button type="submit" class="button small" disabled={busy || !input.trim()}>
          {busy ? "Sucht …" : "Hinzufügen"}
        </button>
      </div>
      {note && (
        <p class="note" role="status">
          {note}
        </p>
      )}
    </form>
  );
}

function TopicPage({ id }: { id: string }) {
  const topic = library.topics.find((t) => t.id === id);
  const [query, setQuery] = useState(topic?.query ?? "");
  const [name, setName] = useState(topic?.name ?? "");
  if (!topic) return null;
  const channels = library.channels.filter((c) => c.topics.includes(id));
  const others = library.channels.filter((c) => c.sub && !c.topics.includes(id));
  const commit = () => {
    if (name.trim()) topic.name = name.trim();
    if (query.trim() !== topic.query) {
      topic.query = query.trim();
      topic.found = [];
      topic.searchedAt = undefined;
      void sync();
    }
    changed("library");
  };
  return (
    <PageFrame
      title={topic.name}
      action={
        <IconButton
          name="trash"
          label="Thema löschen"
          onClick={() => {
            const before = library.topics;
            library.topics = before.filter((t) => t !== topic);
            back();
            changed("library");
            toast(`„${topic.name}“ gelöscht`, () => {
              library.topics = before;
              changed("library");
            });
          }}
        />
      }
    >
      <div class="block">
        <label class="label" for="topic-name">
          Name
        </label>
        <input id="topic-name" value={name} maxLength={40} onInput={(e) => setName(e.currentTarget.value)} onBlur={commit} />
        <label class="label" for="topic-query">
          Suchwörter
        </label>
        <input id="topic-query" value={query} maxLength={100} placeholder="Leer: nur aus den Kanälen" onInput={(e) => setQuery(e.currentTarget.value)} onBlur={commit} />
        {!library.settings.apiKey && <p class="note">Gesucht wird erst mit einem YouTube-Schlüssel (Einstellungen). Bis dahin kommen die Videos aus den Kanälen.</p>}
      </div>
      <h2 class="section">Kanäle</h2>
      <ChannelField onAdd={(ref) => addChannel(ref, { topic: id })} />
      {channels.map((c) => (
        <div key={c.id} class="split-line">
          <button type="button" class="line" onClick={() => open({ kind: "channel", id: c.id })}>
            <Avatar id={c.id} title={c.title} size={40} />
            <span class="line-text">
              <b>{c.title}</b>
            </span>
          </button>
          <IconButton
            name="close"
            label={`${c.title} entfernen`}
            size={20}
            onClick={() => {
              c.topics = c.topics.filter((t) => t !== id);
              changed("library");
            }}
          />
        </div>
      ))}
      {others.length > 0 && (
        <>
          <h2 class="section">Aus deinen Abos dazunehmen</h2>
          <div class="chips inline wrap">
            {others.map((c) => (
              <button
                key={c.id}
                type="button"
                class="chip"
                onClick={() => {
                  c.topics.push(id);
                  changed("library");
                }}
              >
                <Icon name="plus" size={16} /> {c.title}
              </button>
            ))}
          </div>
        </>
      )}
    </PageFrame>
  );
}

function ChannelsPage() {
  const channels = library.channels.filter((c) => c.sub).sort((a, b) => a.title.localeCompare(b.title, "de"));
  return (
    <PageFrame title="Deine Abos">
      <ChannelField onAdd={(ref) => addChannel(ref)} />
      {channels.map((c) => (
        <div key={c.id} class="split-line">
          <button type="button" class="line" onClick={() => open({ kind: "channel", id: c.id })}>
            <Avatar id={c.id} title={c.title} size={40} />
            <span class="line-text">
              <b>{c.title}</b>
            </span>
          </button>
          <SubButton id={c.id} />
        </div>
      ))}
    </PageFrame>
  );
}

function ChannelPage({ id }: { id: string }) {
  const channel = channelById(id);
  if (!channel) return null;
  const ids = newest(channel.videos.filter((v) => videos[v] && !videos[v].dead));
  const secs = history.watches.filter((w) => w.channelId === id).reduce((sum, w) => sum + w.secs, 0);
  return (
    <PageFrame title={channel.title}>
      <div class="channel-head">
        <Avatar id={id} title={channel.title} size={76} />
        <div>
          <h2>{channel.title}</h2>
          <p class="dim">{secs ? `${hoursMinutes(secs)} geschaut` : "Noch nichts geschaut"}</p>
        </div>
        <SubButton id={id} />
      </div>
      {ids.length ? (
        <div class="grid">
          <Lazy ids={ids} render={(v) => <Card key={v} id={v} src={channel.sub ? "subs" : channel.topics.length ? "topic" : "other"} context={ids} />} />
        </div>
      ) : (
        <Empty icon="subs" title="Keine Videos geladen" text={channel.sub ? "Zieh in den Abos nach unten, um neu zu laden." : "Abonniere den Kanal, dann kommen seine neuesten Videos."} />
      )}
    </PageFrame>
  );
}

function SearchPage() {
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<Video[] | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const own = words.length
    ? Object.values(videos)
        .filter((v) => v.title && !v.dead && words.every((w) => `${v.title} ${v.channel}`.toLowerCase().includes(w)))
        .map((v) => v.id)
    : [];
  const online = async () => {
    setNote("Sucht …");
    try {
      const result = await search(library.settings.apiKey, query, { lang: library.settings.lang, max: 25 });
      addVideos(result);
      setFound(result);
      setNote(result.length ? null : "Nichts gefunden.");
    } catch (error) {
      setNote(message(error));
    }
  };
  const ids = found ? found.map((v) => v.id) : own;
  const source = (v: string) => (isLater(v) ? "later" : channelById(videos[v]?.channelId)?.sub ? "subs" : "other");
  return (
    <PageFrame title="Suchen">
      <form
        class="block field"
        onSubmit={(e) => {
          e.preventDefault();
          (document.activeElement as HTMLElement | null)?.blur();
          if (library.settings.apiKey && query.trim()) void online();
        }}
      >
        <input
          type="search"
          value={query}
          placeholder="Titel oder Kanal"
          aria-label="Suchen"
          autofocus
          onInput={(e) => {
            setQuery(e.currentTarget.value);
            setFound(null);
            setNote(null);
          }}
        />
      </form>
      {query.trim() && (
        <div class="chips inline">
          <button type="button" class={`chip${found ? "" : " on"}`} onClick={() => setFound(null)}>
            Deine Videos {own.length}
          </button>
          {library.settings.apiKey && (
            <button type="button" class={`chip${found ? " on" : ""}`} onClick={() => void online()}>
              Ganz YouTube
            </button>
          )}
        </div>
      )}
      {note && (
        <p class="block note" role="status">
          {note}
        </p>
      )}
      <Lazy key={`${query}${found !== null}`} ids={ids} step={20} render={(v) => <Row key={v} id={v} src={source(v)} context={ids} />} />
      {query.trim() && !ids.length && !note && <Empty icon="search" title="Nichts gefunden" text="In deinen Videos und Kanälen kommt das nicht vor." />}
    </PageFrame>
  );
}

function HistoryPage() {
  const seen = new Set<string>();
  const list = [...history.watches].reverse().filter((w) => !seen.has(w.v) && seen.add(w.v));
  const at = new Map(list.map((w) => [w.v, w]));
  for (const w of list) videos[w.v] ??= { id: w.v, title: w.title, channel: w.channel, channelId: w.channelId };
  const ids = list.map((w) => w.v);
  return (
    <PageFrame title="Verlauf">
      <Lazy ids={ids} step={20} render={(id) => <Row key={id} id={id} src={isLater(id) ? "later" : "other"} context={[]} note={[videos[id].channel, ago(at.get(id)?.at ?? 0)].filter(Boolean).join(" · ")} />} />
    </PageFrame>
  );
}

// ---- Sheets ----

function Sheet({ label, children }: { label: string; children: ComponentChildren }) {
  return (
    <div class="sheet-back" onClick={(e) => e.target === e.currentTarget && back()}>
      <div class="sheet" role="dialog" aria-label={label}>
        {children}
      </div>
    </div>
  );
}

export function VideoMenu() {
  if (!ui.menu) return null;
  const { id } = ui.menu;
  const video = videos[id];
  const item = (icon: IconName, label: string, onClick: () => void) => (
    <button
      type="button"
      class="line"
      onClick={() => {
        ui.menu = null;
        onClick();
        changed();
      }}
    >
      <Icon name={icon} size={22} />
      <span class="line-text">
        <b>{label}</b>
      </span>
    </button>
  );
  const channel = channelById(video?.channelId);
  return (
    <Sheet label="Video">
      <p class="sheet-title">{video?.title || "Video"}</p>
      {isLater(id)
        ? item("trash", "Aus „Später ansehen“ entfernen", () => removeLater(id))
        : item("clock", "Später ansehen", () => {
            saveLater([{ id }]);
            toast("In „Später ansehen“ gespeichert");
          })}
      {isDone(id) ? item("replay", "Als nicht gesehen markieren", () => setDone(id, false)) : item("check", "Schon gesehen", () => setDone(id, true))}
      {(video?.channelId || video?.handle) && !channel?.sub && item("subs", `${video.channel} abonnieren`, () => void subscribeTo(id))}
      {channel && item("user", "Zum Kanal", () => open({ kind: "channel", id: channel.id }))}
      {item("hide", "Nicht mehr vorschlagen", () => hide(id))}
      {item("share", "Teilen", () => shareVideo(id))}
    </Sheet>
  );
}

export function AddChannelSheet() {
  if (!ui.addChannel) return null;
  return (
    <Sheet label="Kanal hinzufügen">
      <p class="sheet-title">Kanal hinzufügen</p>
      <ChannelField
        onAdd={async (ref) => {
          const channel = await addChannel(ref);
          ui.addChannel = false;
          toast(`${channel.title} abonniert`);
        }}
      />
      <p class="block dim">Oder teile einen Kanal aus der YouTube-App mit LessTube.</p>
    </Sheet>
  );
}
