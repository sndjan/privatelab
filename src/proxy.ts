import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// Paths that work without being signed in. Module pages check visibility
// themselves; /w/<token> is the public share page of a wishlist and
// /k/<code> a crossword opened by its secret link. /api/sport/notify and
// /api/gym/notify are called by pg_cron jobs and check their own shared secret.
// /yt-player.html is the static frame around the Pomodoro's YouTube player.
const PUBLIC_PATHS = ["/", "/login", "/auth", "/m", "/offline", "/w", "/k", "/api/sport/notify", "/api/gym/notify", "/yt-player.html"];

function isPublic(pathname: string) {
  return PUBLIC_PATHS.some(
    (path) => pathname === path || (path !== "/" && pathname.startsWith(`${path}/`)),
  );
}

// Refreshes the Supabase session cookie on every request and sends
// signed-out visitors of private pages to /login.
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
          Object.entries(headers).forEach(([key, value]) =>
            response.headers.set(key, value),
          );
        },
      },
    },
  );

  const { data } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims);

  // The start page is for visitors; signed-in users go straight to their
  // modules (and visitors the other way), so neither sees the wrong page first.
  if (signedIn && request.nextUrl.pathname === "/") {
    return NextResponse.redirect(new URL("/dashboard", request.url));
  }
  if (!signedIn && request.nextUrl.pathname === "/dashboard") {
    return NextResponse.redirect(new URL("/", request.url));
  }

  if (!signedIn && !isPublic(request.nextUrl.pathname)) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("next", request.nextUrl.pathname);
    return NextResponse.redirect(url);
  }

  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|sw\\.js|manifest\\.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
