/**
 * ZINGUL single sign-on check for apps on *.zingul.com.
 *
 * Copy this file into an app (it needs only the `jose` package) and set:
 *   ZINGUL_SSO_PUBLIC_KEY  the portal's public key (JSON), from `npm run keys` in zingul-portal
 *   ZINGUL_PORTAL_URL      optional, defaults to https://zingul.com
 *
 * The portal sets a cookie named `zingul_pass` on .zingul.com. It is a short-lived (1 hour) signed
 * token saying who the person is and which apps they may open. This file checks it.
 *
 * Next.js example (proxy.ts):
 *
 *   import { NextResponse, type NextRequest } from "next/server";
 *   import { readPass, refreshUrl, PASS_COOKIE } from "./lib/zingul-sso";
 *
 *   export async function proxy(req: NextRequest) {
 *     const pass = await readPass(req.cookies.get(PASS_COOKIE)?.value);
 *     if (!pass || needsRenewal(pass)) return NextResponse.redirect(refreshUrl(req.nextUrl.href)); // signs in or renews, then comes back
 *     if (!pass.apps["lists"]) return NextResponse.redirect(noAccessUrl());       // signed in, but no Lists subscription
 *     return NextResponse.next();
 *   }
 *
 * API routes return 401 instead of redirecting; the page then reloads, which renews the pass.
 */
import { importJWK, jwtVerify, type JWK, type CryptoKey } from "jose";

export const PASS_COOKIE = "zingul_pass";
export const PASS_ISSUER = "https://zingul.com";
export const PASS_AUDIENCE = "zingul-apps";

export type AppRole = "admin" | "member";

export type ZingulPass = {
  /** The person's permanent portal id. Use it, or the email, to link to the app's own records. */
  userId: string;
  email: string;
  name: string;
  /** Portal administrator. */
  portalAdmin: boolean;
  /** App key -> role, for each app the person may open. */
  apps: Record<string, AppRole>;
  expiresAt: Date;
};

const portalUrl = () => (process.env.ZINGUL_PORTAL_URL || "https://zingul.com").replace(/\/$/, "");

let keyPromise: Promise<CryptoKey | Uint8Array> | null = null;
function publicKey() {
  if (!keyPromise) {
    const raw = process.env.ZINGUL_SSO_PUBLIC_KEY;
    if (!raw) throw new Error("ZINGUL_SSO_PUBLIC_KEY is not set");
    keyPromise = importJWK({ ...(JSON.parse(raw) as JWK), alg: "EdDSA" }, "EdDSA");
  }
  return keyPromise;
}

/** Returns the person behind a pass cookie value, or null if it is missing, expired or not genuine. */
export async function readPass(token: string | undefined | null): Promise<ZingulPass | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, await publicKey(), {
      issuer: PASS_ISSUER,
      audience: PASS_AUDIENCE,
      algorithms: ["EdDSA"],
      clockTolerance: 30,
    });
    if (typeof payload.sub !== "string" || typeof payload.email !== "string") return null;
    return {
      userId: payload.sub,
      email: payload.email.toLowerCase(),
      name: typeof payload.name === "string" ? payload.name : payload.email,
      portalAdmin: payload.admin === true,
      apps: (payload.apps ?? {}) as Record<string, AppRole>,
      expiresAt: new Date((payload.exp ?? 0) * 1000),
    };
  } catch {
    return null;
  }
}

/**
 * True when a pass has under 20 minutes left. Renew on page loads (not API calls) so that people
 * who keep an app open are never sent away mid-task when the pass runs out.
 */
export const needsRenewal = (pass: ZingulPass, minutes = 20) => pass.expiresAt.getTime() - Date.now() < minutes * 60_000;

/** Reads the pass from a raw Cookie header (for frameworks without a cookie helper). */
export function passFromCookieHeader(header: string | null | undefined): string | null {
  for (const part of (header ?? "").split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === PASS_COOKIE) return decodeURIComponent(v.join("="));
  }
  return null;
}

/** Send people here when they have no valid pass; they come back to `returnTo` signed in. */
export const refreshUrl = (returnTo: string) => `${portalUrl()}/api/sso/refresh?return_to=${encodeURIComponent(returnTo)}`;

/** Send people here when they are signed in but not subscribed to this app. */
export const noAccessUrl = () => `${portalUrl()}/?no_access=1`;

/** Signs the person out of the portal and every app. */
export const logoutUrl = (returnTo?: string) => `${portalUrl()}/logout${returnTo ? `?return_to=${encodeURIComponent(returnTo)}` : ""}`;
