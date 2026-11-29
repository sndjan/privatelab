"use client";

import { LayoutGridIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { moduleMeta } from "@/modules/meta";

export function useCurrentModule() {
  const pathname = usePathname();
  const moduleId = pathname.match(/^\/m\/([^/]+)/)?.[1];
  return moduleMeta.find((meta) => meta.id === moduleId && meta.status === "live");
}

// Logo and app name. On module pages the module's icon and name take their
// place, so the module feels like an app of its own.
export function HeaderBrand() {
  const current = useCurrentModule();
  const pathname = usePathname();
  // Shared wishlists are for guests: no link into the app.
  if (pathname.startsWith("/w/")) {
    return (
      <span className="flex min-w-0 items-center gap-2 font-semibold">
        <span aria-hidden="true" className="w-6 shrink-0 text-center text-xl leading-none">
          ⭐
        </span>
        <span className="truncate">Wunschliste</span>
      </span>
    );
  }
  if (!current) return <HeaderBrandFallback />;

  return (
    <Link href={`/m/${current.id}`} aria-current="page" className="flex min-w-0 items-center gap-2 font-semibold">
      <span aria-hidden="true" className="w-6 shrink-0 text-center text-xl leading-none">
        {current.icon}
      </span>
      <span className="truncate">{current.name}</span>
    </Link>
  );
}

// Shown while the current module is not known yet.
export function HeaderBrandFallback() {
  return (
    <Link href="/dashboard" className="flex shrink-0 items-center gap-2 font-semibold">
      <Logo />
      Private Lab
    </Link>
  );
}

// Way back to all modules, shown on module pages only (elsewhere the logo
// already leads there). Hidden in a module installed as an app of its own.
export function AllModulesLink() {
  if (!useCurrentModule()) return null;
  return (
    <Button asChild variant="ghost" size="icon" className="text-muted-foreground module-app:hidden">
      <Link href="/dashboard" aria-label="Alle Module" title="Alle Module">
        <LayoutGridIcon />
      </Link>
    </Button>
  );
}
