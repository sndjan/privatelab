"use client";

import { DownloadIcon } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import { useCurrentModule } from "@/components/header-brand";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { INSTALL_PROMPT_EVENT } from "@/lib/app-mode";

function subscribe(onChange: () => void) {
  window.addEventListener(INSTALL_PROMPT_EVENT, onChange);
  return () => window.removeEventListener(INSTALL_PROMPT_EVENT, onChange);
}

// The browser's install prompt, if it offered one (see lib/app-mode.ts).
function useInstallPrompt() {
  return useSyncExternalStore(
    subscribe,
    () => window.__installPrompt ?? null,
    () => null,
  );
}

type Platform = "ios" | "android" | "desktop";

function detectPlatform(): Platform {
  const agent = navigator.userAgent;
  // iPadOS reports itself as a Mac, but has a touch screen.
  if (/iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1)) return "ios";
  if (/Android/.test(agent)) return "android";
  return "desktop";
}

const steps: Record<Platform, string[]> = {
  ios: [
    "Unten (am iPad oben) auf das Teilen-Symbol tippen, das Quadrat mit dem Pfeil nach oben.",
    "„Zum Home-Bildschirm“ wählen, eventuell erst nach unten scrollen.",
    "Oben rechts auf „Hinzufügen“ tippen.",
  ],
  android: [
    "Oben rechts das Menü ⋮ öffnen.",
    "„Zum Startbildschirm hinzufügen“ oder „App installieren“ wählen.",
    "Mit „Installieren“ bestätigen.",
  ],
  desktop: [
    "In Chrome oder Edge in der Adressleiste auf das Installieren-Symbol klicken.",
    "Oder im Browsermenü „App installieren“ bzw. „Seite als App installieren“ wählen.",
    "Firefox und Safari am Mac können keine Apps installieren, dort Chrome oder Edge nutzen.",
  ],
};

// Installs the current module as an app of its own. Uses the browser's
// prompt where there is one, otherwise explains how to do it by hand.
// Hidden inside installed apps, where installing isn't possible.
export function InstallModuleButton() {
  const current = useCurrentModule();
  const installPrompt = useInstallPrompt();
  const [platform, setPlatform] = useState<Platform | null>(null);

  if (!current) return null;

  async function install() {
    if (installPrompt) {
      await installPrompt.prompt();
      await installPrompt.userChoice;
      // A prompt can only be used once. Until the browser offers a new one,
      // the button shows the instructions instead.
      window.__installPrompt = null;
      window.dispatchEvent(new Event(INSTALL_PROMPT_EVENT));
      return;
    }
    setPlatform(detectPlatform());
  }

  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        className="text-muted-foreground standalone:hidden"
        onClick={install}
        aria-label={`${current.name} als App installieren`}
        title="Als App installieren"
      >
        <DownloadIcon />
      </Button>
      <Dialog open={platform !== null} onOpenChange={(open) => !open && setPlatform(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {current.icon} {current.name} als App
            </DialogTitle>
            <DialogDescription>
              Auf dem Startbildschirm öffnet sich {current.name} dann direkt, ohne Browserleiste und ohne den Umweg über
              alle Module.
            </DialogDescription>
          </DialogHeader>
          {platform && (
            <ol className="list-decimal space-y-2 pl-5 text-sm">
              {steps[platform].map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
