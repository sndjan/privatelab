import { moduleManifest } from "@/lib/module-app";

// The web app manifest of a single module, see lib/module-app.ts.
export async function GET(_request: Request, { params }: RouteContext<"/m/[module]/manifest.webmanifest">) {
  const { module: moduleId } = await params;
  const manifest = moduleManifest(moduleId);
  if (!manifest) return new Response("Not found", { status: 404 });

  return Response.json(manifest, {
    headers: {
      "Content-Type": "application/manifest+json",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
