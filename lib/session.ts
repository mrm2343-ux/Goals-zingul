import "server-only";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { APP_KEY, DEV_PERSON, misconfigured, portalSignIn, portalUrl } from "./portal";
import type { Me } from "./types";
import { PASS_COOKIE, logoutUrl, readPass } from "./zingul-sso";

/** The signed-in person with access to Goals, "no-access" when signed in without it, or null. */
export async function currentUser(): Promise<Me | "no-access" | null> {
  if (portalSignIn()) {
    const pass = await readPass((await cookies()).get(PASS_COOKIE)?.value);
    if (!pass) return null;
    const role = pass.apps[APP_KEY];
    if (!role) return "no-access";
    return { email: pass.email, name: pass.name, role: role === "admin" ? "admin" : "member", portal: portalUrl(), logout: logoutUrl(portalUrl()) };
  }
  if (misconfigured()) return null;
  return { ...DEV_PERSON, role: "admin", portal: portalUrl(), logout: null };
}

/** Use at the top of each API route: the person, or the JSON error to send back. */
export async function requireUser(): Promise<Me | NextResponse> {
  const me = await currentUser();
  if (me === "no-access") return NextResponse.json({ error: "Goals is not part of your ZINGUL account" }, { status: 403 });
  if (!me) return NextResponse.json({ error: misconfigured() ? "Sign-in is not set up" : "Not signed in" }, { status: misconfigured() ? 503 : 401 });
  return me;
}
