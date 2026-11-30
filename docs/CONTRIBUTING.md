# Developing DearDaily

The [live site](https://deardailyy.netlify.app) serves the Vite build on Netlify. React and TypeScript handle the UI, TipTap edits structured journal documents, and Capacitor wraps the Android app. Supabase handles authentication, Postgres row-level security, object storage and the media gateways.

## Local and CI checks

1. Use Node 22, then run `npm ci` and `npm run dev`.
2. For cloud features, copy `.env.example` to `.env.local` and point `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` at a disposable project. Follow the feature switches in the example file. `VITE_TURNSTILE_SITE_KEY` is a browser key. Keep service-role keys, database credentials and Turnstile secrets out of frontend variables and Git.
3. Run `npm run typecheck`, `npm run lint`, `npm test` and `npm run build`. With Docker and the local Supabase stack running, use `npm run db:test` for database changes. Only reset disposable databases.
4. Run `node scripts/test-service-worker.mjs` and `node scripts/check-pwa.mjs` when changing service-worker or PWA behavior. CI also exercises publication and media lifecycles on a disposable Supabase stack.
5. With Android Studio, the Android SDK and the applicable JDK installed, use `npm run android:debug` for a local build. Verify sign-in links, back navigation and microphone handling on a device before release claims.

## Data and releases

- Keep private journal data behind account ownership policies. Publications are separate, explicitly approved snapshots. Media gateways issue short-lived URLs and verify public copy visibility. See [Security model](SECURITY_MODEL.md).
- Use a scoped PR and verify the GitHub and Netlify checks. Apply tested additive database prerequisites before releasing a frontend that depends on them. Confirm Netlify production shows the exact merged SHA. Check the [engineering log](ENGINEERING_PROGRESS.md) for manual migration history, open verification and rollback notes.
- In Account privacy, the ZIP export includes journal text, referenced media and a versioned manifest. The JSON option is smaller and contains media references. Keep downloaded backups private. The ZIP is portable as files, and automatic whole-account restore remains unavailable.
- Browser QA uses disposable accounts and content. Never republish an existing personal journal to test the release. The [validation notes](VALIDATION.md) describe the test environment and the [roadmap](ROADMAP.md) records larger work.
