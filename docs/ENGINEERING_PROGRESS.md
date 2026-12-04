# Engineering progress

## 01 · Production baseline (2026-11-26)

- **Implemented:** Reused the loopback-only voice integration fixture in CI and extended it with edit/reopen, signed-out story snapshot, and unpublish checks. Added a read-only hosted probe. No product, schema, or production configuration changes.
- **Baseline identity:** GitHub main was `b440d4d9927f246581371ceb3e4c7305ff76e41f`. Netlify recorded that exact revision as published on the Netlify hostname (deploy `6b047334b8dd4ecfa5615475`). The requested `deardaily.com` returned HTTP 302 to HugeDomains. Custom-domain ownership and DNS configuration were not verified.
- **Recent release scope:** #79 editor save churn, #80–82 audio approval and copy completeness, #83 cover previews and storage inventory, #84 audio quotas, #85 draft recovery and library loading. Reviewed migrations and checked the repository feature flags and hosting rules. Hosted Supabase migration history, gateway revision, and secrets remain unverified.
- **Locally verified:** Netlify host returned the app shell on 12 routes and served 14 linked/PWA assets. PWA static check passed. The same HTTP probe correctly rejected the custom domain. HTTP shell checks do not exercise client-side route resolution or Supabase requests.
- **Coverage boundary:** Existing frontend suites cover editor lifetime and formatting, autosave, photos, covers, audio UI, publishing consent, public profile, and appearance. Live authentication and guest/editor actions, private journal, published-story management, privacy controls, mobile navigation, console/network behavior and offline navigation remain pending browser checks. Browser transport failed and no dedicated hosted test credentials were available. No personal entries were opened or used.
- **CI / deployment:** Check the assignment PR for CI outcomes. Hosted product behavior is unchanged by these test and documentation files. The requested production hostname remains blocked.
- **Rollback:** Revert the assignment merge through a new PR to remove the probes and CI step. No database rollback is needed.

### Repeat the checks

- Hosted HTTP and assets: `node scripts/check-hosted-baseline.mjs https://deardaily.com`. Pass an explicit Netlify hostname to verify that host separately.
- Static PWA checks: `node scripts/check-pwa.mjs`.
- Isolated stack only: start and migrate disposable local Supabase, run `npm run db:test` and `python3 scripts/test-voice-local.py`. CI provisions its own stack and sets the gateway public base to its reserved loopback API port. The fixture generates credentials, UUIDs and synthetic WAV bytes, verifies exact public audio duration and visibility, and removes only its own rows and users.
- Browser follow-up: use a dedicated disposable account on the intended origin. Check landing, sign-in, guest draft persistence, private entry create/edit/reopen, formatting, autosave and recovery, photo/cover selection, audio, explicit publish, signed-out playback, unpublish, Explore/profile, published manager, appearance, privacy and mobile navigation. Check console errors, request statuses and offline fallback without retaining payloads or credentials.

### Recommended next assignment

Confirm the intended public hostname and its owner-managed Netlify/DNS configuration, then run the disposable account browser lifecycle on that exact host and record the frontend and backend release evidence.

## Phase 1 · Reliability follow-up

- Assignment 01 PR #86 passed isolated database and voice checks and merged. The Netlify API reports no custom domain or aliases, and the requested apex responds with a parking redirect. Domain ownership remains unverified. If owned, add the domain in the existing Netlify project's Domain management panel, apply only the DNS records Netlify specifies at the authoritative DNS provider, then verify TLS, Auth redirect allowlists and gateway origins before changing canonical links. If unowned, confirm the Netlify hostname or another owned domain.
- Implemented bounded cloud-save retries and distinct auth/conflict/transient errors without changing the optimistic version check. Replaced unnecessary simulated keystrokes and autosave waiting in two timing-sensitive tests. Extended the isolated voice fixture with mixed approval. Dedicated hosted browser and user-specific playback remain unverified.
- Reviewed voice gateway origin and session checks, publication copy ownership and expiry controls, media validation and cache behavior, and repository migration/feature flag configuration. No production security settings or journals changed. This review does not certify the hosted database or an exhaustive security audit.
- Rollback: revert the reliability PR through a new PR. No migration accompanies it.

## Phase 2 · Public reading refresh and export clarity (2026-11-29)

- Baseline: main and Netlify production were `5de5953` with PRs #86 and #87 included. Use the Netlify hostname. Leave custom DNS untouched.
- Implemented: replace 15-second story polling with visible focus/visibility refresh and in-flight request suppression. Related-story errors no longer hide a readable story, and successful recommendations are reused for the current author. A confirmed missing snapshot clears the story on refresh. Audio access still depends on the gateway's live publication check. The JSON export UI now explains that media files are not bundled.
- Locally tested: focused public story regression verifies related fetch failure and subsequent removal after a focus refresh. No schema or storage changes.
- Offline investigation: the existing worker only serves the offline page after a navigation fetch rejects. It does not cache authenticated navigation responses. Previous hosted runs had connection/TLS failures even while individual route probes worked, so a stale worker or application defect has not been established. Recheck a fresh browser profile and a controlled offline/reconnect cycle before changing offline storage.
- Open Phase 1 gates: hosted signed-out audio playback and revocation, cross-account privacy, multi-device edit conflicts, ambiguous saves, and storage exhaustion/shared-device recovery. Do not use personal stories as fixtures.
- Remaining Phase 2: server pagination and dataset benchmarks, storage accounting and cleanup dry runs, compressed audio compatibility, portable media archives, durable offline/guest transfer tests, and deletion lifecycle coverage. Rollback this milestone by reverting its merge through a PR.

### Public reading deployment

PR #88 passed GitHub verification and Netlify preview checks. Netlify recorded main revision `4f0f81fa1b962ac2462fe627939bd75a7b53263e` as ready on deploy `6b0b505cccc0d3896d3ea7e6`. Hosted browser playback and the prior offline discrepancy remain open.

## Phase 2 · Bounded private journal

- Implemented: authenticated invoker RPCs paginate private previews (24 items with one lookahead) and separately aggregate account totals and the bounded calendar window. All search/filter work stays in Postgres. Preview bodies are capped at 150 characters. Full records still load for editing and existing JSON export. Added deterministic tie-breaking, owner/date and owner/title indexes, and page controls.
- Regression fixture: rollback-only pgTAP checks at 0, 24, 100, 1,000 and 10,000 rows, including a cross-account and anonymous boundary. These are functional bounds, not query or network latency measurements. Offset pagination can shift during concurrent inserts/deletes and deep pages cost more. Totals still scan the owner's bodies server-side, so CPU cost grows with the journal.
- Release prerequisite: apply and verify the additive migration on the selected hosted Supabase project **before** shipping frontend code that requires the RPCs. Leave the PR unmerged until CI and this prerequisite are verified. Local database checks require a disposable running Supabase stack.
- Rollback: revert the frontend through a PR first. The unused additive RPCs/indexes can remain in place. A separate reviewed migration can remove them if necessary. No journal content needs to change.

### Pagination release and production inventory

- PR #89 passed CI (315 frontend tests, pgTAP including all five synthetic library sizes, 31 voice checks) and preview checks. Applied the two RPCs and indexes through the hosted SQL editor in an additive transaction before merging. Verified authenticated EXECUTE and denied anonymous EXECUTE for both RPCs. Record this manual application before any future migration-ledger reconciliation.
- Netlify marked merge `d45d885412a0b83d6674edca988362e87d2c77cc` ready (deploy `6b0bb123fffecad408322b3d`). The live shell returned DearDaily. Authenticated hosted pagination remains unverified in a disposable browser.
- Hosted audio function definitions reconfirmed 256 MiB per account, 500 assets and 500 copies per account, and 640 MiB shared. Aggregate object metadata: 2.23 MiB private audio, 1.91 MiB public audio, 1.51 MiB other media. Actual object bytes and quota accounting can differ. No per-account usage dashboard or cleanup changes are shipped.
- Added a service-worker regression check for network failure, recovery on the next successful navigation, and no interception of private API or cross-origin requests. This is a worker contract test, not a real offline browser test. The hosted connection discrepancy remains unclassified at the browser level.

## Phase 2.5 · Portable journal backup

- Netlify marked #90 merge `82ce975bc121a0e5713a65996b087c90ace593d2` ready on the production channel. Hosted HTTP checks passed on 12 routes and 14 linked assets. Browser behavior and the pagination migration ledger still require separate verification.
- Implemented a separate ZIP export under Account privacy. It includes readable Markdown, rich documents and other snapshot data in JSON, current published snapshots, referenced photos and recordings, available catalog covers, and a versioned manifest. The existing JSON-only download remains available.
- The export reads under the current account's permissions. It writes directly to a local file where the browser supports this and uses a 64 MiB payload limit for in-memory downloads elsewhere. Files download individually, without tokens or signed URLs in the generated manifest. Cancellation or missing media aborts the operation. The account metadata is collected in memory, and a concurrent edit can affect consistency across requests.
- Local tests extracted Unicode Markdown, rich text and media bytes, wrote an empty export, streamed 1,000 entries, and exercised interruption and missing media. Local typecheck, lint, build, service-worker check and 320 frontend tests passed. Hosted authenticated backup remains unverified.
- Rollback: revert this milestone's merge through a PR. No migration or stored data changes.
- Open gates: hosted signed-out audio and revocation, cross-account privacy, multi-device conflict/retry, storage exhaustion and shared-device recovery. Remaining Phase 2.5 work includes storage accounting, deeper pagination and performance measurement, backup coverage for additional account media, offline recovery, compression and deletion. Premium mobile, pinning and search are separate follow-up milestones.

### Portable backup release

