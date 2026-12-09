# Verification results

Version 1.0.4 (Android build 6) is published at the branded APK download URL. Expo build `72bcd637-91f1-4a01-a9b4-d22bd4c29a71` finished successfully from source commit `2840179`. Android Hermes export passed. The downloaded APK contains the Android manifest, application package and Firebase initialization provider. A complete download through the live Render URL matched the verified artifact byte-for-byte: 105,113,765 bytes, SHA-256 `0a2c753a781058bbdb4f742406c2c0ff7638d417cecf19ac934b18746f838a29`. The backend health endpoint returned HTTP 200. Phone visual checks remain outstanding.

For camera videos, picker dimensions retain the display orientation. Remote videos use a small decoded frame to account for rotation metadata that may be absent from the exposed video-track dimensions. If that frame cannot be decoded, the video still uses contain sizing. The measurement is reused across signed-URL refreshes while mounted.

Media sizing update (source version 1.0.4): upload previews and feed carousels use the current item's intrinsic aspect ratio, measured against the actual container width. Extremely tall items fit within 75% of the viewport height. Shared photo and video renderers use contain sizing, including fixed Story, Reel, chat and grid layouts. Image normalization retains the output image dimensions; the picker explicitly disables cropping. No database migration is required, and existing uploads use dimensions from the image loader or video track. Lint, app/edge typechecking and all 22 unit tests passed, including landscape, portrait, square, panoramic, tall and missing-metadata layout cases. Physical-device visual checks remain outstanding.

Verified in this workspace:

- Strict TypeScript checks for the app and Edge Functions: passed.
- ESLint: passed.
- Unit tests: 12 passed (receipts, cursors, deep links, media validation, offline queue, retries, account isolation).
- PostgreSQL tests: 15 passed using the actual migrations and seed with RLS-enabled roles.
- Android and iOS Metro/Hermes export: passed. These bundles are not installable native binaries.
- Local Supabase startup: all five migrations and demo seed successfully applied in Docker.
- Expo dependency compatibility check: passed.
- Dependency audit after the scoped minimatch override: zero vulnerabilities reported during install.

Live HTTP/Realtime integration test: passed using three independent authenticated clients, real Storage uploads, Edge Function byte validation and signing, Realtime read receipts, concurrent retry deduplication, private shared-post revocation, third-account denial, blocks and Story expiry. Total: 28 automated tests passed.

Physical-device acceptance has not been performed. APK build submitted to the user's explicitly approved Expo account: `a7428c49-de82-4def-9f78-d9894c226ec3`. Its preview profile targets the local API at `http://192.168.1.10:54321`; the phone must share the computer's network and the local backend must remain running. Push credentials and hardware testing remain outstanding.

Firebase update (1.0.1): signup, login, resend verification and password reset use project `chat-app-8df8a`. Typecheck and lint passed. All 14 unit tests passed, including project/issuer/subject checks, unverified and disabled account rejection, Google rejection, and identity mapping. Live disposable Firebase signup and deletion passed. The live Edge Function rejected the unverified Firebase ID token with HTTP 401. The internal Supabase account/session exchange also passed. A real verification email has not yet been received and opened on a device; hardware keyboard testing remains outstanding. Keyboard avoidance now wraps the bounded authentication scroll view on Android and iOS and scrolls the focused field above the keyboard.

The replacement signed APK completed successfully: Expo build `a058f2ec-3681-442d-9a06-e7358b7fbc91`, version 1.0.1, Android versionCode 3. It uses the current Wi-Fi API address `http://192.168.1.10:54321`. The earlier build using the old address was canceled. Android Hermes export passed, and the live backend integration test passed again after the backend address change. Final lint, typecheck and all 14 unit tests passed after the deletion retry changes.

Render and verification-screen update (source version 1.0.2): all 16 unit tests, lint, typecheck and Android Hermes export passed. The Render Docker image built successfully. Its live HTTP checks passed for health, rejected unauthenticated media/push requests, rejected an invalid Firebase ID token, and returned 404 for unknown routes. The full media/privacy/realtime integration test passed through the running Render container API with local disposable Supabase users. Expo config introspection confirmed the application and MainActivity labels reference the `LoopSocial` name string.

