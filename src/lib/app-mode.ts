// How the page is running: in the browser, as the installed Private Lab app,
// or as a module installed as an app of its own (see lib/module-app.ts).
//
// appModeScript runs inline in <head>, before the first paint:
// - data-standalone on <html> when the page runs as an installed app,
//   for the `standalone:` CSS variant.
// - data-module-app when that app is a single module. Its manifest starts
//   it with ?app=module; the window remembers that in sessionStorage, so it
//   still knows after navigating within the module. For `module-app:`.
// - It keeps the browser's install prompt (Chrome, Edge, Samsung Internet),
//   which fires once, early, and is gone if nobody catches it.

export const MODULE_APP_PARAM = "app";
export const MODULE_APP_VALUE = "module";
const MODULE_APP_KEY = "module-app";
export const INSTALL_PROMPT_EVENT = "installpromptchange";

export type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

declare global {
  interface Window {
    __installPrompt?: InstallPromptEvent | null;
  }
}

export const appModeScript = `(function () {
  var root = document.documentElement;
  var standalone = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  if (standalone) root.dataset.standalone = "";
  try {
    if (new URLSearchParams(location.search).get(${JSON.stringify(MODULE_APP_PARAM)}) === ${JSON.stringify(MODULE_APP_VALUE)}) {
      sessionStorage.setItem(${JSON.stringify(MODULE_APP_KEY)}, "1");
    }
    if (standalone && sessionStorage.getItem(${JSON.stringify(MODULE_APP_KEY)})) root.dataset.moduleApp = "";
  } catch (e) {}
  function changed(prompt) {
    window.__installPrompt = prompt;
    window.dispatchEvent(new Event(${JSON.stringify(INSTALL_PROMPT_EVENT)}));
  }
  window.addEventListener("beforeinstallprompt", function (event) {
    event.preventDefault();
    changed(event);
  });
  window.addEventListener("appinstalled", function () { changed(null); });
})();`;