- PR #91 passed the verification job and Netlify preview checks. Merged as `0b1f894f084a9a945a21ac2b65bcec3e43f7e0d3`, and the Netlify deployments API confirmed that SHA ready on production. The protected preview route reached the sign-in screen in the browser. A live archive containing disposable hosted media remains unverified.
- Read-only Supabase catalog checks found both pagination indexes and both stable, invoker RPCs. Authenticated users have execute permission and anonymous users do not. The project has no `supabase_migrations.schema_migrations` table. A complete historical schema inventory is required to initialize trustworthy history. No ledger was initialized and no migration was replayed.

## Phase 2.5 · Account storage usage

- Implemented owner-scoped quota readback for private recordings, public copy reservations, journal photos, public photo copies and profile media. The publish confirmation offers a server estimate for approved audio. Existing upload and publication quota enforcement is unchanged.
- Added a read-only operator audit script that reports counts and bytes for tracked audio, physical objects, untracked and unqueued objects, and reservations without objects. The script returns aggregate data and performs no cleanup. Public copy reservations use source bytes, even when stored excerpts are smaller.
- Added rollback-only database coverage for empty usage, upload and copy reservations, an approved excerpt estimate, another account's private entries and anonymous access. Run `npm run db:test` on an isolated stack. Before merge, apply and verify the additive RPC on the hosted project after database checks pass. No production verification yet.
- Rollback: revert frontend changes first. The unused read-only RPC can remain in place or be removed by a reviewed migration. Existing recordings, media and quota enforcement require no rollback.

### Storage accounting release

- PR #92 passed the isolated GitHub verification job and Netlify preview checks. Local lint, typecheck and build passed. The local full test run timed out in the existing unified picker test while the other 319 tests passed. The GitHub run passed the full suite, database assertions and isolated media checks.
- Applied the new read-only RPC transactionally in hosted Supabase. Verified authenticated EXECUTE, denied anonymous EXECUTE and no result without an identity. The aggregate dry run found zero unmatched reservations, untracked or unqueued objects, or unknown sizes at the time it ran. Measured 3,085,188 private and 2,001,964 public audio bytes by object metadata.
- Netlify reports merge `b8bc1c096f960c7ceccc09531cd5b95f5e3c1815` ready on production. Authenticated browser display and publishing estimates still need a disposable account check.

## Premium experience · Mobile navigation and default theme

- Production browser baseline covered the landing, dashboard, journal, settings, editor, Explore and sign-in routes at 320, 375, 390, 430, 768 and 1280 px. Protected content did not have an authenticated fixture. The narrow journal showed cramped inline filter labels, and the mobile workspace used the desk-style dialog.
- Implemented a safe-area-aware mobile tab bar with active state, a dismissible bottom account sheet, reduced-motion support and labeled, touch-sized journal controls. Obsidian Black now provides the fallback before render and for new preferences. The additive database change updates the default without rewriting existing records. All six themes remain selectable.
- Rollback: revert the frontend release and restore the previous column default in a reviewed forward migration. No stored preference values require a rewrite.

### Mobile and theme release

- PR #93 passed CI after updating theme assertions and making the existing picker test use direct click events. The 320 px preview showed the account sheet anchored at the bottom and dismissed on a backdrop tap. The preview resolved Obsidian Black for a new browsing session. Hosted Supabase confirmed the new column default. Netlify marked merge `89104ce168f0b2af4305532386b763ca96257188` ready on production.
- Remaining mobile work includes authenticated editor keyboard and formatting, full-device verification, accessibility polish, and cross-theme visual review.

## Premium experience · Global search

- Added a public and workspace search dialog with Ctrl/Cmd+K, touch entry points, keyboard navigation, debounced requests and categorized results. Private search uses the existing owner-scoped journal page. New invoker functions search owned snapshots and the public directory with bounded result sets.
- The public directory returns visible profile names and public story titles. Owned search joins through the caller's journal RLS. Requests are canceled on close, query change or session change. The dialog stores results only in memory.
- Added a keyboard navigation test and a rollback-only visibility and ownership database fixture. Verify the additive RPCs on the hosted project after CI and before merge. Revert the frontend PR to remove search. The unused read-only RPCs can stay in place.

### Global search release

- PR #94 passed the GitHub verification job and Netlify preview checks. Applied both invoker RPCs transactionally in hosted Supabase. Verified anonymous EXECUTE on the public directory, authenticated EXECUTE on owned search, and denied anonymous EXECUTE on owned search. Merge `bbde9987f4ea80b506230f72031817d84df18319` is on main.

## Premium experience · Independent pins

- Implemented six private journal pins and six public profile-story pins per account. Private pins use independent rows and do not advance journal editor versions. Public pins apply only to attributed stories and clear when the byline changes or a snapshot is removed.
- Journal filters, list and gallery consume one ordered server result. Public profile pagination sorts pins before the existing publication order. Owner controls live on journal cards and in Published Stories. Profile visitors see a read-only pin marker. On mobile, buttons are visible and have 44 px targets.
- Added frontend tests for successful journal unpin and profile quota errors. Added rollback-only database tests for sorting, search, ownership, independent limits and unpublish behavior.
- Release gate: apply the tested migration with a short lock timeout before merging the frontend. For rollback, revert the frontend while preserving any pins; restore the prior page RPC through a reviewed migration if needed.

### Pinning release

- PR #95 passed GitHub verification and preview checks. Applied the schema changes with a three-second lock timeout. Hosted grants allow public reads of public pin markers, deny anonymous mutation and private pin reads, and permit authenticated use of the owner-checked pin functions. Merge `01cae5a316ce3edeef3f258463224934311d1e13` is on main. Authenticated browser pinning remains unverified.

## Phase 3 · Public indexing and profile accessibility

- The profile editor preview had a second level-one heading. Its heading is now level two while the public profile keeps its own level-one heading. Added generic raw sharing metadata, a static public-route sitemap, and raw Netlify noindex headers for workspace and account routes. Browser metadata for public stories/profiles comes only from confirmed public responses and is cleared when visibility cannot be confirmed.
- Added a repeatable raw HTTP indexing check and a frontend regression for removing the story canonical and title after withdrawal. Non-JavaScript crawlers still receive the generic shell on dynamic routes. Raw story-specific sharing metadata and HTTP 404/410 for missing stories remain open.
- README links to the live site and a separate contributor guide. No domain, authentication, moderation, or database changes. Revert the frontend and Netlify config through a PR if needed.

### Public indexing release

- PR #96 passed GitHub and Netlify preview checks after declaring the Node globals needed by the raw HTTP script. The preview served the four-route public sitemap, generic Open Graph metadata and noindex headers on seven sampled private routes. Merge `aad8fbb76c94cd9dd0a84cc59a8cb9bcab2022d7` is on main.
- `npm run android:debug` built the Capacitor APK successfully with JDK 21 and the installed Android SDK. No device or emulator was connected. Deep links, back, microphone and playback remain device verification tasks.

## Phase 2.5 · Account deletion request status

- Previously, the confirmation was transient and a dropped HTTP reply made it unclear whether a request had been saved. The privacy page now reads the caller's request timestamp and reconciles it after a failed or successful submission. Existing idempotent request insertion remains the write path.
- Added a focused browser-component regression for a lost reply and a rollback-only SQL fixture for repeat submissions, account isolation and anonymous access. Apply the read-only RPC only after CI and before merge.
- Fulfillment remains manual. Before enabling automatic deletion, verify identity, set an explicit retention policy, use a trusted resumable worker, track public revocation and object cleanup separately from database deletion, and exercise partial failures against disposable accounts. No production data was deleted.
- Rollback: revert this PR. The read-only function can remain, and recorded requests retain their original timestamps.

## Phase 2.5 · Audio format sizing

Measured with FFmpeg against a deterministic 16 kHz mono synthetic harmonic signal with pauses. Both compressed encoders used a nominal 24 kbit/s target. These values measure file size for one signal, and do not establish spoken-voice quality, user-device compatibility, or safe clip handling.

| Length      | WAV bytes | Ogg Opus bytes | M4A AAC bytes |
| ----------- | --------: | -------------: | ------------: |
| 30 seconds  |   960,078 |         86,666 |        56,858 |
| 60 seconds  | 1,920,078 |        176,861 |       116,985 |
| 300 seconds | 9,600,078 |        898,421 |       592,359 |

- The five-minute sample is a benchmark only. Production recordings remain limited to three minutes. The gateway currently accepts PCM WAV and creates approved excerpts with a bounded WAV parser. A compressed upload or copy path must preserve authorized clip ranges, revocation, older recordings and accurate seeking. It was not enabled.

## Phase 1 follow-up · Ambiguous saves and shared-device recovery

- PR #98 passed CI and preview checks. After a guarded update misses or a retry collides with an existing insert, it reads only the caller's row and confirms success only when the next version and all submitted fields exactly match. Differing or later revisions remain conflicts. Regression coverage also exercises the existing offline-to-online event path. Netlify marked `833be4391150fde3c2dd195f34cbf6f351736ec8` ready. Hosted multi-device conflicts and a real lost reply remain unverified.
- Recovery copies can persist after sign-out for interrupted saves. Corrected the settings description and added owner-scoped download and confirmed local removal controls in Account privacy. The same existing browser storage keys and journal recovery workflow remain. Other accounts' keys and guest drafts are excluded from these controls. There is no automatic purge or cloud deletion.
- Browser-local recovery is still readable by someone with access to the same browser profile or its tools. IndexedDB migration, storage-exhaustion coverage and hosted shared-device recovery remain pending. Revert this PR to remove the controls without changing locally stored recovery keys.

- PR #100 passed the isolated verification job and Netlify preview. Recovery controls merged as `7ee2573f0959375a241c982981b95d3ffe3d4e8b`. Hosted confirmation requires a disposable signed-in browser.

### Deletion request release

- PR #97 passed isolated CI and Netlify preview. Hosted Supabase confirmed authenticated access, anonymous denial and no timestamp without an identity. Merge `7b0bb647f188cd99b01c4eec6f06c992c5501c9f` is on main. A real account's lifecycle was not exercised.

