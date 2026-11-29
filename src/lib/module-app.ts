import type { MetadataRoute } from "next";
import { MODULE_APP_PARAM, MODULE_APP_VALUE } from "@/lib/app-mode";
import { themeColors } from "@/lib/theme";
import { moduleMeta } from "@/modules/meta";

// Every live module can be installed as an app of its own, next to the
// whole Private Lab app. Its manifest has its own id and scope (/m/<id>),
// so the browser treats it as a separate app with its own name and icon.

export const moduleAppVariants = {
  "192": { size: 192, maskable: false },
  "512": { size: 512, maskable: false },
  "maskable-512": { size: 512, maskable: true },
} as const;

export type ModuleAppVariant = keyof typeof moduleAppVariants;

export function getLiveModuleMeta(id: string) {
  return moduleMeta.find((meta) => meta.id === id && meta.status === "live");
}

export function moduleAppIcon(id: string, variant: ModuleAppVariant) {
  return `/m/${id}/pwa-icon/${variant}`;
}

export function moduleManifest(id: string): MetadataRoute.Manifest | null {
  const meta = getLiveModuleMeta(id);
  if (!meta) return null;
  const path = `/m/${id}`;

  return {
    id: path,
    name: meta.name,
    short_name: meta.name,
    description: meta.description,
    lang: "de",
    // Tells the page it runs as the module's own app (lib/app-mode.ts).
    start_url: `${path}?${MODULE_APP_PARAM}=${MODULE_APP_VALUE}`,
    scope: path,
    display: "standalone",
    background_color: "#f3f4f1",
    theme_color: themeColors.light,
    // Android: "Teilen" in another app (e.g. Amazon) → the wishlist adds a wish.
    ...(id === "wishlist" && {
      share_target: {
        action: path,
        method: "GET",
        params: { title: "shared_title", text: "shared_text", url: "shared_url" },
      },
    }),
    icons: [
      { src: moduleAppIcon(id, "192"), sizes: "192x192", type: "image/png" },
      { src: moduleAppIcon(id, "512"), sizes: "512x512", type: "image/png" },
      { src: moduleAppIcon(id, "maskable-512"), sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
