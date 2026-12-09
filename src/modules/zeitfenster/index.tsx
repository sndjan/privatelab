import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Loading } from "@/components/loading";
import { dataQuery } from "@/lib/query/data";
import { Prefetch } from "@/lib/query/server";
import type { ModulePageProps } from "@/modules/registry";
import { ZeitfensterApp } from "./app";

// Zeitfenster: pick how many minutes you want to spend on YouTube, and only
// the videos of your list that still fit into the time left are shown. The
// list holds video links and channels whose videos load by themselves (see
// actions.ts and youtube.ts). The countdown runs in the browser.
export default async function ZeitfensterModule({ user, hasAccess }: ModulePageProps) {
  if (!user || !hasAccess) notFound();
  return (
    <Prefetch queries={[dataQuery("zeitfenster", "state")]}>
      <Suspense fallback={<Loading />}>
        <ZeitfensterApp />
      </Suspense>
    </Prefetch>
  );
}
