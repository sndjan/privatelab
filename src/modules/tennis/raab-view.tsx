"use client";

import { PlayIcon, RotateCcwIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useViewNavigate } from "@/lib/query/view-link";
import { poolOf } from "./raab";
import { RaabSettings, restartMatch, useMatch } from "./raab-settings";

// Before the match: who plays and how hard, then into the fullscreen match
// (see raab-play.tsx).
export function RaabSetup() {
  const match = useMatch();
  const navigate = useViewNavigate();
  const round = match.rounds.length;

  function start() {
    // Android hides its bars; an iPhone can't, there the match covers the page.
    const root = document.documentElement;
    if (root.requestFullscreen && !document.fullscreenElement) {
      root.requestFullscreen({ navigationUI: "hide" }).catch(() => {});
    }
    navigate("/m/tennis?raab=play");
  }

  return (
    <div className="space-y-4">
      <RaabSettings />
      <div className="sticky bottom-0 -mx-4 flex gap-2 border-t bg-background px-4 py-3">
        {round > 0 && (
          <Button variant="outline" size="icon" className="size-14" aria-label="Neu anfangen" title="Neu anfangen" onClick={() => void restartMatch()}>
            <RotateCcwIcon className="size-5" />
          </Button>
        )}
        <Button variant="brand" size="lg" className="h-14 flex-1 text-base" disabled={poolOf(match).length === 0} onClick={start}>
          <PlayIcon className="size-5" /> {round > 0 ? `Weiterspielen (Runde ${round})` : "Los geht’s"}
        </Button>
      </div>
    </div>
  );
}
