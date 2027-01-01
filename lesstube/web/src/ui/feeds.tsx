import { native } from "../bridge.ts";
import { changed, home, homeFeed, homeSource, library, open, reshuffle, setSub, subsFeed, ui, videos } from "../store.ts";
import { sync } from "../sync.ts";
import { Icon, Logo } from "./icons.tsx";
import { Avatar, Card, Empty, IconButton, Lazy, Scroller } from "./parts.tsx";

export const TopBar = ({ title }: { title?: string }) => (
  <header class="top">
    {title ? (
      <h1>{title}</h1>
    ) : (
      <h1 class="brand">
        <Logo />
        LessTube
      </h1>
    )}
    <IconButton name="search" label="Suchen" onClick={() => open({ kind: "search" })} />
    <IconButton name="settings" label="Einstellungen" onClick={() => open({ kind: "settings" })} />
  </header>
);

const SyncNote = () => {
  const { running, done, total, problem } = ui.sync;
  if (running && total > 0)
    return (
      <div class="sync" role="status">
        <i style={{ width: `${(done / total) * 100}%` }} />
        <span>
          Wird geladen … {Math.min(done, total)} von {total}
        </span>
      </div>
    );
  if (!running && problem)
    return (
      <button type="button" class="sync problem" onClick={() => void sync(true)}>
        <span>{problem}</span>
        <b>Nochmal</b>
      </button>
    );
  return null;
};

export function Home() {
  const { settings, topics } = library;
  const order = homeFeed();
  const chips = [
    { id: "all", name: "Alle" },
    { id: "later", name: "Später ansehen" },
    ...topics.map((t) => ({ id: t.id, name: t.name })),
    ...(library.channels.some((c) => c.sub) ? [{ id: "subs", name: "Abos" }] : []),
  ];
  const tag = (id: string) => {
    if (home.chip !== "all") return undefined;
    const source = homeSource(id);
    if (source === "later") return "Später ansehen";
    if (source === "topic") return topics.find((t) => t.on && (t.found.includes(id) || library.channels.some((c) => c.topics.includes(t.id) && c.videos.includes(id))))?.name;
    return undefined;
  };
  return (
    <>
      <TopBar />
      <nav class="chips" aria-label="Auswahl">
        <button type="button" class="chip mix" aria-label="Neu mischen" onClick={() => reshuffle()}>
          <Icon name="shuffle" size={18} />
        </button>
        {chips.map((chip) => (
          <button key={chip.id} type="button" class={`chip${home.chip === chip.id ? " on" : ""}`} aria-pressed={home.chip === chip.id} onClick={() => reshuffle(chip.id)}>
            {chip.name}
          </button>
        ))}
        <button type="button" class="chip" aria-label="Themen bearbeiten" onClick={() => open({ kind: "topics" })}>
          <Icon name="plus" size={18} />
        </button>
      </nav>
      <Scroller
        resetKey={`${home.chip}${order[0]}`}
        onPull={() => {
          reshuffle();
          void sync(true);
        }}
      >
        <SyncNote />
        {library.later.length === 0 && !settings.introDone && (
          <div class="intro">
            <button
              type="button"
              class="intro-close"
              aria-label="Hinweis schließen"
              onClick={() => {
                settings.introDone = true;
                changed("library");
              }}
            >
              <Icon name="close" size={18} />
            </button>
            <h2>Hol dein „Später ansehen“ rüber</h2>
            <p>Deine gespeicherten Videos und Abos kommen mit einer Datei von Google oder als Links herein.</p>
            <button type="button" class="button" onClick={() => open({ kind: "import" })}>
              Jetzt laden
            </button>
          </div>
        )}
        {order.length ? (
          <div class="grid">
            <Lazy ids={order} render={(id) => <Card key={id} id={id} src={homeSource(id)} tag={tag(id)} context={order} />} />
          </div>
        ) : ui.sync.running ? (
          <Skeletons />
        ) : home.chip === "later" || (home.chip === "all" && library.topics.every((t) => !t.on)) ? (
          <Empty icon="clock" title="Noch nichts gespeichert" text="Teile ein Video aus YouTube mit LessTube, oder lade deine ganze Liste auf einmal.">
            <button type="button" class="button" onClick={() => open({ kind: "import" })}>
              Videos laden
            </button>
          </Empty>
        ) : (
          <Empty icon="spark" title="Hier ist gerade nichts" text="Gib dem Thema Kanäle, oder zieh nach unten, um es neu zu laden.">
            <button type="button" class="button" onClick={() => open({ kind: "topics" })}>
              Themen bearbeiten
            </button>
          </Empty>
        )}
      </Scroller>
    </>
  );
}

