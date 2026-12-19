# DearDaily production and Android status

The [Web 1.0 investigation](FINAL_WEB_1_0_REPORT.md) records the December 6 release decision and current acceptance gaps. Earlier checkpoints below retain their original scope.

## Registration and web route recheck — December 18, 2026

The December 11 owner authorization to open registration supersedes the December 5 “public registration remains closed” checkpoint below; see [FINAL_WEB_1_0_REPORT.md](FINAL_WEB_1_0_REPORT.md) and [REGISTRATION_READINESS.md](REGISTRATION_READINESS.md). An unauthenticated production GET sweep found the private app routes return the static shell with `X-Robots-Tag: noindex, nofollow`; `/auth/*` also returns `Cache-Control: no-store`. Unknown top-level paths return 404, while missing profile/story paths return the generic app shell with HTTP 200. `/.well-known/security.txt` currently returns 404. No account actions, writes, mail, or provider setting changes were made.

## Recovery

The project's last recorded backup inspection found no managed backups on its Free plan. Supabase recommends regular off-site logical exports for Free projects. Supabase database backups include Storage metadata, while the actual files require a separate copy. See [database backups](https://supabase.com/docs/guides/platform/backups) and [Storage downloads](https://supabase.com/docs/guides/storage/management/download-objects).

Use a trusted machine and an encrypted volume outside the repository. Use the database connection parameters from the project's **Connect** dialog, preferably the session pooler if direct IPv6 is unavailable. Supply credentials through an access-restricted PostgreSQL password file or a private terminal prompt, never through a shared command, commit or build environment. Keep the same database snapshot for schema, application data and Auth exports where possible. Record the UTC export window and pause application writes if a coordinated database and object snapshot is required.