The verification screen now opens Gmail and checks Firebase when returning to the app or pressing the explicit verification check. It displays success only when Firebase reports a verified email. Hardware Gmail/navigation/keyboard acceptance remains outstanding. The Render deployment and friends APK have not been released yet: hosted Render/Supabase connections and the existing hosted project's configuration are still required. See `docs/RENDER.md` for the deployment configuration and guarded APK build profile.

Hosted deployment: created a new LoopSocial Supabase organization and project `xkhnqpdldwtlzeomymhv` in Mumbai and deployed Render service `srv-dcbc71ojo6nc73e525vg` in Singapore. Public API: `https://loopsocial-api.onrender.com`. All five migrations were applied without demo seeds. Public Supabase signup is disabled; Firebase remains the registration and verification provider. Hosted auth/storage settings were reviewed before being applied.

The full live integration test passed against the public Render API and hosted Supabase, using disposable users that were removed afterward. A final read-only query confirmed zero Auth users, no public app tables without row-level security, a private media bucket, and an active cleanup worker. The worker secret is stored in Supabase Vault and Render's server environment; a direct worker invocation passed. Final lint/typecheck passed. Friends APK build: `c21d3c57-bdb7-4201-abcd-7d9c259f3182`, version 1.0.2, versionCode 4, using public HTTPS endpoints.

Friends APK build completed successfully and downloaded as `LoopSocial-1.0.2.apk` and `LoopSocial.apk` (105,096,293 bytes). ZIP integrity checks confirmed the Android manifest and compiled classes. SHA-256: `003D478F79AEB079EE8592E2B10F5681880028C82BBD15D9FED1B3D81AC7FF22`. The Render download setting was updated to the new Expo artifact and a release deployment was started to serve it as `/downloads/LoopSocial.apk`.

The release deployment completed. The public download returned HTTP 200, `Content-Disposition: attachment; filename="LoopSocial.apk"`, and Android ZIP bytes. Public download: `https://loopsocial-api.onrender.com/downloads/LoopSocial.apk`.

Push update (version 1.0.3, Android build 5): extended notifications to replies, comment mentions, accepted follow requests, message requests and acceptance, group invitations and acceptance, and message reactions. Existing post/reel likes, comments, followers and messages remain supported. Permission onboarding, foreground/reconnect/token-rotation registration, account-aware taps, badge synchronization, active-chat suppression, and separate Android channels were added. Messages remain private in lock-screen payloads.

Both notification migrations were applied to hosted Supabase and the updated worker is live on Render. Checks passed: 19 unit tests, 19 PostgreSQL tests, one full hosted integration test, lint, typecheck and Android Hermes export. The new exact-source test covers two messages/comments with identical creation timestamps. The worker's authenticated endpoint returned successfully after deployment.

Registered Firebase Android app `1:609818788253:android:90dc9b10fd3dbf06bbaf74` for `com.loopsocial.app`. Firebase messaging APIs are enabled. The dedicated `loopsocial-push` sender has the FCM API Admin role; its private key is assigned to Expo FCM v1 credentials and is excluded from Git and APK uploads. Google accepted an authenticated FCM validation-only request, with no notification delivered. Real phone delivery remains to be confirmed after installing build 5 and allowing notifications.

Push-enabled APK build: `30720382-e5fb-499a-b947-9d4269bc9ef8`. Automatic publication will replace the public download only after a successful build and download verification.

Immediate dispatch was subsequently added with a post-commit `pg_net` wake-up and cron fallback. Updated results: 19 unit tests, 20 PostgreSQL tests, and one hosted integration test passed (40 automated checks). The additional database test confirms one wake-up per transaction and durable actions/jobs during a dispatcher outage. A live disposable-account check processed a queued notification in 1,532 ms without a manual worker invocation; no devices were registered and no real notification was delivered. Final lint passed.

Version 1.0.3 build 5 completed successfully. The new APK is 105,111,781 bytes, SHA-256 `4fc549959eb002b36d971a9ed16fba0a16645efa8920912184d131ef813350c1`. It was downloaded as `LoopSocial-1.0.3.apk` and `LoopSocial.apk`, and its Android manifest includes the native Firebase initialization provider. Render now serves this artifact at the existing public APK URL, verified with HTTP 200, branded attachment filename and Android archive bytes. Real handset delivery still needs confirmation after installing the update and allowing notifications.