## Phase 2.5 · Journal cursor pagination and performance measurements

- Deep pages previously skipped all preceding rows, and inserts or deletes before the boundary could repeat or omit entries. The new opt-in page RPC uses a boundary containing the last visible row's ID, date, title and pin timestamp. The previous RPC remains for compatibility. Newer inserts and removal of the boundary row do not shift the next request. Reordering a row while browsing can still move it across the cursor.
- The dashboard preserves the 24-row display, one lookahead, filters, sorting and pin precedence. It keeps prior cursors in memory for Previous and clears them on filter or pin changes. The overview is still a separate call and still computes words from the owner's text.
- Synthetic SQL tests include a deleted boundary and newer insertion, title sort, ownership and bounded results. The fixture reports mean database execution time over five queries and result JSON size at 100, 1,000 and 10,000 entries. Measurements are diagnostic and do not gate CI on a runner-specific latency threshold.
- Public shell benchmark from matched immutable Netlify builds, using `curl --compressed` for the shell and its directly linked JS/CSS. PR #90 baseline sent 192,146 JS and 22,842 CSS bytes across 10 assets. PR #96 sent 195,883 JS and 23,824 CSS bytes across 13 assets. This is a small increase, with editor/lazy assets, images and API responses excluded. Three-sample median raw shell TTFB varied between 553–957 ms for the baseline and 556–734 ms for #96. These samples do not establish an improvement in network or render performance.
- Public search returned the correct empty state at 390 px on production, with zero captured console errors in that interaction. Browser Resource Timing was unavailable in the hosted test interface. Core Web Vitals, authenticated editor rendering, media timings and physical Android devices remain unmeasured.
- Release gate: run CI and verify the new function and grants on the hosted database before merge. Rollback the dashboard PR first. The old function is still available.

### Cursor and device checks

- CI benchmark for the tested synthetic dataset averaged 0.73 → 0.26 ms at 100 entries, 2.85 → 0.81 ms at 1,000 and 23.24 → 6.21 ms at 10,000 on the deepest sampled pages. Page JSON was 1,520 or 6,080 bytes in these samples. This is server execution time, from one runner, and excludes HTTP and render time.
- Hosted Supabase verified authenticated EXECUTE, anonymous denial and empty results without an identity for the cursor RPC.
- The debug Android APK installed and the main activity reached the foreground on a fresh Android API 36 emulator. No physical-device, microphone, authenticated flow or deep-link claim follows from this startup check.

### Cursor and overview release

- PR #99 merged as `031bea137f6de4bfc8183f8f933876a6e5c3fa30`. Netlify recorded the exact revision ready on production. Hosted database access checks passed. Signed-in pagination in a hosted browser still needs a disposable account.
- The old overview tokenized every entry body on every dashboard load. PR #101 moved word counts into a separate owner-scoped table, maintained on insert, relevant edit and delete. Supabase verified the backfill matched the source count for all entries and denied anonymous reads and direct authenticated mutation. Netlify marked `b8d5ee952856b0c1a3b8b972b8d77ecc16583b91` ready. Entry bodies and edit versions did not change. To roll back, restore the original overview function first. Leave the derived table intact until its triggers and dependencies have been reviewed.

## Premium experience · Search startup and motion

- Search originally shipped its dialog code in the initial bundle. The shell now defers it until a user opens search and announces a retry message if the module cannot load. A route or identity change closes the old search context. Added short entrances for the first few cards with reduced-motion support.
- Responsive browser measurements surfaced transient horizontal overflow when desktop sidebar margin animated across the mobile breakpoint. The mobile workspace now adopts the zero-margin layout immediately. Desktop sidebar animation remains available.
- Revert the PR to restore the prior rendering and initial search bundle. No database migration.

## Release gates still open

- Dedicated hosted account coverage is needed for signed-out public audio, unpublish revocation, cross-account privacy, concurrent edits, ambiguous replies, storage failure, shared-device recovery, backup including hosted media and all account deletion stages. Isolated CI covers database permission, publish and audio/image lifecycle cases. The production checks ran without personal entries.
- Controlled offline browser relaunch, deeper durable storage changes and compression rollout need privacy and device compatibility checks. Current encoding stays WAV and there is no automatic conversion of historical recordings. Account deletion remains manually fulfilled.
- A hosted SQL audit found no Supabase migration ledger. Manual applications are tracked here. Establish a full historical baseline before initializing migration history or enabling automated migration pushes.
- Use the verified Netlify host. No changes were made to the custom domain. Raw dynamic story metadata and HTTP status, physical Android flows, all-theme contrast and manual assistive technology checks are still pending. Keep public registration at the existing release gate until the hosted safety checks have been completed.

### Integrated measurements and search release

- The combined main CI run on `031bea1` passed 332 frontend tests plus the isolated database and media lifecycle checks. At 10,000 entries, its deep-page cursor averaged 6.11 ms versus 21.79 ms for offset. The cached overview averaged 4.14 ms versus 170.47 ms in the pre-cache cursor PR run. The two CI runs used the same synthetic test shape on different runners. The mutation path now computes counts once per relevant edit.
- PR #102 passed CI and preview. At 320 px, a disposable guest entry autosaved, adopted its stable URL and reopened after a reload. The journal width stayed at 320 px immediately after resizing down from desktop. The 320 px account sheet and 390 px search panel were visually checked. The search returned its empty state; guest testing did not require access to a personal account.
- PR #102 merged as `69a20377b30fd83f5effc3070469c2e7d044bb6c`. Search loading, auth and network access remain gated by existing permissions.

## Final quality · Narrow mobile titles and profile pin controls

- **Confirmed mobile issue:** at 320 px, the automatic date title was clipped inside the editor input. A narrow-only title scale now keeps the entire date legible in the compact writer; in the rich editor the optional music control moves below the title so both controls remain reachable.
- **Profile pinning:** the signed-in owner can pin and unpin published cards from their own public profile. The client only reveals controls after `my_public_profile()` confirms the authenticated username and visibility; the existing owner-checked RPC remains authoritative. Visitors and profile previews remain read-only. Profile cards use the existing independent six-story limit and show 44 px controls on touch devices. Reordering uses a short FLIP transition only when reduced motion is not requested.
- **Coverage:** tests exercise owner pin/unpin and read-only visitor behavior. A static token contrast calculation checked primary, muted, emphasis, and button text pairs against all six palette surfaces; all checked normal text pairs were at least 4.5:1 and all focus/background pairs exceeded 6:1. This is token-level evidence, not a complete rendered WCAG audit.
- **Browser evidence:** production Netlify mobile views were checked for the landing page, fictional sample gallery, guest writer, mobile account sheet and search. At narrow width, the account sheet dismissed on an outside tap and search closed on Escape. The compact date title was rechecked on local disposable guest content. No real entry was edited, published or removed. No screenshot files were retained in the repository.
- **Checks and release:** `npm run typecheck`, `npm run lint`, `npm run test -- --maxWorkers=2` (336 tests / 80 files), and `npm run build` passed locally. PR #104 passed GitHub verification and Netlify preview/header checks, then merged as `3325630b7eb639ff7293ed81da6dd422c6065b65`. Netlify's deploy history identifies production deploy `6b0d3c92faba04a8aefd37e3` as `main @3325630`, published at 12:06 PM Europe/Istanbul on November 30, 2026; the public shell serves the matching `index-W4-uGT7h.js` bundle. The verified host remains `deardailyy.netlify.app`; custom-domain configuration was not changed.
- **Hosted gates still open:** authenticated disposable-account isolation, audio consent/playback/revocation, cross-device conflicts, ambiguous saves, quota exhaustion, signed-in recovery, media-complete backups, and authenticated search/pinning. No dedicated disposable credentials are present in this checkout; do not use the account active in a personal browser session as a substitute.
- **Still gated:** compressed audio rollout, durable offline database migration, automatic account deletion, historical migration-ledger initialization, server-rendered story previews and HTTP not-found/revocation status changes. These require the safety verification and hosted prerequisites documented above. No production schema or user data changed in this milestone.
- **Rollback:** revert the UI release through a normal PR. The title changes are CSS-only. Public-profile pin controls can be removed independently while preserving existing pin data and backend limits.

## Phase 2.5 and Phase 3 · Guest onboarding and import

- The landing page's start-writing action sent visitors into registration despite an existing device-local editor. It now opens the writer directly, and the demo banner describes local saving accurately.
- A retried transfer previously generated a different cloud ID on reload, which could duplicate the imported entry. Transfer now uses the validated local UUID and a dedicated account recovery key. A confirmed save removes the guest copy, while failed or conflicting saves preserve it. The normal version guard and account ownership policy remain in force.
- Tests cover the public start-writing route, stable transfer identity, the guest storage quota failure path and editor first-save/reconnect behavior. Hosted transfer between guest and account still requires a disposable account. No database changes. Revert this PR to restore the prior routing and transfer behavior.

## Final mission · CI runtime and dependency audit

- Updated the verification workflow to GitHub-maintained checkout v5 and setup-node v6 so action runtimes use Node 24 on GitHub-hosted runners. The project runtime remains Node 22. The workflow's explicit npm cache setting is unchanged.
- `npm audit` identified nine moderate advisories in development/lint dependencies. `npm audit fix` updated compatible lockfile resolutions without changing direct dependency ranges; clean `npm ci`, typecheck, lint, all 336 frontend tests, production build and the service-worker contract check passed, and the full audit now reports zero vulnerabilities. GitHub verification is the release gate for the workflow-runtime change.
- No application runtime, database, media, account, Netlify or production data changes. Roll back by reverting this scoped PR; no data rollback is required.

## Final mission · encrypted backup preparation (2026-12-04)

