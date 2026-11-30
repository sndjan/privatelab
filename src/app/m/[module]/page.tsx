import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { Loading } from "@/components/loading";
import { getCurrentUser } from "@/lib/auth";
import { getLiveModuleMeta, moduleAppIcon } from "@/lib/module-app";
import { createClient } from "@/lib/supabase/server";
import { moduleMeta } from "@/modules/meta";
import { getModule } from "@/modules/registry";

// Every live module is known at build time, so its metadata (above all the
// manifest link) is part of the prerendered <head>. Without this the params
// are runtime data, the metadata streams into <body> instead, and Chrome,
// which only reads the manifest link from <head>, offers no install.
export function generateStaticParams() {
  return moduleMeta.filter((meta) => meta.status === "live").map((meta) => ({ module: meta.id }));
}

// Each module links its own manifest, so "Zum Startbildschirm hinzufügen"
// on a module page installs that module as an app of its own.
export async function generateMetadata({ params }: PageProps<"/m/[module]">): Promise<Metadata> {
  const { module: moduleId } = await params;
  const meta = getLiveModuleMeta(moduleId);
  if (!meta) return {};

  return {
    title: meta.name,
    description: meta.description,
    manifest: `/m/${meta.id}/manifest.webmanifest`,
    appleWebApp: { capable: true, title: meta.name, statusBarStyle: "default" },
    icons: { apple: { url: moduleAppIcon(meta.id, "192"), sizes: "192x192" } },
  };
}

export default function ModulePage({ params, searchParams }: PageProps<"/m/[module]">) {
  return (
    <Suspense fallback={<Loading />}>
      <ModuleContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function ModuleContent({ params, searchParams }: PageProps<"/m/[module]">) {
  const { module: moduleId } = await params;
  const definition = getModule(moduleId);
  if (!definition) notFound();

  // RLS hides the row unless the module is public or the user has access.
  const supabase = await createClient();
  const { data: row } = await supabase
    .from("modules")
    .select("id, visibility")
    .eq("id", moduleId)
    .maybeSingle();

  const user = await getCurrentUser();
  if (!row) {
    if (!user) redirect(`/login?next=/m/${moduleId}`);
    notFound();
  }

  let hasAccess = user?.isAdmin ?? false;
  if (user && !hasAccess) {
    const { data: access } = await supabase
      .from("module_access")
      .select("module_id")
      .eq("user_id", user.id)
      .eq("module_id", moduleId)
      .maybeSingle();
    hasAccess = Boolean(access);
  }

  const { Page } = definition;

  return (
    <div className="space-y-6">
      {/* The module's name is shown in the site header. */}
      <h1 className="sr-only">{definition.name}</h1>
      <Page user={user} hasAccess={hasAccess} searchParams={searchParams} />
    </div>
  );
}
