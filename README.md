# ZINGUL Goals

Set goals and schedule the one-off and recurring actions that get you there. Part of the ZINGUL suite, at goals.zingul.com. Styling follows the ZINGUL brand guidelines (v1.0): Z-Silver header, Z-Blue primary buttons, Z-Red secondary buttons and accents, Abel headings and Open Sans body text.

## Features

- **Goals** with a reason, target date, area and colour. Mark them achieved or reopen them.
- **Actions** under each goal: one-off, or repeating daily, weekly on chosen days, or monthly, every 1 to 12 periods, with an optional end date and time.
- **Today**: what is due, overdue one-offs, tomorrow's actions and a progress ring.
- **Upcoming**: the next 14 days.
- **Progress**: each goal shows how much of the last 7 days' recurring actions and its one-offs are done, and each recurring action shows its run of completed days.
- Undo for deletes, and changes from other devices appear within 30 seconds or when the tab regains focus.

## Architecture

| Concern | Implementation |
| --- | --- |
| Framework | Next.js 16 (App Router), React 19 |
| Sign-in | ZINGUL portal pass (`zingul_pass` cookie, EdDSA JWT) checked in `proxy.ts` with `lib/zingul-sso.ts` (copied from `zingul-portal/sdk`). App key `goals`. |
| Storage | Vercel Blob (private), one JSON document per person at `goals/users/<sha256 of email>.json`, with ETag-conditional writes (`lib/store.ts`). Local fallback: `.data/`. |
| Changes | Pure reducer `lib/ops.ts`, run in the page for instant feedback and on the server as the record of truth. Ticks are their own operation so two devices never overwrite each other's. |
| Recurrence | `lib/dates.ts` (local calendar days, YYYY-MM-DD) |

## ZINGUL sign-in

People sign in on zingul.com; Goals has no login screens.

- Page requests without a valid pass, or with under 20 minutes left, go to `https://zingul.com/api/sso/refresh?return_to=<page>`.
- A valid pass without `apps.goals` goes to `https://zingul.com/?no_access=1`.
- API routes answer 401 or 403 as JSON; the page reloads on 401.
- `apps.goals` is `admin` or `member`. People are identified by lower-case email.
- Sign out goes to `https://zingul.com/logout`. The header has the four-squares ZINGUL link back to the portal.

Without `ZINGUL_SSO_PUBLIC_KEY` the app runs in development mode as one test person, except in Vercel production, where it refuses with a 503 so it can never be left open. The pass cookie only reaches real `*.zingul.com` addresses, so test sign-in on goals.zingul.com, not on `*.vercel.app` previews.

## Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `ZINGUL_SSO_PUBLIC_KEY` | Yes, in production | The portal's public key (first entry of `https://zingul.com/.well-known/jwks.json`) |
| `ZINGUL_PORTAL_URL` | Optional | Defaults to `https://zingul.com` |
| `BLOB_READ_WRITE_TOKEN` | Yes, in production | Added automatically when a Blob store is connected to the Vercel project |

## Local development

```bash
npm install
npm run dev
```

## Deployment

1. Import this repo into Vercel.
2. Connect a Blob store (Storage tab), which adds `BLOB_READ_WRITE_TOKEN`.
3. Set `ZINGUL_SSO_PUBLIC_KEY`.
4. Add the domain `goals.zingul.com`.
5. Add Goals (key `goals`) as an app in the ZINGUL portal and give people access.
