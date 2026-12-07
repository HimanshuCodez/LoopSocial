# Render deployment

Deploy the application API to Render and use the existing hosted Supabase project for PostgreSQL, Auth data sessions, Storage and Realtime. Firebase remains the identity provider and sends verification/reset emails. The phone connects to Render for application functions and to hosted Supabase for database/realtime/storage access. Neither service may point at the developer computer.

1. Connect the source repository to Render and create a Blueprint from `render.yaml`. It builds `backend/Dockerfile` and exposes `/health` on Render's assigned `PORT`.
2. Set `SUPABASE_URL` and `PUBLIC_SUPABASE_URL` to the hosted Supabase HTTPS origin. Set `SUPABASE_ANON_KEY` to its public key and `SUPABASE_SERVICE_ROLE_KEY` to its server-only service-role key. Render generates `PUSH_WORKER_SECRET`. Set `EXPO_ACCESS_TOKEN` only if Expo push access-token security is configured. Do not copy any local Docker keys into Render.
3. Apply the versioned files in `supabase/migrations` to the intended project after inspecting its existing schema and migration history. Do not apply the demo seed or reset an existing hosted database. These migrations create the application's schema and security policies; an unrelated project's conflicting tables must be handled before deployment.
4. Disable public Supabase email signup for this deployment. The Render Firebase bridge creates internal data accounts with Admin API access after checking the Firebase identity. Keep the server key only in Render.
5. Check `/health`, Firebase session exchange, privacy tests, uploads and realtime between independent accounts. A health response alone does not verify migrations or access policies.
6. For background notifications/cleanup, store the Render `/functions/v1/push` URL and generated worker secret in Supabase Vault under `loopsocial_worker_url` and `loopsocial_worker_secret`, then apply `supabase/worker-schedule.sql`. The default Blueprint is free for friend testing. Render free services sleep when idle, so the first request can be slow; use paid compute only with explicit budget authorization. Do not configure a cron solely to keep a free service awake.

Create an ignored `.env.hosted.local` containing only the public mobile configuration:

```dotenv
EXPO_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=copy-hosted-public-key
EXPO_PUBLIC_API_URL=https://your-service.onrender.com
```

Run `node scripts/configure-hosted.mjs` to validate the URLs and create the `friends` EAS profile. Then run `npx eas-cli@latest build --platform android --profile friends`. The profile guard rejects missing or local service URLs. Download the result as `LoopSocial.apk`. Set Render's `APK_DOWNLOAD_URL` to the returned Expo artifact URL to expose a download at `/downloads/LoopSocial.apk` with the correct filename. Expo artifact links expire; replace the URL when releasing a new build or move releases to durable storage.

After signing up, the app keeps the pending Firebase verification credential in OS-protected storage, opens Gmail, and refreshes the account status on foreground return or an explicit check. Success appears only after Firebase reports `emailVerified: true`. If Gmail is unavailable, it opens Gmail's web inbox. Passwords are not stored for this flow.

References: [Render Docker](https://render.com/docs/docker), [Blueprint settings](https://render.com/docs/blueprint-spec), [free service limits](https://render.com/docs/free), [Firebase account operations](https://firebase.google.com/docs/reference/rest/auth).
