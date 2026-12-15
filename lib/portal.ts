/**
 * ZINGUL portal sign-in for Goals.
 *
 * Turned on by setting ZINGUL_SSO_PUBLIC_KEY (the portal's public key from <portal>/.well-known/jwks.json).
 * While it is not set, Goals runs in a local development mode with a single test person, and refuses to
 * run in production, so it can never be left open to everyone by mistake.
 */
export const APP_KEY = "goals";

export const portalSignIn = () => Boolean(process.env.ZINGUL_SSO_PUBLIC_KEY);

/** Production without the portal key: show an error rather than an open app. */
export const misconfigured = () => !portalSignIn() && process.env.VERCEL_ENV === "production";

export const portalUrl = () => (process.env.ZINGUL_PORTAL_URL || "https://zingul.com").replace(/\/$/, "");

export const DEV_PERSON = { email: "dev@localhost", name: "Developer" };
