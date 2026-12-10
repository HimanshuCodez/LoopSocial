# LoopSocial

The application API is deployed at [loopsocial-api.onrender.com](https://loopsocial-api.onrender.com/health), with hosted Supabase data services and Firebase email verification. The `friends` EAS profile uses public HTTPS endpoints. It includes Gmail navigation and verification checks when returning to the app. See [the Render deployment guide](docs/RENDER.md) for the deployment setup. Older APKs through version 1.0.1 target the local backend; use version 1.0.2 for the hosted release.

Download the hosted Android release: [LoopSocial.apk](https://loopsocial-api.onrender.com/downloads/LoopSocial.apk), version 1.0.5 (build 7). Install it, create or sign into your Firebase account, complete email verification, and allow notifications. The computer and local Supabase containers are no longer required. APK SHA-256: `3789d040f4b7b6a92336c8b4b6bba2a2c04524d5bff5489325a780e56bdc5993`.

This release includes the brighter violet/pink theme, safe-area spacing for bottom navigation, Reels playback and video-feed fixes, and profile-photo cropping, immediate preview and automatic saving with a success confirmation.

Photo and video previews and feed posts adapt to the media's proportions. Carousels resize for the current photo, and shared media fits within Story, Reel, chat and grid layouts without cropping.

Push notifications cover messages, requests, group invitations, likes, comments, replies, mentions, followers, accepted requests and message reactions. They respect account switches, conversation mutes, blocks, privacy and read state. See [push setup and verification](docs/PUSH.md). Android FCM credentials are configured; physical-device delivery should be checked after granting permission.

## Firebase email authentication

The mobile sign-up, sign-in, resend-verification and password-reset flows now use Firebase Authentication in project `chat-app-8df8a`. Enable the Email/Password provider in Firebase Console. Verification and reset links use Firebase's hosted browser handler: complete the action in the browser, then return to LoopSocial and sign in. Firebase sends these messages directly; Brevo is not required. Its sending quotas and spam filtering still apply.

The `firebase-session` Edge Function checks the ID token with Google, pins the project and issuer, and requires a verified email before creating a Supabase data session. Internal accounts are mapped by Firebase UID, never automatically linked by email. Existing Supabase-only accounts and demo credentials are not migrated into Firebase. Existing app sessions remain valid; new Firebase registrations receive a new profile.

Run `npm run functions:serve` alongside local Supabase. The APK still needs the computer's local backend at `192.168.1.10:54321` on the same network. Firebase authentication does not host the social database or media. Keep server credentials out of the mobile app. No Firebase service-account key is needed by this integration.

Account deletion removes stored media, the Firebase credential account, and the Supabase data account. Sign in again first if Firebase requires recent credentials. Firebase password resets do not revoke existing Supabase data sessions automatically.

A native social app for Android and iOS built with Expo SDK 58, React Native, strict TypeScript, Expo Router, Supabase and TanStack Query. The app uses violet/pink gradients and peach accents, an original loop mark, light/dark themes, private media and real backend operations. It has no fake feed or simulated chat service.

## Run locally

Prerequisites: Node 24 LTS, npm, Docker Desktop running Linux containers. The Supabase CLI is installed with the project. On Windows, use `npm.cmd` / `npx.cmd` if PowerShell blocks the `.ps1` shims.

```sh
npm ci
npm run db:start
npm run db:reset
npx supabase status
```

`db:reset` resets **this project's local database** and loads `supabase/seed.sql`; do not use a remote reset for an existing project. The first start downloads the Supabase containers.

Copy `.env.example` to `.env`. Set:

- `EXPO_PUBLIC_SUPABASE_URL`: local API URL from `supabase status`, usually `http://127.0.0.1:54321`.
- `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`: the local **anon/publishable** key. Never use the service-role key here.
- `EXPO_PUBLIC_EAS_PROJECT_ID`: your Expo project ID, required for device push.

Copy `supabase/.env.example` to `supabase/.env.local`, set a random `PUSH_WORKER_SECRET`, and start the functions in another terminal:

```sh
npm run functions:serve
npm run check:env
npm start
```

The app shows a connection setup screen when the public environment is missing. Restart Metro after changing `.env`.

Local services: Studio `http://127.0.0.1:54323`, test email inbox `http://127.0.0.1:54324`, API `http://127.0.0.1:54321`. Supabase CLI v3 calls the email service `local_smtp`.

### Demo accounts

All three use **`LoopSocial!2026`**, only in the local seed:

| Email | Username | Purpose |
| --- | --- | --- |
| `maya@loop.local` | `maya` | Public creator, session A |
| `noah@loop.local` | `noah` | Private creator, session B |
| `avery@loop.local` | `avery` | Unauthorized third-account checks |

Seed data deliberately starts without posts or media. Publish your own photos from a device; uploads are validated and stored in your local backend. New signups require email confirmation; seed accounts are already confirmed.

## Android and iOS development builds

Use a development build for remote push and the configured camera/microphone permissions. Expo Go is not the acceptance environment.

```sh
# Configure your own Expo project; this requires an Expo account.
npx eas-cli@latest login
npx eas-cli@latest init

# Cloud builds: install the APK on Android, or the signed build on a registered iPhone.
npx eas-cli@latest build --profile development --platform android
npx eas-cli@latest device:create
npx eas-cli@latest build --profile development --platform ios
npm start
```

Set `EXPO_PUBLIC_EAS_PROJECT_ID` to the created project's UUID in `.env` and the development build environment. Set the public Supabase URL and key in your Expo build environment too. A paid Apple Developer account and registered device are needed for an internal iOS device build. Windows can use the cloud iOS build; local iOS compilation requires macOS and Xcode.

With a local native toolchain:

```sh
npm run android       # Android Studio, SDK, Java, emulator or USB device
npm run ios           # macOS, Xcode, CocoaPods
```

For a physical device, replace `127.0.0.1` in `.env` with your computer's LAN address and allow port 54321 through your local firewall. Android Emulator uses `10.0.2.2`. Both devices must reach that address. For signed media URLs set `PUBLIC_SUPABASE_URL` in `supabase/.env.local` to the same device-reachable API URL. A Metro tunnel does not expose Supabase. Hosted HTTPS Supabase is the simpler option when devices are on different networks. Local email links must also use a device-reachable host.

In Settings, choose **Enable notifications on this device** after configuring FCM v1 for Android or APNs for iOS through Expo credentials. Push delivery is tested on physical devices, not inferred from a successful JavaScript export.

## Hosted Supabase setup

1. Create a Supabase project and use its HTTPS URL and publishable key in the mobile environment.
2. Apply every SQL file in `supabase/migrations` in order, using migrations against your explicitly selected project. With the pinned CLI v3: `npx supabase login`, then `npx supabase db push --remote=<project-ref>`. Review the target before approving the CLI's remote-operation confirmation. **Do not deploy the local demo seed to production.**
3. In Auth URL Configuration allow `loopsocial://auth/callback` and `loopsocial://auth/reset`. Enable email confirmations and configure production SMTP. The PKCE email link must be completed on the device that initiated the request. The callback also supports token-hash email templates and recovery links.
4. Deploy `media`, `delete-account`, and `push`: `npx supabase functions deploy --remote=<project-ref>`. The functions validate bearer tokens using `auth.getUser`; gateway JWT verification is disabled intentionally for current publishable keys.
5. Set server secrets: `PUSH_WORKER_SECRET`, optionally `EXPO_ACCESS_TOKEN` when Expo push security is enabled, and `PUBLIC_SUPABASE_URL` equal to the public HTTPS project URL. Supabase injects its service-role credentials into Edge Functions; none are bundled into the app.
6. In Supabase Vault create `loopsocial_worker_url` containing `https://<project-ref>.supabase.co/functions/v1/push` and `loopsocial_worker_secret` containing the same random worker secret. Execute `supabase/worker-schedule.sql` once. The minute schedule sends push, checks Expo receipts and removes expired/orphaned files.
7. Review reports in the restricted `reports` table through an authorized backend/admin session. Report submission is implemented; human moderation staffing and an admin console are operational responsibilities.

## What is implemented

- Email signup/verification, login, recovery, secure session restoration, editable profile/avatar, unique username, website, public/private accounts, follows/requests, followers/following and saved posts.
- Paginated following feed, user/post/hashtag search and discovery, photos, videos, multi-photo carousels, likes, comments/replies, caption edits, deletion, mentions, deep links and sharing to chat.
- Expiring photo/video Stories, author viewer lists and chat replies; vertically paged Reels with only the active video playing, navigation/background pause and mute.
- Direct-chat reuse, group creation/invitations, admin membership controls, rename/mute/leave, text and emoji, photos/videos, voice notes, shared posts, replies, reactions and sender deletion.
- A persistent per-account outbox with pending/failed states, explicit retry, stable idempotency IDs, reconnect flushing, receipt acknowledgements, unread counts, typing, realtime subscription cleanup and periodic reconciliation.
- In-app notifications, push worker, device registration and conversation deep links; blocks, mutes, message request controls, private reports and account deletion.

## Data and security model

Every public table has RLS. Mobile clients have SELECT privileges through policies and mutate through checked transactional RPCs. Constraints, composite unique keys, advisory locks and a per-conversation lock protect duplicate publishing, direct-chat creation and retries. The feed and message history use `(created_at,id)` cursors. Search and nested shared-post previews execute with the caller's RLS policies.

Profiles expose public identity fields, including names and bio. Posts, Stories and their media follow account privacy. Blocks apply in both directions. Saved posts, preferences, device registrations and reports are private. Only current authorized members can read messages. A pending invitation can preview text; sending and attachment access require acceptance. Direct strangers may send one text request, then must wait. New group members can see the group's existing history after invitation. Leaving/removal revokes attachment and history access. Message settings apply to new conversations/invitations; existing accepted conversations remain available.

All objects are in the private `media` bucket. A caller first reserves a constrained upload slot, uploads once, and invokes the server verifier. The verifier checks byte size, supported image headers or MP4/MOV tracks and actual duration (max 60 seconds), then enables publication. Photos are converted to JPEG on-device. Restricted file URLs are signed only by the Edge Function after an RLS-checked lookup, for at most 60 seconds and never beyond Story expiry. Clients cannot directly read Storage objects or mint longer-lived URLs. Already issued links can remain usable for their remaining TTL, and previously downloaded bytes cannot be recalled. No claim of end-to-end encryption is made.

Session tokens and outbox text are chunked in SecureStore on native devices. Queued attachments use the app-private documents directory and are removed after successful sending/discarding. Web preview uses sessionStorage and does not promise durable file retry across a browser restart. On signout, server caches are cleared and another account cannot see the previous outbox; signing back into the same account restores its pending drafts.

Realtime publishes INSERT and UPDATE, not DELETE, because deleted tuples cannot be checked with normal RLS in Realtime. Clients reconcile removed rows on focus, reconnect and the 15-second poll. Story expiry has both server and client checks. Signed media refreshes periodically and when access-changing actions occur.

### Message states

| State | Meaning |
| --- | --- |
| Pending | Stored in the device outbox; not yet confirmed by the server |
| Failed | An attempt failed; retry reuses the same message and media IDs |
| Sent | The database transaction committed |
| Delivered | A recipient client fetched the message envelope and acknowledged its ID |
| Read | A recipient opened the conversation while the app was active and acknowledged the fetched IDs |

Group messages display `Read n/N` or `Delivered n/N`, using the recipient snapshot at send time. Sending does not mark a message delivered. Read implies delivered. Acknowledging specific IDs prevents a concurrently arriving message from becoming read accidentally. Receipts are per user, so unread state reconciles across that user's devices.

Push is at-least-once: leased jobs, retry backoff and Expo receipt processing reduce lost delivery. A crash between Expo accepting a push and saving its ticket may cause a duplicate push; message storage is independently idempotent. Bodies are generic and omit message text/media. Mutes, blocks, memberships and preferences are rechecked before sending.

## Verification

```sh
npm run verify          # App + Edge Function TS checks, lint, unit and real PostgreSQL policy tests
npm run export:native   # Metro/Hermes bundles for Android and iOS; not signed native binaries
npx expo install --check
```

`test:backend` runs the actual SQL migrations and seed in PGlite PostgreSQL with real roles, RLS, grants and transactions. Only the platform-owned Auth/Storage schema is supplied by the harness. This verifies database behavior without Docker; it does not replace testing the Supabase HTTP services or native devices.

For live Supabase integration tests, create ignored `.env.test.local` containing `SUPABASE_TEST_SERVICE_ROLE_KEY=<local service-role key>` and ensure `.env` points to the local backend. Start the functions first, then:

```sh
npm run test:integration
```

The integration suite creates temporary confirmed accounts, signs in separate clients, publishes/uploads, checks realtime receipts and privacy through HTTP, and cleans up its fixtures. It skips clearly when credentials are absent. Remote testing requires `LOOP_TEST_ALLOW_REMOTE=true` and should use a disposable test project. Never put this service key in an `EXPO_PUBLIC_*` variable.

See [docs/ACCEPTANCE.md](docs/ACCEPTANCE.md) for the two-device checklist and [docs/VERIFICATION.md](docs/VERIFICATION.md) for the checks actually run in this workspace.

## Project map and customization

`src/app` contains Expo Router screens; `src/components` holds reusable UI; `src/hooks/data.ts` contains TanStack Query operations; `src/lib/queue.ts` implements the tested outbox state machine. `supabase/migrations` is the versioned database. `supabase/functions` contains privileged server work. `tests/backend` exercises the schema; `tests/integration` exercises live services.

Change the app name with `EXPO_PUBLIC_APP_NAME`, colors/radii/tagline in `src/config/brand.ts`, native identifiers and deep-link scheme in `app.config.ts`, and the original vector mark in `assets/mark.svg`. Keep the Auth redirect allowlist and notification routing in sync if changing the scheme. The default bundle ID `com.loopsocial.app` should be changed to an identifier you own before distribution.

API references used: [Expo SDK 58](https://docs.expo.dev/versions/v58.0.0/), [Supabase Expo setup](https://supabase.com/docs/guides/getting-started/quickstarts/expo-react-native), [Supabase CLI v3](https://supabase.com/docs/guides/local-development/cli/migrating-to-v3), [Edge Function authentication](https://supabase.com/docs/guides/functions/auth).
