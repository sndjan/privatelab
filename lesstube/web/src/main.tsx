import "@fontsource-variable/figtree";
import { render } from "preact";
import { native } from "./bridge.ts";
import { back, changed, loadAll, type Tab, ui, useStore } from "./store.ts";
import { receive, sync } from "./sync.ts";
import "./style.css";
import { Home, Subs } from "./ui/feeds.tsx";
import { Icon, type IconName } from "./ui/icons.tsx";
import { AddChannelSheet, PageView, VideoMenu } from "./ui/pages.tsx";
import { Player } from "./ui/player.tsx";
import { Stats } from "./ui/stats.tsx";

const TABS: { id: Tab; name: string; icon: IconName }[] = [
  { id: "home", name: "Start", icon: "home" },
  { id: "subs", name: "Abos", icon: "subs" },
  { id: "stats", name: "Statistik", icon: "stats" },
];

function App() {
  useStore();
  const page = ui.pages.at(-1);
  const go = (tab: Tab) => {
    ui.pages = [];
    if (ui.tab === tab) document.querySelector(`#tab-${tab} .scroller`)?.scrollTo({ top: 0, behavior: "smooth" });
    ui.tab = tab;
    changed();
  };
  return (
    <>
      {/* All tabs stay, so each keeps its place in the list. */}
      <main id="tab-home" class="tab" hidden={ui.tab !== "home"}>
        <Home />
      </main>
      <main id="tab-subs" class="tab" hidden={ui.tab !== "subs"}>
        <Subs />
      </main>
      <main id="tab-stats" class="tab" hidden={ui.tab !== "stats"}>
        {ui.tab === "stats" && <Stats />}
      </main>
      {page && <PageView key={ui.pages.length} page={page} />}
      <Player />
      <nav class={`bar${ui.playing && !ui.playing.mini ? " away" : ""}`} aria-label="Hauptmenü">
        {TABS.map((tab) => (
          <button key={tab.id} type="button" class={ui.tab === tab.id ? "on" : ""} aria-current={ui.tab === tab.id ? "page" : undefined} onClick={() => go(tab.id)}>
            <span>
              <Icon name={tab.icon} size={23} fill={false} width={ui.tab === tab.id ? 2.2 : 1.8} />
            </span>
            {tab.name}
          </button>
        ))}
      </nav>
      <VideoMenu />
      <AddChannelSheet />
      {ui.toast && (
        <div class="toast" role="status">
          <span>{ui.toast.text}</span>
          {ui.toast.undo && (
            <button
              type="button"
              onClick={() => {
                const undo = ui.toast?.undo;
                ui.toast = null;
                undo?.();
                changed();
              }}
            >
              Rückgängig
            </button>
          )}
        </div>
      )}
    </>
  );
}

const root = document.getElementById("app") as HTMLElement;
loadAll().then(
  () => {
    render(<App />, root);
    native.ready((event) => {
      if (event.event === "back") {
        if (!back()) native.exit();
      } else void receive(event.text, event.play);
    });
    void sync();
    // Look for new videos again when the app comes back after a while.
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) void sync();
    });
  },
  (error: unknown) => {
    root.textContent = `Deine Daten konnten nicht gelesen werden. Starte LessTube neu. (${error instanceof Error ? error.message : String(error)})`;
  },
);
