# Registration launch gate

## Current registration note — December 18, 2026

The December 5 closure status below is historical and is superseded by the owner's December 11 authorization recorded in [FINAL_WEB_1_0_REPORT.md](FINAL_WEB_1_0_REPORT.md). The production Netlify signup flag remains `true`; the static pages now direct visitors to the live sign-up screen for current availability. This checkout did not re-read hosted Auth settings, submit a live registration, or send email. Do not use this document's December 5 “CLOSED” wording as today's provider state.

## Historical activation checkpoint — December 5, 2026

The [Web 1.0 investigation](FINAL_WEB_1_0_REPORT.md) records the December 6 release decision and current acceptance gaps. Earlier checkpoints below retain their original scope.

**Historical December 5 decision:** Public registration was closed at that checkpoint. This status was superseded by the December 11 owner authorization described above.

The production migration reconciliation completed on December 5. The guarded script repaired history for 28 migrations whose effects matched the deployed schema, applied only the two pending migrations from PRs #139 and #155, and reported `MIGRATIONS_PASS: 30 tracked`. An independent read-only SQL Editor query confirmed 30 production ledger records. The ownership-scoped repair reported `owned=26 attributed=26 anonymous=0` for @ahmedhidayeti; the live public profile showed 26 stories with visible byline links. These facts do not verify repeated profile hide/show behavior, which remains a hosted disposable-account test.

The encrypted database/Auth and media backups passed isolated Supabase PostgreSQL 17.11 restoration and cross-archive checks. The snapshots are 46 seconds apart, are not atomic, and omit original per-object ownership. They predate two disposable QA accounts and synthetic content. Preserve both archives and obtain an updated checkpoint before any further high-risk production migration.

**December 5 registration readiness: NO-GO.** This was the release recommendation at that checkpoint.

**Hosted QA evidence (December 5):** Two admin-confirmed disposable accounts were created while public registration stayed closed. Each saved and reopened its own synthetic private entry; the other account's Journal was empty, and direct visits to the other entry's editor URL returned a generic load failure without exposing content. This is browser-route isolation, not yet direct B-versus-A API read/write/delete authorization coverage. Account A's synthetic entry was explicitly published with attribution. A separate signed-out browser session found it in Explore and opened its public page with the approved byline and synthetic body. Hosted audio playback and revocation passed as detailed below, and the synthetic public story was unpublished. QA B completed a browser password recovery, fresh-password login and private Journal reload. Its ZIP contained only its own synthetic entry; QA A's exact entry was absent. QA B's deletion request was recorded and showed “Awaiting owner review.” Permanent Auth/account fulfillment remains pending.

**Hosted profile cycle:** Account A's session was still available after the browser reset. On the actual site, hiding its profile changed the published story to “Anonymous writer” while leaving its public text reachable. Showing the profile again restored the approved byline and public profile count of one. PR #170 fixed the stale account preview; a second hosted hide/show cycle on its production release restored the one-story preview immediately. Username changes and profile deletion/restoration remain open.

**Recovery:** The hosted recovery request completed Turnstile and delivered to the connected primary Gmail inbox. QA B's replacement password was submitted successfully, and a fresh sign-in restored its account and private synthetic entry. Expired/reused links and new-user confirmation remain unverified.

**Hosted voice consent and revocation:** A one-second synthetic WAV upload on the official domain initially failed with HTTP 403. The production `MEDIA_ALLOWED_ORIGINS` value still allowed localhost and the legacy Netlify hostname but omitted `https://deardaily.blog`; its SHA-256 matched that exact two-origin value. On December 5 the allowlist was updated to retain those origins and add only the official apex domain (new digest `894a0a484da391583ed77f13856a656209ffb86c7851c2dc145be08d6965610e`). The same hosted editor then accepted the synthetic upload as a private voice note. The author explicitly checked public inclusion and confirmed publication; the live public story showed one voice note and its audio player reached `readyState=4` without error. After the author unchecked public inclusion and republished, a fresh public story had no voice note and an unauthenticated GET to that exact public audio ID returned 404. An unapproved-origin POST still returned 403; an unauthenticated POST with the official origin returned 401. This passes the scoped audio inclusion/revocation path, not account deletion, complete media cleanup, or cross-account authorization.