- **Prepared locally:** PostgreSQL 18.7 client/server tools were downloaded from the configured CachyOS package mirror, checked against the CachyOS signing key, and extracted into a user-only directory without a system install. `pg_dump`/`pg_restore` version checks, a local server query, and a synthetic custom-format dump/restore round trip passed. No production DB connection or content read occurred.
- **Backup kit:** Private scripts under `$HOME/Backups/DearDaily` collect the full database and Auth tables, Storage metadata, an encrypted inventory of Storage objects, per-object SHA-256, and a mode-0600 encrypted output. Raw exports are staged in RAM-backed `/dev/shm`; the available swap is zram. Scripts prompt locally without echoing the database password or Storage API key. A local PostgreSQL restore is attempted and records `blocked` if managed Supabase extensions are missing. Synthetic nested Storage export passed against a local mock API. The private backup kit is not committed.
- **Confirmed hosted gate:** Supabase project `tauqionxprutoahymjgu` is on Free and its dashboard reports no managed backups. PR #139 and PR #155 still have passing CI and preview checks, but neither is merged. Neither migration was applied.
- **Implemented:** Reworded photo-upload and media-cleanup messages so users are not shown the obsolete journal-draft concept; added regression coverage for the upload error wording.
- **Verified:** typecheck, lint, production build, and all 378 frontend tests passed. Backup shell/Node syntax checks and synthetic local database/Storage workflows passed.
- **Still owner-gated:** The production database password must be entered privately to create the first encrypted DB/Auth backup. A legacy Supabase `service_role` key must be entered privately for the read-only object export. Full restore success, hosted account lifecycle, private-media revocation, and OAuth/Turnstile user flows remain unverified. Registration stays closed.
- **Still unresolved:** Offline access to previously cloud-saved entries after a cold offline reopen, cross-device conflict behavior, production media export and restoration, external mail/provider verification, correct dynamic story HTTP status/metadata, and physical Android release checks remain open. No production data, configuration, or schema changed in this milestone.

## Final completion mission · Production security and release checkpoint (2026-11-30)

- **Release identity:** PR #106 merge `f9efca44417e7fb5c4c518081363ae144399e87d` passed GitHub run `46392971993`. Netlify production deploy `6b0d44da9f0a8df78859de13` published that exact SHA at 09:42 UTC. The live Netlify host returned HTTP 200; `scripts/check-hosted-baseline.mjs https://deardailyy.netlify.app` passed 12 route shells and 17 linked/offline assets. Custom-domain configuration remains untouched.
- **Dependency state:** full `npm audit` and production-only audit each report zero vulnerabilities after #106. Project runtime remains Node 22; GitHub actions use maintained Node 24 action releases.
- **Hosted Auth configuration (read-only):** email and Google sign-in are enabled; email confirmation is required; anonymous sign-in and manual account linking are disabled; Cloudflare Turnstile CAPTCHA is enabled. Supabase's leaked-password screening is disabled. New-user signups are currently enabled despite the launch requirement to keep registration closed while critical privacy/publication gates remain open. This setting was not changed because it changes who can create accounts. Site URL is the verified Netlify host, with four exact callback/reset URLs (localhost and Netlify) and no wildcard redirect.
- **Hosted database inventory (read-only):** verified project `tauqionxprutoahymjgu`, `main` / `PRODUCTION`, Supabase Free plan. The catalog showed 25 app relations with RLS enabled, 24 app policies, 26 non-internal app triggers, 53 valid app indexes, and two gateway-only `storage.objects` policies. All 45 app `SECURITY DEFINER` functions had `search_path=''`; anonymous execute was limited to the two public profile/rhythm functions. `journal_word_counts` and `private_journal_pins` do not force RLS but have authenticated owner-scoped read policies. Storage buckets are private. No row contents or personal data were queried.
- **Migration limitation:** `supabase_migrations.schema_migrations` is absent. Production catalog inspection did not compare every definition and historical data transformation against all 28 checked-in migrations. A hosted migration baseline was not initialized. Local Docker is unavailable in this environment and no Supabase CLI access token is configured, so a fresh local schema dump could not be produced. CI's isolated database suite remains green; this is not evidence that production history is reconciled.
- **Independent security improvement in progress:** explicit Netlify Permissions-Policy now denies camera and geolocation while retaining microphone access only for the same origin. Static CI and live-header checks were added. The change is not complete until PR/preview checks pass and the matching production deployment header is verified.
- **Still unverified:** disposable-account cross-account isolation, signed-out public audio and revocation, multi-device conflicts, ambiguous saves, quota/storage exhaustion, shared-device recovery, hosted media ZIP export, account deletion fulfillment, true offline relaunch, audio compression/compatibility, social metadata and story-specific HTTP status, rendered WCAG/keyboard/reduced-motion checks, physical Android flows, and real device performance/CWV. Do not describe these as production verified based on CI fixtures alone.
- **Owner action for release readiness:** decide whether to disable the currently enabled public signup setting while the listed privacy/publication checks remain incomplete. No signup or other security setting has been changed.

## Final completion mission · Release checkpoint follow-up (2026-11-30)

- **Browser permission policy:** PR #107 (`a2e8ebecb0ff7aa6a544059930997dcf4d0612a4`) merged after GitHub verification run `46395506657` passed frontend checks, 336 tests, isolated Supabase startup/reset, database tests, voice lifecycle smoke, profile-image permissions, and cleanup. Netlify header/redirect checks and the preview route probe passed. Production deploy `6b0d49ed325705b0cec014f0` published the exact merge SHA at `10:03:47Z`. The live response to `/` includes `Permissions-Policy: camera=(), geolocation=(), microphone=(self)`; the live baseline again passed 12 routes and 17 linked/offline assets. To roll back, revert PR #107 through a normal PR and verify the replacement production deployment.
- **Signup launch gate:** after confirming the Supabase project `tauqionxprutoahymjgu` is the hosted `main` / `PRODUCTION` project, disabled “Allow new users to sign up” in Supabase Auth and reloaded the dashboard; it remained off. Existing email/Google sign-in, email confirmation, and current accounts remain enabled. This is a hosted configuration change and is not represented by a repository commit. Re-enable only after the privacy/publication safety gates are resolved and the owner approves public registration. No users or journal records were read or changed.
- **Release status:** the route and asset surface, application shell, deployment identity, security header, and signup setting are production verified. The deeper production data-integrity, media, synchronization, account lifecycle, accessibility and device checks listed above remain open; passing isolated CI does not close them.

## Final completion mission · Registration surface alignment

- **Confirmed mismatch:** after the hosted Supabase signup control was disabled, the production Netlify client still showed an enabled “Create account” action and the normal signup form. The hosted browser first showed a transient Turnstile verification error; on a subsequent load Turnstile completed and exposed the mismatch. No credentials were entered and no signup attempt was made.
- **Implemented:** Netlify's versioned build configuration forces `VITE_ALLOW_SIGNUP=false` in all deploy contexts; a static regression guard protects this value. Landing and sign-in pages hide account-creation links unless both the UI signup flag and CAPTCHA key are present. Guest publish copy explains that existing accounts can publish and new registration is closed. The direct sign-up route remains blocked by its existing `signupClosed` logic.
- **Verification:** PR #109 is merged and production verified (details below). Targeted auth/landing tests passed all 25 cases; the complete CI suite passed 339 tests. Typecheck, lint, build (2,242 modules), Netlify config guard, preview route/asset checks, and rendered production signup checks passed. Netlify docs confirm `netlify.toml` values override same-named UI/API variables, so dashboard drift cannot reopen the client UI.
- **Rollback:** revert PR #109 through a normal review and deployment. Keep the hosted Supabase signup guard off during any rollback. Do not reopen registration until privacy/publication readiness gates have been reviewed together.

## Final completion mission · Production verification follow-up (2026-11-30)

- **Registration closure release:** PR #109 merged as `42d4d9a47ae54617241bc9876d36b58ae7c2f9f9`. GitHub run `46398096003` passed all 339 frontend tests, lint, typecheck, build, service-worker checks, the signup config guard, isolated Supabase reset/database tests, private-entry/public-voice smoke, and profile-image permission checks. Netlify production deploy `6b0d4d8a84faf21238c942a1` published the exact SHA at `10:19:14Z`. The production auth page now visibly says `CLOSED BETA` and “Registration is currently closed,” with form controls and account creation disabled. The sign-in view no longer advertises account creation. Turnstile completed in the hosted signed-out route; no credentials were entered and no signup attempt was made. The existing browser later showed a retained session on the landing page, so no account or private content was opened.
- **Production checks:** `scripts/check-hosted-baseline.mjs https://deardailyy.netlify.app` passed 12 route shells and 17 assets. `scripts/check-public-indexing.mjs` passed sitemap, robots and noindex assertions for seven private routes. `/` returned HTTP 200 with the expected Permissions-Policy. The custom domain remains untouched.
- **Current delivery sample:** four sequential warm Node `fetch` samples per public SPA route, discarding the first and reporting the median of the remaining three, returned 51–57 ms headers and the same 2,539-byte HTML shell for `/`, `/explore`, `/explore/samples`, `/auth/sign-in`, and `/app/write`. This is one environment's static HTTP timing, not repeatable global latency, browser paint, interaction readiness, authenticated data, image loading, LCP/INP/CLS or Core Web Vitals. The current production build's main entry chunk is 340.67 kB (104.84 kB gzip); the 421.33 kB markdown editor bridge is a separate lazy chunk (132.46 kB gzip). Prior entry-size measurements are documented above; avoid claiming a user-visible speedup from these sizes alone.
- **Confirmed public-routing gap:** raw HTML for the fictional sample route `/explore/samples/long-way` returns HTTP 200 with the generic DearDaily title/OG title; an unmistakably nonexistent `/not-a-real-story-20261130-qa` path also returns HTTP 200 with that generic metadata. The sample route is intentionally noindex. No real user's story/profile or private content was fetched. This confirms the static SPA fallback cannot supply per-story social metadata or truthful server HTTP status before client rendering.
- **Why not deployed here:** a correct dynamic response needs a server-side route that reads only explicitly public story fields, distinguishes missing/unpublished/revoked content and avoids caching private data. Netlify documents metered Edge Function invocations/web-request usage, with allowances and overage behavior varying by plan. This environment is signed out of the Netlify dashboard, so the project's current plan and remaining allowance cannot be verified. Do not ship a per-request Edge runtime without checking Billing → Current services → Plan details and confirming it will remain inside the no-cost allowance. Source: [Netlify Edge Functions usage and billing](https://docs.netlify.com/build/edge-functions/usage-and-billing/), [Netlify credit usage](https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/how-credits-work/).
- **Other launch gates remain open:** dedicated disposable-account privacy/audio/conflict/quota/backup checks; genuine offline relaunch and shared-device recovery; Android physical-device/audio/keyboard checks; compressed-audio compatibility; safe deletion fulfillment; exhaustive hosted migration reconciliation; rendered all-theme WCAG 2.2 AA and measured Core Web Vitals. No personal account, journal, recording or production database row was used in this milestone.
- **Rollback:** #109 can be reverted through a normal PR; preserve the hosted Supabase signup restriction during rollback. The documentation-only follow-up requires no data rollback.