const Skeletons = () => (
  <div class="grid" aria-hidden="true">
    {[0, 1, 2].map((n) => (
      <div key={n} class="card skeleton">
        <span class="thumb" />
        <i />
        <i />
      </div>
    ))}
  </div>
);

const DAY = 86_400_000;
function daySection(at: number | undefined) {
  const today = new Date().setHours(0, 0, 0, 0);
  if (!at) return "Älter";
  if (at >= today) return "Heute";
  if (at >= today - DAY) return "Gestern";
  if (at >= today - 6 * DAY) return "Diese Woche";
  if (at >= today - 30 * DAY) return "Diesen Monat";
  return "Älter";
}

export function Subs() {
  const channels = library.channels.filter((c) => c.sub);
  const order = subsFeed();
  // Whoever uploaded last comes first, like in the feed.
  const latest = [...channels].sort((a, b) => (videos[b.videos[0]]?.at ?? 0) - (videos[a.videos[0]]?.at ?? 0));
  const add = () => {
    ui.addChannel = true;
    changed();
  };
  return (
    <>
      <TopBar title="Abos" />
      <Scroller onPull={() => void sync(true)}>
        {channels.length > 0 && (
          <div class="people">
            <button type="button" onClick={add}>
              <span class="avatar add">
                <Icon name="plus" size={24} />
              </span>
              Kanal
            </button>
            {latest.slice(0, 30).map((c) => (
              <button key={c.id} type="button" onClick={() => open({ kind: "channel", id: c.id })}>
                <Avatar id={c.id} title={c.title} size={60} />
                <span>{c.title}</span>
              </button>
            ))}
            <button type="button" onClick={() => open({ kind: "channels" })}>
              <span class="avatar add">
                <Icon name="right" size={24} />
              </span>
              Alle
            </button>
          </div>
        )}
        <SyncNote />
        {order.length ? (
          <div class="grid">
            <Lazy
              ids={order}
              render={(id) => {
                const index = order.indexOf(id);
                const section = daySection(videos[id]?.at);
                return (
                  <>
                    {(index === 0 || daySection(videos[order[index - 1]]?.at) !== section) && (
                      <h2 key={`h${section}`} class="section">
                        {section}
                      </h2>
                    )}
                    <Card key={id} id={id} src="subs" context={order} />
                  </>
                );
              }}
            />
          </div>
        ) : ui.sync.running && channels.length ? (
          <Skeletons />
        ) : (
          <Empty
            icon="subs"
            title={channels.length ? "Noch keine Videos" : "Noch keine Abos"}
            text={channels.length ? "Zieh nach unten, um es neu zu laden." : "Füge Kanäle einzeln hinzu, oder übernimm alle deine Abos aus YouTube."}
          >
            <button type="button" class="button" onClick={add}>
              Kanal hinzufügen
            </button>
            <button type="button" class="button quiet" onClick={() => open({ kind: "import" })}>
              Abos übernehmen
            </button>
          </Empty>
        )}
      </Scroller>
    </>
  );
}

export function SubButton({ id, onSubscribe }: { id?: string; onSubscribe?: () => void }) {
  const on = library.channels.find((c) => c.id === id)?.sub ?? false;
  return (
    <button
      type="button"
      class={`button small${on ? " quiet" : ""}`}
      aria-pressed={on}
      onClick={() => {
        if (on && id) setSub(id, false);
        else if (onSubscribe) onSubscribe();
        else if (id) {
          setSub(id, true);
          void sync();
        }
      }}
    >
      {on ? "Abonniert" : "Abonnieren"}
    </button>
  );
}

export const shareVideo = (id: string) => native.share(`https://youtu.be/${id}`);
