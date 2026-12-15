import { NextResponse, type NextRequest } from "next/server";
import { APP_KEY, misconfigured, portalSignIn } from "@/lib/portal";
import { PASS_COOKIE, needsRenewal, noAccessUrl, readPass, refreshUrl } from "@/lib/zingul-sso";

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (pathname === "/api/health") return NextResponse.next();
  const isApi = pathname.startsWith("/api/");

  if (!portalSignIn()) {
    // Local and preview development mode. Never in production without the portal key.
    if (!misconfigured()) return NextResponse.next();
    const msg = "ZINGUL Goals: sign-in is not set up (ZINGUL_SSO_PUBLIC_KEY is missing).";
    return isApi ? NextResponse.json({ error: msg }, { status: 503 }) : new NextResponse(msg, { status: 503 });
  }

  const pass = await readPass(req.cookies.get(PASS_COOKIE)?.value);
  // Page loads renew a pass that is running low, so API calls in an open tab keep working.
  if (pass && pass.apps[APP_KEY] && (isApi || req.method !== "GET" || !needsRenewal(pass))) return NextResponse.next();
  if (isApi) {
    // The page reloads on 401, which sends the person through the portal and back.
    return NextResponse.json({ error: pass ? "Goals is not part of your ZINGUL account" : "Not signed in" }, { status: pass ? 403 : 401 });
  }
  // Signed in to ZINGUL, but Goals is not one of their apps.
  if (pass && !pass.apps[APP_KEY]) return NextResponse.redirect(noAccessUrl());
  // No pass, or it is about to run out: the portal signs them in (or renews it) and sends them back here.
  const back = new URL(req.nextUrl.pathname + req.nextUrl.search, publicOrigin(req));
  return NextResponse.redirect(refreshUrl(back.toString()));
}

/** The address people actually used (https://goals.zingul.com), not the internal one. */
function publicOrigin(req: NextRequest): string {
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host") || req.nextUrl.host;
  const proto = req.headers.get("x-forwarded-proto") || req.nextUrl.protocol.replace(":", "");
  return `${proto}://${host}`;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon|apple-icon|icon-|logo-|manifest.webmanifest|robots.txt).*)"],
};