## Final completion mission · Follow-up evidence (2026-11-30)

- **Documentation checkpoint:** PR #110 merged through the normal workflow as `aebffcd2750038c2d1518b8300fa11ead99ec3fd`. CI verification passed; Netlify preview, header and redirect checks passed. Pages-changed correctly skipped a production publish because this PR only changed documentation. Application production therefore remains the exact #109 release recorded above.
- **Netlify cost boundary:** the owner reports the project is on Netlify Free with auto-recharge off. The remaining balance and whether this team is on current credit-based or legacy pricing were not provided. Current credit-based Free documentation specifies 300 credits/month with a hard limit, no recharge, and pausing all web projects at zero; web requests (including Edge Functions) consume 2 credits per 10,000 requests. Accounts created before 2025-09-04 may still use legacy pricing. See [Free plan and credit limits](https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/credit-based-pricing-plans/) and [Edge Function invocation accounting](https://docs.netlify.com/build/edge-functions/usage-and-billing/). No Edge Function or server function was added; first verify the exact billing model, balance and the impact on the whole team's projects before introducing dynamic server-side story metadata.
- **Production visual spot-check:** opened the fictional sample gallery and one fictional sample story in a new production tab. At 1280×720, 390×844 and 320×740 the document had no horizontal overflow; the sample story remained readable at 320 px. There were no captured console errors or warnings and no broken images on the inspected sample page. The story heading and body rendered. No account menu, private page, real user's story or personal content was opened. This was a narrow visual spot-check, not a complete responsive, accessibility, audio or signed-out test matrix.
- **Unchanged routing gap:** the static SPA fallback remains required for deep links, while unknown and dynamic story paths return the same generic shell at HTTP 200. Client-side metadata updates cannot make the initial HTML crawler-specific. A story-aware response still requires server-side processing; it is deferred until the Free/legacy usage model and remaining allowance are confirmed, to avoid exhausting shared hosting credits or enabling unbudgeted metered behavior.
- **Checks repeated after #110:** production baseline passed 12 route shells and 17 assets. Sitemap, robots and noindex checks passed for the seven tested private routes. These are shell/config checks, not authenticated account or content verification.
- **Rollback:** this checkpoint changes documentation only. No production database, account, content, media or configuration was changed.

## Design evolution · Home, guest writing, Explore and themes (2026-12-01)

- **Starting point:** continued from fetched `main` at `85b5cac` (PR #111). No previous implementation of the new Home sanctuary or Discover/Stories/People Explore redesign was present. The six palettes and global theme route handling already existed, but theme settings could become unusable on cloud read failure and the first signed-in render could briefly use the guest palette.
- **Implemented on branch `feat/design-evolution-home-guest-explore`:** theme startup now uses the last confirmed preference from a per-account theme-only browser key, then refreshes from cloud. Cloud failure keeps the selector available for session-only preview without overwriting guest or account preferences. Settings explains the unsynced state. Obsidian Black remains the new-user fallback and all six themes remain supported.
- **Home:** replaced fabricated guest dashboard content with device-local drafts and real saved writing days. Guest drafts update Home and Journal immediately after local saves. Authenticated Home now shares the same editorial greeting, daily prompt, weekly writing rhythm and accurate saved-memory counts using fetched journal data. New and active journals receive clear empty/continue-writing states without a social feed.
- **Guest editor:** reuses the same mood/category controls and, when the existing reviewed rich-editor flag is on, the same rich-text and page-appearance components as the signed-in editor. The guest screen states that pages remain on the device, removes the misleading `Private/Public` toggle, and keeps publishing behind account sign-in. Photo uploads remain correctly sign-in/cloud gated with an explicit explanation; this does not silently imply local photo storage.
- **Explore:** rebuilt the signed-in discovery screen with integrated public-only story search, Discover/Stories/People tabs, existing public categories, local recent searches, result states and story cards. People search selects only public profile columns, requires `visible = true`, validates usernames, and limits results to 12. The fictional gallery remains separately labeled. No private journal search is mixed into Explore.
- **Visual verification:** the local browser preview was inspected read-only at a phone-sized viewport for Home and Explore. Home showed the sanctuary layout and five-item bottom navigation; Explore showed integrated search, tabs, categories, story cards and the same bottom navigation. The PR preview was also inspected in a desktop browser for the landing page and guest writing screen; the latter clearly states that entries stay in the browser and sign-in is needed to sync or publish. No screenshot file was retained. Tablet and all four requested phone widths were not individually browser-verified in this milestone.
- **Regression checks:** `npm run typecheck`, `npm run test -- --maxWorkers=2` (345 tests / 82 files), `npm run lint`, `npm run build`, and `git diff --check` passed locally. The new guest writer tests confirm metadata parity, clear device privacy, and real local draft persistence. Theme tests cover all six saved palettes, navigation, refresh, keyboard selection, reduced motion, blocked storage and account-scoped caching behavior.
- **Not performed:** no authenticated disposable account was available for hosted cloud theme persistence, account switching, cloud journal isolation, guest transfer or publish actions. This milestone did not run Supabase DB tests, change any migration, use production write APIs, modify personal entries/media, change Netlify settings, or consume paid hosting services. Browser visual checks are not a substitute for full keyboard/screen-reader, contrast measurement, tablet/desktop, Android, or 320/375/390/430 px testing.
- **Release state:** PR #112 was squash-merged as `36c1b08f74beccb9ecf5cb111999a9de8266ca2a`. Required GitHub `verify` passed; Netlify header, redirect and deploy-preview checks passed (the pages-changed check skipped as expected for this app change). Netlify's deployment API reports production deploy `6b0e1f33369e318cec7f5099` ready for the exact merge SHA and published at `2026-12-01T01:13:44Z`. `scripts/check-hosted-baseline.mjs https://deardailyy.netlify.app` passed all 12 route shells and 18 linked/offline assets after publication; the production root returned HTTP 200. The verified working deployment remains `https://deardailyy.netlify.app`; custom-domain configuration remains untouched and the owner-confirmed Free plan boundary is respected.
- **Follow-up responsive verification:** on the merged PR #112 preview, visually inspected Home at 320 px and 1440 px, the guest writer at 320 px, and Explore at 430 px. Home, Journal, Write and Explore all rendered their main headings at 320, 375, 390, 430, 768, 1024 and 1440 px. At all 28 route/width combinations, `document.documentElement.scrollWidth` and `document.body.scrollWidth` did not exceed `innerWidth`. The five-item mobile navigation was visible at phone widths, and the account sheet opened and dismissed on an outside tap at 320 px. The preview explicitly labeled its sample workspace as fictional. No forms were submitted and no journal content was created, changed or published. A production `/app` navigation encountered an existing signed-in browser session, so that check was stopped immediately; all subsequent checks used the isolated PR preview.
- **Remaining design work:** physical mobile/Android testing (including keyboard and safe-area behavior), full keyboard and screen-reader review, reduced-motion interaction review, and rendered contrast checks for every theme remain open. Authenticated route, search and theme synchronization checks still require a dedicated disposable account. Before/after screenshots were visually compared in-browser, but no PNG artifacts were retained. Preserve existing launch gates for public audio, private isolation, multi-device conflicts, quota recovery and dynamic story HTTP metadata.
- **Rollback:** revert merge `36c1b08f74beccb9ecf5cb111999a9de8266ca2a` using a normal PR. Theme cache entries contain only theme IDs and can be ignored after rollback. Device journal content format and cloud schema are unchanged; no database or production data rollback is required.

### Design research follow-up

- **Research date:** 2026-12-01. Reviewed current first-party product/help pages for [Stoic](https://www.getstoic.com/features), [Day One](https://dayoneapp.com/features/journaling-suggestions/), [Apple Journal](https://support.apple.com/en-ke/guide/iphone/iphf965002cf/ios), [Instagram Search & Explore](https://about.instagram.com/features/search-and-explore), [Medium](https://help.medium.com/hc/en-us/articles/115012586467-Your-homepage), [Substack](https://support.substack.com/hc/en-us/articles/19291693034004-Getting-started-on-the-Substack-app), and [Linear](https://linear.app/docs/search). Product availability and layout can vary by region, plan, platform, and app version; this is a pattern review, not a pixel-level reproduction.
- **Patterns applied:** guided prompts and a light writing rhythm support a calm blank-page start; recent memories keep Home personal and utility-oriented; Explore combines direct search, topic discovery, and distinct story/person result modes; reading cards foreground authorship and text; guest and account views share writing controls while cloud/publishing boundaries stay explicit; global search remains keyboard-accessible. Apple’s privacy model also reinforces the choice not to infer or import sensitive activity into prompts without explicit selection. Linear’s searchable navigation and contextual controls support discoverability without permanently displaying every action.
- **DearDaily-specific decisions:** the research did not justify algorithmic recommendations, social-feed density, AI analysis of private writing, or automatic access to device activity. Explore stays restricted to public data and available infrastructure; Home remains a writing sanctuary; the editor retains progressive disclosure; theme identity remains a six-palette system with Obsidian Black as the default. These choices match DearDaily’s privacy-first and no-added-cost constraints.
- **Evidence boundary:** PR #112 contains the implementation and automated regressions; PR #114 contains the responsive browser matrix. The preview was inspected on the theme settings page and the guest preview preference was restored to Obsidian Black before the tab was closed. These checks do not establish signed-in cloud preference sync, physical-device ergonomics, or a complete rendered accessibility audit. No app code or production data changed in this research follow-up.
- **Sources:** [Stoic prompts and reflection](https://www.getstoic.com/features); [Day One Journaling Suggestions](https://dayoneapp.com/features/journaling-suggestions/); [Apple Journal settings and suggestions privacy](https://support.apple.com/en-ke/guide/iphone/iphf965002cf/ios); [Instagram Search & Explore](https://about.instagram.com/features/search-and-explore); [Medium homepage and story search](https://help.medium.com/hc/en-us/articles/115012586467-Your-homepage); [Substack app reading queue and discovery](https://support.substack.com/hc/en-us/articles/19291693034004-Getting-started-on-the-Substack-app); [Linear search and keyboard access](https://linear.app/docs/search); [Linear contextual menus](https://linear.app/now/invisible-details).

### Hosted offline-fallback investigation

- The service worker's navigation handler is network-first: it calls `fetch(request)` and only returns the cached `/offline.html` when that navigation fetch rejects. It does not cache or replay the application shell for routes. Its cache is limited to the offline page and the 192 px icon; non-navigation requests for app bundles and APIs are not intercepted. `/sw.js` is served with `Cache-Control: no-cache`.
- The production in-app browser had previously displayed the offline fallback even while direct HTTP route checks succeeded. On 2026-12-01, the first full probe returned all 12 route shells, then one concurrent asset request timed out. Direct `curl` checks for `/` and `/sw.js` returned HTTP 200. A repeat of `node scripts/check-hosted-baseline.mjs https://deardailyy.netlify.app` then passed all 12 route shells and all 18 linked/offline assets.
- **Assessment:** no stale-shell behavior or confirmed production application defect was found. The fallback is consistent with a navigation fetch failure in that browser session; the isolated preview rendered normally. The first transient asset timeout and earlier browser failures indicate that browser-session/network reliability remains worth rechecking, but they do not establish a persistent host or service-worker bug. No worker, app code, cache, user data or production configuration was changed.
- **Verification status:** direct production HTTP is verified at this checkpoint; reproducing the original in-app-browser failure under a controlled network and clearing a stale worker are not verified. No production claim is made about a user's separate browser or device.

### Current production artifact checkpoint

- At 2026-12-01 06:20 UTC, the production route/asset probe passed all 12 route shells and all 18 linked/offline assets. The production entry bundle is `/assets/index-B718uG_2.js`; read-only inspection confirmed it contains the new Home heading, theme-settings heading, and Explore Discover/Stories/People labels. The root returns HTTP 200 and retains the expected microphone-only same-origin Permissions-Policy. This verifies that the design is present in the currently served application bundle.
- PRs #115 and #116 contain documentation only, their Netlify pages-changed checks skipped production publishing, and neither changed application assets. Earlier Netlify metadata recorded production deploy `6b0e1f33369e318cec7f5099` for the #112 merge. The current Netlify deployment API is unavailable in this checkout (no Netlify CLI or API credential); therefore this checkpoint does not re-attribute the current production bundle to an exact Git SHA or deploy ID. The exact latest production deployment identity remains pending independent metadata access, despite successful live route, asset, header, and feature-marker checks.

## Official domain and search foundation

- The apex serves HTTPS, www redirects permanently to the apex, and the old Netlify host still loads. The repository now points its sitemap, robots directive, social image, and client canonicals at the apex. The homepage describes guest writing in plain language and links to a static guide with six original prompts. Search users can read the guide with JavaScript disabled. The app accepts apex web authentication return URLs while retaining the legacy origin and Android callbacks.
- The outbound redirect from the legacy origin is deferred until local recovery and transfer are verified. Local drafts, sessions, and recovery data are origin scoped. Users should open the original browser and host and save copies of entries through the editor export controls before moving. Keep browser data until the copies are verified. No automatic transfer is enabled.
- Hosted setup to verify in Supabase Auth URL Configuration: set Site URL to https://deardaily.blog, add exact apex URLs /auth/callback and /auth/reset-password, retain existing legacy and mobile redirects, and check email templates and the Google redirect URI shown by Supabase. Add deardaily.blog in Turnstile hostname management and to MEDIA_ALLOWED_ORIGINS while retaining existing origins. Verify confirmation, reset, OAuth and media with disposable accounts before redirecting legacy traffic. Public registration stays closed.
- Initial opportunity is intent fit, with no search volume estimate. Penzu competes for private diary searches. CozySpace and Quick Note already compete on no signup. Day One and stoic. compete on reflection and routine. Medium and Substack fit publishing and discovery intent, which is secondary to DearDaily’s guest writing flow. Prioritize branded terms on the homepage, “online journal no sign up” on the same homepage, and “how to start journaling” and “daily journal prompts” on the guide. Broad terms such as “daily blog” have mixed intent and low priority.
- First 30 days: verify the domain in Google Search Console using its DNS TXT record, import the verified property into Bing Webmaster Tools or use its verification record, submit https://deardaily.blog/sitemap.xml in both, and inspect the homepage and guide. Track coverage, branded impressions and organic writing starts using privacy-preserving aggregate evidence. Share the guide in journaling communities that allow relevant product links.
- By day 90: review query impressions and indexing, improve the guide from real feedback, and pitch original writing exercises to journaling newsletters and relevant directories. Consider a localization pilot only with a human reviewer and evidence of demand. Defer IndexNow and story sitemap expansion until visibility and withdrawal handling are verified. No ranking or indexing claim.

### Legacy public navigation

- Public Explore, story, profile, guide, privacy and terms URLs on the Netlify hostname redirect to the same paths on deardaily.blog. The legacy homepage links to the official site and remains available for outstanding authentication emails that may return to the configured Site URL. App, account, auth, and Android callback paths stay on the original origin so browser drafts and PKCE state remain recoverable. Full legacy redirection still requires the hosted auth and recovery checks above.

### Unified Explore, journal galleries, and Midnight Purple default

- Explore uses a single public discovery view with the category and sort controls. Public profile results appear only for matching nonempty queries. Profile lookup failures leave story results available. Journal results remain separate.
- Home and My Journal show cards and ignore the retired List preference. The gallery keeps private filters, pagination and pin controls. The guest journal displays all entries saved on this device.
- Darker Midnight Purple is the default for visitors and newly created account settings. Both settings creation paths supply the theme explicitly. The six presets and existing saved preferences remain available. No database migration is needed.
- Roll back by reverting this release through a PR. The previous layout preference remains available to the earlier application.

### Theme presets and custom colors

- The fallback Obsidian root selector overrode the first three presets on the document. Midnight Purple now provides the fallback only when the root has no theme, and Obsidian applies only when selected. Browser verification compares computed root colors.
- Saved advanced background and accent values could override a selected preset at the document root. Presets now supply the workspace colors by default. Advanced Appearance can explicitly enable saved custom colors on the current browser. Selecting a preset returns to its palette, while the saved custom values and writing settings remain available.
- An account without settings starts with Midnight Purple, independently of the device's guest preference. Existing account and guest themes are still honored. No database migration. Revert the PR to restore the previous appearance behavior.

### Journal Home at the root

- The homepage opens the existing journal dashboard for guests and signed-in users. The old marketing screen was removed. Home navigation points to the root and existing /app bookmarks redirect there on the same origin. Guest Home links to sign-in, the guide, Privacy and Terms. No migration or account changes are needed.

### Search controls in context

- Removed the duplicate global search button from desktop and mobile navigation. Explore and My Journal retain their page search controls. Ctrl+K and Cmd+K still open global search where supported. No database changes. Revert this PR to restore the button.

### Public product information and discoverability

- Added a static About page for guest writing, local storage, release availability, publication boundaries and support. Expanded the existing journaling guide with another original example and a short exercise. Added canonical, sharing and structured metadata for both resources.
- The sitemap and guest Home link to the resources. The legacy About URL redirects to the official domain. Crawler rules and account protections are unchanged. Research, launch copy, index verification and privacy-conscious measurement are in [DISCOVERABILITY.md](DISCOVERABILITY.md). No database migration or metered hosting changes. Revert the PR to roll back.

### Palette differentiation and paper texture

- Refined all six palettes across the workspace background, sidebar and raised surfaces. Midnight Purple remains the default and theme IDs are unchanged. The optional paper texture uses slightly larger theme-colored dots and respects forced-colors mode. No migration. Revert the PR to restore the earlier colors and dot pattern.
- Paper dots are now the default for appearance settings without a texture preference. The denser ink tone makes the existing staggered pattern more visible across the six themes. A saved None selection still hides it. No data migration.

### Guest editor layout

- Implemented the signed-in document layout, page options, preview and responsive Share & details panel for guest writing. Guest entries and appearance preferences use browser storage. Publishing still requires an account.
- Added regression coverage for opening the panel, editing and saving an existing guest entry, previewing it and reaching the sign-in gate. Browser checks passed for preview, local reload, the sign-in gate and the mobile details sheet at 390 px. Hosted verification follows deployment.

### Guest music and editor readability

- Guest writing and preview use the existing YouTube attachment control. Music selections are saved with the private device entry and start with public sharing disabled.
- The writing route uses subtler dots for readability. The rest of the workspace retains the existing paper texture and Appearance controls.

- Reduced the workspace dot color mix from 24% to 22% for a slightly softer pattern outside the editor.
- Follow-up lowered workspace dot contrast from 22% to 20%. The writing page uses its existing 7% override.

### Continuous writing and sidebar

- Removed the separate Write preview in guest and account editors. Public publication confirmation and the guest public export review remain available.
- Write opens with collapsed desktop navigation for both modes. Expand it for the current visit without changing the saved layout for other routes.
- Workspace dots use a 15% mix. The writing page keeps its 7% mix and Appearance still controls whether the pattern is shown.
- Follow-up lowered workspace dot contrast from 15%% to 12%%. The writing page remains at 7%%.

### Editorial Explore redesign

- Replaced the Explore tabs and explanatory hero copy with one search-led public story feed. Category filters are touch-scrollable topic chips; date sorting, pagination, recent searches, and matching visible-profile results continue to use existing APIs. No private journal search or private data is used.
- Varied the desktop editorial grid, made mobile a single-column browsing stream, and added public-text excerpts. Stories with no explicit cover render as typographic feature cards; covered stories retain the existing safe `PageCover` rendering. Sample stories are no longer linked from the live Explore feed.
- The design direction was informed by [Instagram's Explore engineering overview](https://engineering.fb.com/2023/08/09/ml-applications/scaling-instagram-explore-recommendations-system/) and [Medium's story-led navigation redesign](https://readmedium.com/redesigned-for-more-connection-3d20176dedbb). DearDaily continues to show newest public stories rather than introducing personalized ranking or added infrastructure.
- **Local verification:** desktop, 390 px, and 320 px browser previews loaded published stories; topic chips and sort controls were accessible, the mobile topic filter worked, and bottom navigation remained intact. Styles use active palette tokens for all six themes. No production content was changed.
- **Automated verification:** `npm run typecheck`, `npm run lint`, `npm run build`, and `npm test` pass (86 files, 354 tests). Explore and text/cover card regressions are covered.
- **Release verification:** PR #133 merged as `810571d7bc8c9ed41fc6172ce79c657a01fb9035`. Netlify's PR preview check passed. On 2026-12-01, `https://deardaily.blog/explore` returned HTTP 200; browser verification showed the new single feed, topic filters, real public stories, and mobile navigation. The delivered HTML referenced `/assets/index-BEx_b2Dr.js`.
- **Rollback:** revert PR #133 through a normal PR. No database or infrastructure changes.

## Public profile and mobile texture follow-up (2026-12-02)

- Removed the redundant “Back to Explore” link from public profiles. Published stories now expand by default unless the profile has explicitly saved the collapsed preference.
- Reduced the workspace paper-dot mix from 12% to 10%; phone-sized writing pages use 5%. Existing appearance controls and themes remain in effect. No database or infrastructure changes.
- Regression coverage verifies the default-open state, the saved collapsed preference, and removal of the Explore link. Typecheck, lint, build, and the full test suite pass locally (86 files, 355 tests).
- **Release verification:** PR [#135](https://github.com/Nisarahmed-Hidayeti/DearDaily/pull/135) merged as `3ae9a22e857c551d4b03eb09ccbf5761cf579bd0`; Netlify deploy preview passed. On 2026-12-02, `https://deardaily.blog/u/ahmedhidayeti` returned HTTP 200 and browser inspection confirmed the Explore link is absent and Published stories is expanded. The production CSS served the 10% workspace, 7% desktop-writing, and 5% phone-writing dot mixes. No production content was changed.
- **Rollback:** revert this scoped change through the normal PR workflow.

## Explore discovery and related stories (2026-12-02)

- **Implemented:** Explore defaults to Random, with real Latest and Oldest options. Random ranks public stories in three privacy-safe groups: unseen stories from other writers, previously seen stories from other writers, then the viewer’s own publications. Seen and own stories stay deferred across metadata batches until all eligible unseen stories have been offered. A small seeded ranking mixes authors, tags/categories, and age bands, and refreshes on a new Explore visit while keeping one visit’s ID order stable across pagination.
- **Search:** Search matches remain public-only and rank title relevance ahead of publication date instead of using discovery order. Matching public profiles remain a separate results section. Private journal search is unchanged.
- **More from this author:** The open story is excluded; the section favors other published stories sharing tags or category with the current story, then uses date as a tie breaker. It fetches lightweight public metadata for candidates and full story rows only for the three cards shown.
- **Privacy and scale:** Viewed memory stores only up to 500 public story IDs per guest or account in that browser’s local storage. A per-visit ordered list of public IDs is stored in session storage for four hours, capped at 10,000 IDs; search text is hashed in storage keys. Candidate metadata is fetched in batches from recent, middle, and older sections as pagination needs it, and full story content is fetched only for the visible page. Chronological sorting uses a compound publication-time/ID cursor to avoid duplicates when new posts arrive. No private body text, behavioral telemetry, popularity ranking, AI service, schema migration, or infrastructure change is used.
- **Research informing the lightweight design:** Instagram describes staged candidate retrieval/ranking with diversity controls; TikTok documents using viewer interactions and content context while aiming to avoid repetitive recommendations; Medium highlights topic relevance and reader choice over similar recommendations. DearDaily uses the applicable principles (freshness, relevance, diversity and limited on-device history) without adopting their behavioral tracking or ML infrastructure. References: [Instagram Explore engineering](https://engineering.fb.com/2023/08/09/ml-applications/scaling-instagram-explore-recommendations-system/), [TikTok recommendations explainer](https://newsroom.tiktok.com/how-tiktok-recommends-videos-foryou?lang=en-AU), and [Medium recommendation controls](https://medium.com/blog/a-new-way-to-control-your-recommendations-2773f9a4632f).
- **Regression coverage:** Added pure ranking, seen-ID storage, session-order expiry, related-story ordering, Explore sort selection and pagination cursor tests. `npm run typecheck`, `npm run lint`, and `npm run build` pass. The full suite passes with `npm test -- --maxWorkers=1` (87 files, 366 tests); the focused Explore/community suite passes (45 tests). The default parallel run hit two unrelated 5-second editor-test timeouts, and those tests pass in isolation and in the single-worker full run.
- **Browser verification:** The PR preview was checked read-only on desktop. Random was the initial sort; Latest and Oldest were selectable and returned newest-first and oldest-first stories. An attributed public story showed “More from this author” with up to three related public stories. After release, the custom domain was verified at desktop and phone widths: Random was the initial sort, Latest and Oldest returned chronological results, and the mobile navigation remained present. The production story checked was anonymous, so the author section did not expose a link between that story and the writer’s other work.
- **CI and release:** The first PR run exposed a stale test that selected a removed “Work” topic. Updated it to use the supported “Personal” topic. All 87 files/366 tests passed locally; PR #137 checks passed after the fix, and the merged main verification workflow passed. PR [#137](https://github.com/Nisarahmed-Hidayeti/DearDaily/pull/137) merged as `b279ff675adddff459a49872c8728cc3a1a141ea`. Netlify deployment `6b1023e5fb7fba81563c77a0` reported `ready` for that exact main commit. On 2026-12-02, `https://deardaily.blog/explore` served the new Random/Latest/Oldest controls after a fresh navigation; live checks confirmed Latest and Oldest order, while the Netlify main deploy URL served the same build. The production code uses standard build-hashed assets; no production records were changed.
- **Rollback:** Revert this scoped change through the normal PR workflow. No database rollback is needed.

## Write experience redesign (2026-12-02)

- **Implemented:** Guest and signed-in writing now share one responsive editor layout. The journal breadcrumb sits at the upper right, and save, details, page options and focus controls use one compact toolbar. Details are collapsed until requested; phone layouts present them in a touch-sized sheet. Focus mode hides surrounding controls and remains consistent between guest and account writing.
- **Canvas and mobile behavior:** Replaced the fixed-height title input with an expanding title field that wraps and resizes after viewport/orientation changes. Refined canvas typography, spacing and content width, moved music controls below the title, and positioned the floating music player clear of the mobile navigation. Mobile controls account for safe-area insets and retain the existing selection/formatting toolbar behavior.
- **Preserved behavior:** Existing entry saving/recovery, formatting, covers, icons, recordings, music consent, appearance preferences, preview, publication and privacy flows remain in their original feature components. No migration, storage, publishing API, or production data changes were made.
- **Research informing interaction choices:** Used Apple Notes’ selection-based formatting and iA Writer’s Focus Mode as references for contextual controls and a low-distraction canvas: [Apple Notes formatting](https://support.apple.com/en-ge/guide/ipad/ipad99e3f0bb/ipados), [iA Writer settings](https://ia.net/writer/support/basics/settings), and [iA Writer Focus Mode](https://ia.net/writer/support/editor/focus-mode?platform=iphone).
- **Regression coverage:** Added expanding-title and resize tests; updated editor journeys to use the collapsed Details panel. Locally verified `npm run typecheck`, `npm run lint`, `npm run build`, and the full test suite (88 files, 368 tests). `git diff --check` passes. No database behavior changed, so `db:test` was not applicable.
- **Visual verification:** Local guest editor checked at 390×844 and 1440×1000. Verified title wrapping/resizing, toolbar and upper-right breadcrumb, focus entry/exit, Details opening, music placement, and phone navigation clearance. CSS uses theme tokens and the existing theme suite passes. Automated screenshots across all six palettes, physical-device keyboard/selection behavior, signed-in cloud editing, production console/network inspection, and deployment verification remain pending.
- **Release status:** PR [#140](https://github.com/Nisarahmed-Hidayeti/DearDaily/pull/140) merged on 2026-12-02 as `ccdc586fbd2c4295861add75378fd982929e26eb`. Netlify preview deployment `6b1065666210cbb964686567` passed. Production `https://deardaily.blog/app/write` returned HTTP 200 and served the same `index-DRARK91q.css` editor bundle as the passing preview. The GitHub Actions verification workflow did not start for the merge commit; local checks remain the complete automated verification. A production interaction check of the editor and authenticated editing are not verified, to avoid reading or changing real private drafts.
- **Rollback:** Revert this scoped PR through the normal workflow; no database rollback is needed.

## Write toolbar simplification (2026-12-03)

- **Implemented:** Removed the redundant manual Save, Page options, and Focus controls from guest and signed-in writing. Existing autosave, recovery, and save-error retry behavior remain. No saved entry or device-local recovery data was deleted.
- **Layout:** Moved “Journal / Private page” to the top-right, replaced the pill-like toolbar with one rectangular “Details & share” action, tightened the header spacing, and placed music beside the date/title. Kept the date title compact on phone widths.
- **Formatting:** The selection popover now offers five font choices alongside existing bold, underline, text color, and highlight controls. Older saved Verdana formatting remains accepted for backward compatibility.
- **Tests:** Updated guest, signed-in, details, appearance, and formatting regressions to assert the simplified UI and preserved autosave. `npm run typecheck`, `npm run lint`, `npm run build`, `npm test -- --maxWorkers=2` (88 files, 369 tests), and `git diff --check` pass locally.
- **Scope:** No database, media, publication API, account, or production data changes. On 2026-12-03, `https://deardaily.blog/app/write` served `index-UzZMYCnP.css` and `index-DybCU-mq.js`; the delivered JavaScript includes “Details & share” and omits “Save now”, “Save entry”, “Page options”, and “Enter focus mode”. Static production delivery is verified. Rendered browser interactions, keyboard behavior, and viewport layout remain unverified because no browser executable is available in this checkout.
- **Rollback:** Revert this scoped PR through the normal workflow; no data rollback is needed.

## Mobile writing header and publish sheet (2026-12-03)

- **Confirmed root cause:** A stale mobile CSS rule hid the first button in the Details & share sheet. After the prior toolbar cleanup removed the old Save button, Publish story became the first button and was hidden on phones.
- **Implemented:** Removed the stale hide behavior and gave the real publish action a named class, visible sticky treatment, and a touch-sized target. Refined the sheet's width, spacing, header, and scroll height. Reduced the date-title size on mobile and placed “Journal / Private page” in the top-right of the same mobile header row as the DearDaily logo.
- **Regression coverage:** The mobile details test asserts the publish action is present and enabled; the shell test verifies the top-header breadcrumb. Focused Shell and EditorDetails tests pass (14 tests). Typecheck, lint, build, and `git diff --check` pass.
- **Full suite note:** Local full-suite runs intermittently failed existing timing/JSDOM cases (EditorLifetime, a legacy plaintext EditorDetails case, and WorkspaceSearch dialog semantics). The focused Shell/EditorDetails tests passed. PR CI then passed the complete frontend suite, build, service-worker check, isolated database tests, and disposable private-entry/public-audio lifecycle.
- **Release status:** PR [#144](https://github.com/Nisarahmed-Hidayeti/DearDaily/pull/144) merged on 2026-12-03 as `a8aead2d24eed83a0e53d1e4b924f80e45b7f7ab`. On 2026-12-03, `https://deardaily.blog/app/write` returned HTTP 200 and served `index-DGrTZ9F-.js` and `index-DiwwN1rP.css`, plus `CloudEditor-D57SOoU_.js`. Static inspection confirmed the mobile breadcrumb and publish action are present, the obsolete first-button hide rule is absent, and compact-title/sticky-publish styles are delivered. The Netlify PR preview passed. Actual rendered phone interaction, keyboard behavior, and physical-device verification remain pending because no browser/device is available here.
- **Scope / rollback:** No database, user content, account, publication, or infrastructure changes. Revert this scoped UI change through a normal PR; no data rollback is needed.

### Write details and publication sheet

- Implemented separate Page details and Share & publish views in the mobile sheet. Desktop keeps both groups in its sidebar. Publication review uses the same sheet styling on phones.
- Local Chromium verified guest section switching, retained category selection, viewport fit and the sign-in gate at 320, 390 and 430 px, plus the guest flow at 1280 px.
- Authenticated coverage uses the editor details and consent tests. Hosted authenticated interaction and production delivery require release verification.

### Automatic journal entries

- New guest and cloud entries use the saved status. Existing legacy entries appear in the ordinary private journal without a draft label. Cloud rows adopt the saved status on their next edit. Historical rows are left intact because a bulk update would advance their versions and invalidate version-matched recovery.
- Cloud autosave retains optimistic version checks and restores an account-scoped checkpoint automatically when versions match. Guest writing checkpoints on navigation and page hide. Routine save notices are removed. Publishing and public profile changes still require explicit confirmation.
- Chromium reopened disposable guest writing from Journal after offline editing and a page hide at 390 px and 1280 px. Hosted account recovery, a hard process kill, and offline relaunch of an existing cloud entry remain separate verification cases.

### Write footer controls

- Details & share sits beside Import / export in the guest and account editors. The footer scrolls with the writing, and Ctrl/Cmd+S opens the existing share panel.
- Local Chromium verified long-entry footer alignment, import/export disclosure and share panel access at 320, 390, 430 and 1280 px across four palettes. Typecheck, lint and 17 focused editor tests passed.

### Launch stability gate

- Password reset feedback PR #148 merged as `d3e6718`. The live JavaScript contains the new specific feedback. End-to-end email delivery and password change still need a disposable hosted account.
- Write no longer opens sharing on Ctrl/Cmd+S. The shortcut suppresses the browser Save Page action and leaves background saving in charge. Authentication selects Turnstile's compact widget when the rendered form has less than 300 px available.
- The first cloud-save handoff writes replacement recovery data before retiring the prior checkpoint. A versioned checkpoint and the new URL are used only after the write is confirmed. The quota regression uses synthetic text.
- Public registration remains closed. PR #139 requires a verified production backup and isolated restore, then a hosted migration check and disposable consent tests. Do not infer legacy byline consent.
- Open release gates include existing cloud entry offline relaunch, historical status migration without invalidating recovery, hosted privacy and media lifecycle, deletion fulfillment, media accounting, Android physical-device acceptance, and story-specific HTTP status and social metadata. See PRODUCTION_RELEASE_STATUS.md for the owner backup and Android handoff.

### Private editor availability

- Existing journal pages previously waited for a second request to read public story state. A failed or slow public lookup could block loading private writing. The requests now run independently. Publishing and unpublishing require confirmed visibility. The retry control reloads only public metadata.
- Regression tests cover a failed public lookup, editing and saving the private entry, retrying visibility, and requiring an explicit publish action. Existing version checks and recovery were reused.
- Baseline recheck on deardaily.blog passed 12 route shells, 18 linked/offline assets, private route indexing headers, and the public sitemap. The Android association path still serves HTML. PR #139 builds and passes isolated CI, but the production migration requires an encrypted backup and isolated restore as described in PRODUCTION_RELEASE_STATUS.md.

### Production access and legacy private activity

- The authenticated Supabase dashboard showed the Free plan with no managed backups. Its Site URL still used the Netlify host and the allowlist omitted both deardaily.blog auth routes. Added the exact canonical callback and recovery routes and switched the default Site URL to deardaily.blog. Reload confirmed all six allowlist entries and the new default. Legacy redirects were retained. Full hosted recovery and OAuth remain unverified.
- Netlify's production deploy list reported commit `02799a8`, deploy `6b117c15bdbae8b2a78c3e21`. No infrastructure billing changes were made.
- Private activity now has a staged migration to count entries with either historical status. It replaces only the private overview function and leaves entry versions, recovery copies and public rhythm settings intact. Production application is held for verified encrypted backup and isolated restore, alongside the separate byline migration.

### Final mission continuation · encrypted backup checkpoint (2026-12-04)

- **Database/Auth export:** The owner ran the private backup tool. After one failed password attempt, the retry connected and created `deardaily-database-20261204T140727Z.tar.gpg` (5,839,733 bytes, mode 0600). SHA-256 and GPG AES-256 structural verification passed; the archive TOC contains Auth users/identities, journal entries, public stories, and Storage metadata. No journal rows or counts were exposed. The GPG passphrase is owner-held and was never shared.
- **Restore:** The first automated attempt stopped while importing global role grants. I then restored the full database/Auth archive into a separate official Supabase PostgreSQL 17.11 container using a RAM-only database volume. `pg_restore --no-owner --no-acl` passed, and the source/export counts for `auth.users`, `public.journal_entries`, `public.public_stories`, and `storage.objects` matched. The temporary container and restored copy were stopped and removed. No private row contents or counts were displayed. Exact global role/grantor metadata remains unverified because Supabase-managed grantors cannot be reproduced in the local role set.
- **Media:** Storage object bytes have not been exported or hash-verified. Next owner step: retrieve the legacy `service_role` key from Supabase Project Settings → API Keys and run `bash "$HOME/Backups/DearDaily/backup-media.sh"`; paste the key only into its hidden local prompt. Do not send it in chat. The script downloads read-only to RAM, encrypts the archive with GPG AES-256, and prints only archive integrity metadata.
- **PR state:** PR #155 (`444262b`) and PR #139 (`af551ce`) remain open. PR #139 checks and previews pass; PR #155 CI is rerunning after the documentation update and its preview is ready. Neither is merged because Storage media backup/restore and remaining release checks are incomplete. Registration remains closed.
- **Still not verified:** Storage-object backup/restore, hosted disposable accounts, cross-account privacy, password recovery/OAuth/Turnstile, audio consent/revocation, production migration, and final production verification. The original database password worked on retry; a dashboard reset is unnecessary for this backup.
