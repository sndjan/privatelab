import { ImageResponse } from "next/og";
import { getLiveModuleMeta, moduleAppVariants, type ModuleAppVariant } from "@/lib/module-app";

// App icon of a module installed on its own: its emoji on the app's light
// background. Maskable icons keep the emoji inside the safe zone (inner 80 %),
// since Android crops them to a circle or squircle.
export async function GET(_request: Request, { params }: RouteContext<"/m/[module]/pwa-icon/[variant]">) {
  const { module: moduleId, variant } = await params;
  const meta = getLiveModuleMeta(moduleId);
  const config = moduleAppVariants[variant as ModuleAppVariant];
  if (!meta || !config) return new Response("Not found", { status: 404 });

  const { size, maskable } = config;
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#f3f4f1",
          fontSize: size * (maskable ? 0.46 : 0.6),
        }}
      >
        {meta.icon}
      </div>
    ),
    {
      width: size,
      height: size,
      emoji: "twemoji",
      headers: { "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800" },
    },
  );
}