**Profile preview release:** PR #170 fixed the stale count shown immediately after a profile visibility save by refreshing the preview after the confirmed write. Its focused regression, typecheck, lint and build passed locally; branch and main CI passed. It merged as `228f5a2`, which Netlify showed as the published production deployment at 17:30 local time. A second hosted QA hide/show cycle on that release restored the one-story count immediately in the account preview and showed the attributed story link. Profile visibility and attribution restoration pass for this disposable fixture; username changes and profile deletion/restoration are still unverified.

**Hosted lightweight export:** Account A's JSON export was captured as a 3,066-byte file containing one private entry, one published copy, profile/settings fields and a private voice-note reference. It contains references, not media bytes. The original complete-ZIP action opened a native save picker that the in-app browser could not complete; the later browser-download result is recorded below.

**Hosted complete ZIP export (December 5, after PR #174):** The native picker could not be completed in the in-app browser. PR #174 added a browser-download fallback using the existing 64 MiB in-memory limit and media validation. Its branch CI passed and the new control appeared on deardaily.blog. Account A downloaded a 35,556-byte ZIP. Python `ZipFile.testzip()` passed; `manifest.json` version 1 and `account.json` were present; the archive contained one private entry, one Markdown document and one private WAV. The manifest's one media reference resolved to that WAV, with zero missing media references. The synthetic archive was removed from Downloads after structural inspection. This verifies the scoped hosted fixture, not an arbitrarily large account or deletion fulfillment.

**Hosted audio accounting:** After public-audio revocation, the account Settings page reported one private recording using 31.3 KiB and zero public audio reservations using 0 B. This matches the synthetic fixture's private note and revoked public copy. It does not establish orphan cleanup or site-wide quota accuracy.

**Anonymous API and cleanup:** With only the site's public Supabase publishable key and no user session, direct hosted GET, PATCH and DELETE requests targeting A's exact synthetic `journal_entries` row all returned HTTP 401 (`permission denied for table journal_entries`); direct Storage GET for A's exact private WAV returned HTTP 400 and no bytes. This tests anonymous denial at the API, not B-versus-A authorization. A's synthetic story was then explicitly unpublished. A fresh public page said the story was unavailable while the private editor still held the entry and recording. The unavailable public-story URL still returned HTTP 200 at the document layer; correct 404 remains a technical SEO task, not an authorization pass.

**Hosted CAPTCHA boundary:** A recovery request for account B with an invalid Turnstile token returned HTTP 400 (`invalid-input-response`). This verifies rejection of that token, while the previously completed real challenge and received recovery email verify only request acceptance and delivery. Password update, new-password login, expired/reused recovery links, new account confirmation, and a distinct Google OAuth signup remain unverified.

**Responsive and session spot check:** The A editor reopened with its private entry after the in-app browser session reset. At a 390×844 viewport, the writing canvas, voice note, Import / export and Details & share controls were reachable above mobile navigation after scrolling. The mobile Details & share Page details and Share & publish views fit without horizontal clipping. This is one viewport and one persisted session, not a physical-keyboard or offline recovery test.

**Release check:** PR #172 merged as `4161d89`; its main-branch frontend/account-security workflow [passed](https://github.com/Nisarahmed-Hidayeti/DearDaily/actions/runs/47555349274). Netlify showed that commit as the published production release. Public registration remains closed.

- [x] Reconcile production migration effects; apply the missing attribution and legacy activity changes; verify the 30-row ledger and all 26 owner-scoped bylines on the live profile.
- [ ] Verify hosted email delivery, confirmation, Google OAuth and Turnstile with disposable accounts; recovery and fresh-password login pass for QA B.
- [ ] Verify direct B-versus-A API authorization, public media consent and revocation, hosted media export and permanent account deletion fulfillment.
- [ ] Verify offline relaunch, crash recovery, concurrent editing and shared-device logout without losing or exposing private writing.
- [x] Confirm the December 4 recovery checkpoint was suitable for the scoped December 5 migration, with the 46-second snapshot gap and missing original ownership explicitly recorded. Reassess before any later high-risk operation.
- [ ] Verify each launch change against the production release before enabling registration.

Story-specific HTTP status and social metadata remain open web improvements. Physical Android acceptance, App Links and signing are tracked separately from web registration. See [Production release status](PRODUCTION_RELEASE_STATUS.md) and [Engineering progress](ENGINEERING_PROGRESS.md) for evidence.

## Earlier checkpoints (historical; superseded above)

# Registration launch checkpoint — November 8, 2026

## Verified

- Real new email confirmation, password login, recovery and new-password login; distinct new Google account authentication.
- 54 hosted journal/privacy checks and 47 hosted media checks passed with the two fresh accounts; exact synthetic cleanup passed.
- Hosted verification rate limiting observed: 32 invalid nonexistent verification hashes returned 403, then HTTP 429; no session created and no real code/email used. This proves the verification endpoint limit, not every endpoint's independent quota.
- Hosted CAPTCHA rejects missing/invalid tokens; owner confirmed successful live password login after correcting the secret. Email confirmation stays ON; anonymous Auth OFF.
- 213 frontend tests, TypeScript, ESLint and production build passed. 96 loaded-theme layout checks covered eight main routes, all four themes, and 360/768/1440px with no horizontal overflow. These geometry checks do not prove a physical mobile keyboard test.
- Signup remains OFF in hosted/local/public configuration. Existing login remains available.

## Exact remaining release work

1. Owner review of the prepared `/privacy` and `/terms` pages. The text documents infrastructure access, processors, public snapshots, manual deletion, and unverified backup retention; it does not claim legal compliance. Age/consent and deletion/retention operations still need owner review for the intended audience.
2. Google dashboard currently shows External / Testing and disables Publish app because branding configuration is incomplete. Homepage, privacy and terms URLs are empty. Review approved policy pages, publish their URLs, complete branding, and obtain action-time approval before expanding the Google audience. Never advertise generally available Google signup from the tester success alone.
3. Docker must be started by the owner to rerun pgTAP. Last unchanged-schema result: 264 passing checks. No hosted migration is needed for the current auth/UI patch.
4. Review CI and actual Netlify flags. Deploy only the reviewed release, verify both live auth providers, then activate hosted/frontend signup with explicit action-time approval. Keep confirmation, CAPTCHA and RLS intact. No audio/streak migration is included.

Audio/MP3/recording uploads and optional public streaks remain unfinished. They require their own additive security design and hosted approval; image validation must not be weakened. This release must not be represented as completing those features.

## Historical evidence (superseded where noted above)

## Current evidence

- Existing branch preserved. Focused authentication/configuration suite: 32 tests passed.
- Earlier actual Google login and reload persistence passed for existing User A. New Google-user creation and OAuth-session ownership isolation remain unverified.
- Hosted read-only audit: sign-in/signup limit 30 requests per 5 minutes per IP; verification limit 30/5 minutes; refresh limit 150/5 minutes. These are configured values, not load-tested enforcement results.
- Hosted CAPTCHA OFF; leaked-password protection OFF. Both remain release concerns. No hosted settings changed by this audit.
- Hosted Site URL is localhost:5173. Exactly two redirects: /auth/callback and /auth/reset-password on localhost:5173. Live-site callbacks are not yet configured; require approval and retesting before deployment.
- Public signup remains closed; email confirmation on and anonymous Auth disabled at the last verified provider checkpoint.
- Docker is stopped; local Auth/email integration cannot run until the owner starts it. Existing pgTAP results do not substitute for new-account Auth tests.

## SMTP candidate: Brevo Free

Free allowance: 300 sends/day. Account activation/review and actual delivery must be verified. Brevo documents temporary rewriting of unauthenticated/free-address senders to its own brevosend.com domain; this is a possible no-domain beta route, not a delivery guarantee. Its normal SMTP setup recommends an authenticated owned domain. If this account requires one, stop and report the blocker rather than buying a domain or bypassing verification.

Owner setup, with credentials kept out of chat/repository:

1. Finish Brevo Free onboarding and any legitimate account-review steps. No paid plan or add-on.
2. Add and verify a transactional sender address controlled by the owner. Confirm account approval and whether temporary provider-domain sending is permitted. Review the actual From/Reply-To identity.
3. Generate a dedicated SMTP key. In Supabase's custom SMTP form, after approval, use host smtp-relay.brevo.com, port 587, Brevo's displayed SMTP login, SMTP key as password, approved verified sender address, sender name DearDaily. The SMTP key is different from an API key. Never use a frontend variable for it.
4. Keep a 60-second per-user resend interval; choose a conservative project-wide email rate consistent with actual provider approval/limits. Disable email click/open tracking for single-use auth links.
5. Test verification and recovery email delivery to controlled inboxes, including spam/bounce outcomes, expired/reused links and confirmed password login. Provider acceptance alone is not proof of receipt.

## Bot protection and new-user tests

Configure a real Turnstile widget for approved localhost and future live hostname. Public site key in local frontend environment; secret directly in Supabase after approval. Test rejection without/with invalid tokens, expiry, retry and legitimate login/recovery. Do not use test keys for hosted launch protection.

The owner's requirement to keep hosted signup OFF until all tests pass means genuine new registrations cannot be tested against that project yet. Use an isolated local Auth instance for signup/verification/recovery with captured mail; use a separately approved isolated hosted test project for actual external delivery and brand-new Google accounts. Do not temporarily expose deardaily-dev signup or create admin-confirmed users and claim registration passed.

For two distinct fresh accounts, verify register → email received → verify → login → private synthetic journal → save/reload → logout → login, then cross-owner read/write/delete/spoof denials and anonymous private-data denials. Repeat Google registration, validate account ID continuity and provider-linking behavior. Clean only exact fixture IDs with approval.

## Final activation

Only after evidence is recorded: request approval for hosted signup plus VITE_ALLOW_SIGNUP=true. Anonymous Auth remains disabled; email confirmation remains enabled. Merge and deployment require separate approval. Cosmetics, avatar uploads and admin expansion are deferred.

References:

- https://help.brevo.com/hc/en-us/articles/7924908994450-Send-transactional-emails-using-Brevo-SMTP
- https://help.brevo.com/hc/en-us/articles/16045394674066-Troubleshooting-Domain-authentication
- https://help.brevo.com/hc/en-us/articles/208589409-About-Brevo-s-pricing-plans

### SMTP checkpoint

Owner verified the DearDaily Gmail sender and saved approved Brevo SMTP settings directly in Supabase. Initial recovery requests failed with HTTP 500 (email sending error); a mismatched SMTP login was identified without copying secrets. After the owner corrected it, a controlled User B recovery request returned HTTP 200. Inbox receipt, sender identity, spam placement and completed recovery remain pending; HTTP acceptance alone is not delivery proof. The diagnostic request is not the browser PKCE recovery test. Request a fresh browser-initiated link for the actual password-reset flow, with the owner entering/submitting the replacement password privately.

### November 7 Turnstile checkpoint

Owner created the Cloudflare widget; its success heading was verified without reading the Secret Key. The public Site Key was added only to ignored `.env.local`; signup remains false. The localhost login loads the Turnstile script, but successful challenge completion and hosted verification are not yet established. The current live login has no CAPTCHA UI and Google is disabled. Do not save hosted CAPTCHA settings until a separately approved compatible authentication build is deployed and checked; the shared backend change could otherwise break live password login. No Secret Key, hosted auth setting, production environment variable or deployment was changed during this checkpoint.

Owner previously confirmed actual recovery-code password update and subsequent new-password login. Fresh email signup, new Google registration and abuse-control integration tests remain outstanding.

### November 7 local verification follow-up

The real configured Turnstile widget completed in the local in-app browser: the UI displayed “Verification complete” and enabled password sign-in. Google OAuth for the existing owner returned to the private account page, and sign-out returned to sign-in. These checks do not establish new-user registration or hosted CAPTCHA enforcement (still disabled).

The widget now has safe numeric error reporting, bounded script/challenge loading feedback, expiration handling and a manual retry that invalidates the previous token and ignores callbacks from discarded widgets. Four component regressions plus the existing authentication/configuration suite passed (37 tests). No test key or challenge bypass was introduced. Cloudflare documents browser/network errors and supports diagnostic callbacks: https://developers.cloudflare.com/turnstile/troubleshooting/client-side-errors/ .