1. Follow [Supabase's CLI backup and restore guide](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore). Export roles, schema and data into the encrypted volume using `supabase db dump --role-only`, the default schema dump and `supabase db dump --data-only --use-copy`. Verify the dump includes Auth data, especially `auth.users` and `auth.identities`, and contains the application tables. Record any custom Auth or Storage schema changes separately using the guide's schema diff steps.
2. Use scoped Supabase S3 credentials and list every bucket and object, including private journal, profile, public-copy and voice objects. Download using the supported S3 client. Record bucket, key, byte size, content type and local SHA-256 for every object in an encrypted manifest. Compare both inventories and investigate missing references or objects before declaring success.
3. Preserve the exact reviewed revision of `supabase/migrations`, `media-gateway`, `voice-gateway` and shared code. Separately inventory deployed function versions and JWT settings, gateway origin configuration, SMTP, OAuth, Turnstile, redirects, Netlify build flags, and signing fingerprints. Store actual secrets separately under owner control. Database dumps alone cannot restore these settings.
4. Restore into a separate disposable Supabase project or isolated local stack. Keep outbound auth mail disabled during rehearsal. Import roles, schema and data in the documented order, then recreate bucket restrictions and upload objects through Storage APIs. Compare row counts and identifiers for accounts and application tables, object counts and hashes, and check sampled journal-to-object references. Use synthetic accounts to confirm cross-account denial and anonymous access to approved snapshots only. Never use the production URL as a restore target.
5. Keep encrypted copies off-device with access limited to the owner. Record retention, the last successful export and restore, and any missing scope. A synthetic rehearsal establishes the procedure only. A production recovery claim needs an actual encrypted production backup and isolated restore evidence.

**2026-12-04 database/Auth backup and restore:** An encrypted custom-format archive was created locally as `deardaily-database-20261204T140727Z.tar.gpg` (5,839,733 bytes, mode 0600). Its SHA-256 sidecar and GPG AES-256 archive structure verified; its TOC contains Auth users/identities, journal entries, public stories, and Storage metadata. The archive was restored into a separate, official Supabase PostgreSQL 17.11 container whose database volume was RAM-only. `pg_restore --no-owner --no-acl` completed, and the counts for `auth.users`, `public.journal_entries`, `public.public_stories`, and `storage.objects` matched the export. The temporary restored database was removed after verification. Supabase global role/grant metadata was not restored: its role-import SQL uses managed grantors that the local isolated role set cannot reproduce. This rehearsal verifies the database schema/data and Auth data, but not exact external role-grant behavior. No row contents or counts were displayed. Storage media objects have not yet been exported or restored, so this is **not yet a complete recovery point**. Do not apply PR #139's migration until media objects are exported, hash-verified, and restored in isolation.

## Public story HTTP and previews

On 2026-12-04, a request for a nonexistent public story at `https://deardaily.blog/explore/published/00000000-0000-4000-8000-000000000000` returned HTTP 200 and the generic SPA shell, rather than a 404. The server-delivered head also has generic DearDaily metadata, not story-specific preview metadata. Fixing this requires request-time story lookup or a verified build-time/static alternative. The owner reports Netlify Free with auto-recharge off; current Edge Function/credit allowance is unknown, so no runtime handler was added to avoid consuming a hard-limited allowance. Keep the issue open until usage is checked or a zero-cost alternative is demonstrated.

## Android and PWA

- Android application ID is `app.deardaily.mobile`. The APK packages the same Vite UI. Build with Node 22, JDK 21, Android SDK 36 and `npm run android:debug`. Build the unsigned app bundle with `npm run android:bundle`. Keep a future release key offline, back it up, and use the same signing certificate for updates.
- The Android build protects Supabase session storage with Android Keystore AES-GCM. OS backup of app data is disabled. Android uses the platform file chooser and asks for microphone access when needed.
- Android OAuth and email App Links are gated by `VITE_ENABLE_ANDROID_AUTH_LINKS=true`. Before enabling, publish a Digital Asset Links statement at `https://deardailyy.netlify.app/.well-known/assetlinks.json` for the intended release signing certificate only, confirm Android marks the domain verified, and add the exact `/mobile/callback` and `/mobile/recovery` HTTPS URLs to the Supabase redirect allowlist. Google continues to return to Supabase's existing OAuth callback. Test fresh Google login, external email links and recovery on cold start and background return before distributing the enabled build. Avoid publishing a debug certificate association.
- Android password flows also require a successful real Turnstile challenge on the native origin. Test before enabling any production origin changes. The image and voice gateways must explicitly authorize the actual native origin before upload testing. Leave the hosted protections in place during verification.
- Install the PWA from the browser’s install menu or iOS Safari’s Share → Add to Home Screen. The service worker caches only the public offline page and its icon. Journal and Auth requests are always live. Close all open DearDaily web windows and reopen to pick up a waiting service worker update.

## Production follow-up

- The last recorded Security Advisor inspection is historical. Recheck RLS and function grants against the deployed schema before remediation. Leaked-password protection, backup retention and the earlier missing hosted migration records need owner-level review. Reconcile only when each historical migration's deployed effects are verified, and preserve a rollback record of any tracking changes.
- Existing media gateways perform owner-scoped pruning and queue failed deletions for retry. Scheduling production deletion still requires a verified dry run, retention controls and race-safe reference checks for both drafts and snapshots. Start with read-only counts of old reservations and queued work.
- Keep owner MFA enabled. Store an owner-controlled authenticator backup and document who has Supabase project recovery access. Rehearse recovery in an isolated account before relying on it.
- Protected web registration, recovery and owner permissions were previously verified. Repeat them on the released build using synthetic data. Verify APK install and upgrade, session restoration and logout, hardware Back, keyboard and rotation, media and microphone permissions, deep links, anonymous publishing, music and offline recovery on a real phone.

## Android account follow-up

The native callback passes Supabase's per-flow PKCE identifier to the SDK. The encrypted Android store accepts the SDK's per-flow verifier and index keys. The production host currently serves the app HTML at the Digital Asset Links path, and Android has no verified association. A release certificate controlled by the owner is needed to publish the association. The two hosted media gateways currently reject `https://localhost` with HTTP 403 and require authentication from the website origin. Do not add an origin wildcard or change JWT or Storage policies. Run `supabase/manual/media_maintenance_inventory.sql` to obtain read-only bucket and queue counts before evaluating a cleanup schedule.

For the phone acceptance check, install the build over the same-signed preview. Verify Android opens both exact callback paths after domain association. Complete password login and signup with Turnstile, Google login, email verification and recovery using synthetic accounts. Relaunch, save and reopen a private entry, upload an image and a voice clip, and publish a synthetic snapshot. Check it from the website and confirm a separate account cannot read its private source or assets. Unpublish, log out, relaunch, and verify the journal is inaccessible. Check the file picker, microphone prompt, rotation and system Back on the phone.

### Owner signing and recovery handoff

In a private Bash terminal, create or reuse a release key on an encrypted volume. Keep an independent encrypted copy of the keystore and store its password in your password manager. For a new key, use:

```bash
umask 077
keytool -genkeypair -storetype PKCS12 -keystore /path/on/encrypted-volume/deardaily-release.p12 -alias deardaily -keyalg RSA -keysize 3072 -validity 10000
export DEARDAILY_KEYSTORE=/path/on/encrypted-volume/deardaily-release.p12
export DEARDAILY_KEY_ALIAS=deardaily
read -rs -p 'Keystore password: ' DEARDAILY_STORE_PASSWORD
printf '\n'
export DEARDAILY_STORE_PASSWORD
export DEARDAILY_KEY_PASSWORD="$DEARDAILY_STORE_PASSWORD"
npm run android:sync
(cd android && ./gradlew assembleRelease)
unset DEARDAILY_STORE_PASSWORD DEARDAILY_KEY_PASSWORD
sdk="$HOME/.local/share/deardaily-android-sdk/build-tools/36.0.0"
node scripts/generate-android-assetlinks.mjs android/app/build/outputs/apk/release/app-release.apk "$sdk/apksigner" "$sdk/aapt"
```

The generator uses the public fingerprint from the signed APK. Deploy the generated file with the site, check that it returns JSON over HTTPS, then run `adb shell pm verify-app-links --re-verify app.deardaily.mobile` and confirm `adb shell pm get-app-links app.deardaily.mobile` shows `verified`. A device with the debug preview must remove that preview before installing a release signed with a different key. Use a test device and confirm cloud saves before uninstalling.

In [Supabase URL Configuration](https://supabase.com/dashboard/project/tauqionxprutoahymjgu/auth/url-configuration), retain the existing entries and add the two exact mobile callback URLs above. In [Cloudflare Turnstile](https://dash.cloudflare.com/), inspect the DearDaily widget's hostnames and test a real challenge in the WebView before release. In [Supabase Edge Function Secrets](https://supabase.com/dashboard/project/tauqionxprutoahymjgu/functions/secrets), preserve the exact existing `MEDIA_ALLOWED_ORIGINS` value privately for rollback and append `https://localhost` only after the authenticated native upload test is ready. Verify both gateways deny anonymous writes and unapproved origins and still allow the website. Restore the previous value if a check fails.

For an owner-run backup, put PostgreSQL connection parameters in a private libpq service file and the password in a separate mode-0600 password file on the encrypted volume. Export with the Supabase CLI from the encrypted destination, using the service as the connection string:

```bash
umask 077
export PGSERVICEFILE=/path/on/encrypted-volume/pg_service.conf
export PGPASSFILE=/path/on/encrypted-volume/pgpass
supabase db dump --db-url 'postgresql:///?service=deardaily-backup' --role-only -f roles.sql
supabase db dump --db-url 'postgresql:///?service=deardaily-backup' -f schema.sql
supabase db dump --db-url 'postgresql:///?service=deardaily-backup' --data-only --use-copy -f data.sql
sha256sum roles.sql schema.sql data.sql > database.sha256
```

If the CLI cannot pass through libpq service parameters, use the explicit session-pooler URI without its password and supply the password via the private password file. Follow the Storage export and isolated restore procedure above. No production export or rehearsal was performed in this increment.

## Updated checkpoint — 2026-12-04

The statement above describes the earlier documentation increment and is superseded by the following backup and release evidence:

- Existing encrypted database/Auth and media archives were reused; no new export was run. An isolated, network-disabled Supabase PostgreSQL 17.11 restoration passed. The media archive contained 13 objects across 4 buckets (6,796,284 bytes); SHA-256 checks, database/storage object-set matching, all 13 application media references, RLS privacy checks and Auth/application restoration passed. The snapshots were 46 seconds apart, with media later. This is an isolated rehearsal, not a production restore.
- Since the database archive used `--no-owner`, restored objects had the isolated `supabase_admin` owner. Original per-object ownership and excluded role password hashes cannot be verified from that archive.
- PR #139 merged as `e2eda5757712f14a07e30ff0442c50c41f146318`; PR #155 merged as `c40de9473f0d0aa23891cefc31315eb74ae8e76f`. Their post-merge GitHub verification runs passed (`47392371190`, `47392400340`).
- The hosted project’s fresh read-only catalog query returned NULL for the migration ledger table, the byline-attribution table and its recovery RPC. The deployed `private_journal_overview(date,date)` function still filters by `status='saved'`, confirming the legacy activity migration is not active. The Supabase CLI is not linked or authenticated in the local environment. Do not run a blanket migration push or create a partial ledger. Reconcile the full migration history before applying either migration.
- Netlify production deploy `6b1302f54564fc487310b37a` published `main` commit `f74462b961f0c3afaa49376beb9a938543e4efed` at 2026-12-04 21:14 Europe/Istanbul. `deardaily.blog` passed all 12 hosted route-shell checks, 18 linked/offline asset checks and public-indexing checks. The Netlify alias and custom domain both returned HTTP 200. The live bundle contains the byline recovery RPC call, but its database operation remains unavailable until the hosted migration is safely reconciled and applied.
- Public registration remains closed. Hosted account/privacy, recovery/OAuth/Turnstile, media consent/revocation, deletion, offline/conflict recovery, Android device/App Links/signing, media accounting and story-specific HTTP metadata gates remain open.
