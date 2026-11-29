import { notFound } from "next/navigation";
import { dataQuery } from "@/lib/query/data";
import { Prefetch } from "@/lib/query/server";
import type { ModulePageProps } from "@/modules/registry";
import { GymApp } from "./app";

// Gym Challenge: 3× gym a week for a year, with a photo as proof, a small
// chat with reactions, plans and reminders. Shared by everyone with access;
// every view reads the same query (see app.tsx).
export default async function GymModule({ user, hasAccess }: ModulePageProps) {
  if (!user || !hasAccess) notFound();
  return (
    <Prefetch queries={[dataQuery("gym", "all")]}>
      <GymApp />
    </Prefetch>
  );
}
