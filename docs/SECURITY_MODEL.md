# DearDaily account security model

The [Web 1.0 investigation](FINAL_WEB_1_0_REPORT.md) records the December 6 release decision and current acceptance gaps. Earlier checkpoints below retain their original scope.

> **Current status — 2026-12-15:** DearDaily v1.0.0 was released on 2026-12-11, and public email registration is enabled by owner authorization. The Phase 2/3 notes below are historical checkpoints, not a description of current production configuration or proof that email delivery succeeds. See [FINAL_WEB_1_0_REPORT.md](FINAL_WEB_1_0_REPORT.md) for the release record. Hosted settings and migration state must be verified against the live providers; local files alone do not prove them.

**Historical status (October 2026):** Phase 2 account foundation with an approved hosted schema in `deardaily-dev`; not a verified live authentication service or production release. Development connectivity, disabled hosted signup, enabled/forced RLS and anonymous HTTP read denial were verified at that checkpoint. Real two-account authentication and isolation were still pending then. Do not apply that checkpoint to current production state without checking the later release record.

## Boundaries and assumptions

Supabase Auth owns password hashing, email verification, tokens, refresh, OAuth identity validation, and PKCE. The browser uses only a publishable key. React route guards protect UI presentation; database grants and RLS enforce access even if someone bypasses that UI.

All request identities used by policies come from the JWT validated by Supabase's API gateway. A client can suggest an ID for a write, but cannot authorize it: every insert policy requires equality to `auth.uid()`. Explicit insert IDs are also identity preconditions, preventing a delayed request for account A from initializing a record for account B after a session change. Owner columns cannot be updated, even to the current user's ID.

Authentication is disabled gracefully when configuration is absent or malformed. Registration is closed in local server configuration and disabled in the UI by default. A frontend flag cannot protect public registration: the hosted project's signup setting and Google tester configuration must be reviewed before connection.

## Data model and privileges

| Table         | Identity                                  | Other data                                                      | Client grants                                              |
| ------------- | ----------------------------------------- | --------------------------------------------------------------- | ---------------------------------------------------------- |
| profiles      | id UUID → auth.users(id)                  | Optional display_name (1–80 characters), created_at, updated_at | SELECT/DELETE; INSERT id/display_name; UPDATE display_name |
| user_settings | user_id UUID primary key → auth.users(id) | Validated theme_id, created_at, updated_at                      | SELECT/DELETE; INSERT user_id/theme_id; UPDATE theme_id    |

Both foreign keys cascade on Auth user deletion. Both identity columns default to `auth.uid()`. Primary keys support ownership lookup. Tables have RLS enabled and forced. PUBLIC and anon receive no table grants; authenticated receives only the listed privileges. There are eight explicit policies: SELECT, INSERT, UPDATE, DELETE for each table. SELECT/DELETE use owner equality; INSERT uses WITH CHECK; UPDATE uses both USING and WITH CHECK. Missing identity cannot match a row.

Theme IDs are constrained to midnight-purple, forest-green, paper-white, and obsidian-black. Clients cannot edit timestamps. A security-invoker trigger with an empty search_path maintains updated_at; its function is not executable through the client API. No security-definer function, public view, or storage policy bypasses the account boundary.

No public profiles, journal table, storage bucket, uploads, or publishing endpoint exists. Delete policies support ownership security tests and future account tooling; no self-service Auth-account deletion UI is included.

## Client lifecycle

The auth-state callback is synchronous; it does not await other Supabase calls. Initial session restoration cannot replace a later auth event. Sign-out clears visible session state immediately; errors remain visible and do not falsely claim revocation. A failed sign-out locks out background session events until an explicit new login attempt. Completion of an older sign-out request cannot clear state or display an error over a newer login attempt; an intent counter rejects stale completions.

Account and theme components are keyed by authenticated user ID. A session change discards their state; account data is never displayed while session restoration is pending. Delayed cloud reads are ignored after unmount. Account reads/writes additionally filter by expected ID, with RLS as the authoritative boundary.

Supabase's SDK owns session refresh and PKCE handling, but the browser adapter in `src/lib/supabase/sessionStorage.ts` persists SDK auth state in `localStorage` (and migrates a prior `sessionStorage` value). This permits session restoration across tabs and browser restarts, but makes tokens accessible to same-origin JavaScript and persistent browser storage. Do not claim tab-scoped sessions or protection from XSS/device compromise. The app does not log or place tokens in URLs intentionally. Browser storage remains accessible to injected JavaScript, making XSS prevention, dependency review, secure hosting, and the report-only CSP compatibility review important.

Cloud journal drafts are sent to Supabase under the authenticated user's RLS boundary. To preserve unsaved writing through uncertain save outcomes and account transitions, `useJournalEntry` stores a per-user/per-entry plaintext recovery checkpoint in `localStorage` (`deardaily.recovery.v1.{userId}.{entryId}`); it is removed only after the guarded save/recovery lifecycle confirms it is safe. This is a deliberate availability tradeoff: local device users and same-origin scripts may read the checkpoint. The encrypted offline vault separately stores journal records as AES-GCM ciphertext in IndexedDB, with a random journal key wrapped by a passphrase-derived key (PBKDF2-HMAC-SHA-256, 600,000 iterations). Guest drafts also use browser localStorage and are not encrypted. None of these browser-storage controls protect an unlocked or compromised device, malicious same-origin script, or an already active session. Display names intentionally persist to the user's private profile. Raw auth/provider errors and tokens are not logged or rendered.

## Theme synchronization

After login, read the cloud row first. Initialize only an absent row; a uniqueness conflict triggers a reread instead of an overwrite. Errors block further preference mutations until reload/retry. Saves are serialized locally and update the displayed theme only after the database returns the confirmed value. A failed response may represent an uncertain server outcome; retry reads reconcile it rather than guessing.

Visible pages poll every 30 seconds and reread on window focus. Changes on another device therefore converge eventually, not instantly. Concurrent explicit changes use last successful database write wins. No Realtime publication is enabled. Signed-in preferences do not replace the guest's saved browser theme.

## Redirects and recovery

Only approved exact localhost/Netlify origins can initiate email/OAuth redirects. Post-login destinations are a fixed internal allowlist. The SDK validates PKCE and exchanges codes. Callback data is removed from history after initialization. Recovery requires PASSWORD_RECOVERY; normal authenticated sessions cannot use this reset form. Recovery mode is cleared after a successful password update.

PKCE confirmation/recovery requires the initiating browser/tab. Expired, reused, cancelled, or wrong-browser callbacks show neutral errors. Signup/recovery feedback avoids disclosing whether an address exists. Provider overlap is delegated to Supabase; the app never silently links accounts itself.

Sign-out uses Supabase's local scope: other devices remain signed in. Access tokens can remain valid until expiry even after refresh-token revocation. Review token lifetime and account-wide revocation requirements before accepting sensitive records.

## Tests and audit

The transactional pgTAP suite simulates anon, two authenticated users, missing identity, malformed identity, and an unknown UUID. It checks own-row CRUD, cross-user denial, immutable ownership, validated themes, grants, RLS, and delete cascades. Negative writes are followed by owner/admin reads of actual row contents and counts. The JWT settings used in SQL are test impersonation, not an API authorization mechanism.

Run `npm run db:start`, `npm run db:reset`, `npm run db:test` on a Docker-capable machine. The CI workflow also runs the CLI against an isolated runner-local stack. See validation for actual outcomes; a mocked SDK test is not an integration test. Run Supabase Security Advisor on the configured development project separately.

## Secrets and operations

- Never commit database credentials, Google OAuth secrets, secret/service-role keys, or signing material.
- Only project URL and publishable key may enter browser code. Keys and approved origins are validated before initialization.
- Keep .env.local and CLI temporary state ignored. Do not copy raw CLI status output containing admin credentials into logs/issues.
- Apply version-controlled migrations only to a verified development target. Review dry-run output. Production changes require separate approval.
- Configure SMTP, confirmation, rate limits, signup restrictions, OAuth test users, and exact redirects manually.
- Before storing real records, establish backup retention, encryption/access responsibilities, tested restore procedures, deletion retention, incident response, and recovery ownership. Hosted backup/PITR availability depends on project configuration and plan.
- Privacy notice, data retention/export/deletion procedures, age/consent requirements, processing agreements, regional hosting, and applicable legal review remain launch requirements.

## Current registration note — December 18, 2026

The December 11 release record states that the owner authorized public email registration. The production frontend flag is enabled, but this source tree cannot establish current hosted settings, mail delivery or account confirmation. Keep those boundaries explicit; do not change provider settings or deployment switches based on a frontend check alone. Guest writing remains available independently of account creation.

## Historical Phase 2 release recommendation — October 2026

At the initial account-foundation checkpoint, the local foundation could be reviewed independently while hosted signup and durable journal flows remained deferred. This recommendation is historical and is superseded by the dated production release records above.

## Executed database verification — October 28, 2026

The account migration was applied to a fresh local Supabase PostgreSQL database on CachyOS/Docker. All 71 pgTAP checks passed for anonymous and two-user isolation, own CRUD, cross-user mutation denial, ownership restrictions, constraints, invalid identities, and cascades. Catalog checks confirmed enabled/forced RLS on both application tables; transaction rollback left both tables empty. The database was stopped after verification, preserving its volume. Hosted schema/RLS and browser authentication flows remain unverified; this result is not a production-readiness claim.

## Approved hosted schema verification — October 28, 2026

The exact locally tested account migration was applied transactionally to deardaily-dev through Dashboard SQL Editor after user approval and an empty-schema conflict check. Both tables have enabled/forced RLS, four policies each, restricted grants and timestamp triggers. Catalog checks deny anonymous CRUD table privileges, ownership updates and timestamp writes. Anonymous HTTP reads return 401/42501. Advisor Center with filters cleared reported no issues. Both tables are empty. Signup remains disabled, email enabled, and confirmation required.

The CLI migration ledger was absent and has not been created or modified; reconcile it with separate approval before any future db push. Do not replay the CREATE migration. Hosted two-user API tests and real authentication/provider/email flows remain pending. Earlier placeholder/unconfigured statements are historical. See VALIDATION.md for the current report and limits.

## Phase 3 entry gate

The PHASE_3_SECURITY_GATE.md checklist is mandatory before durable journals. Two actual ordinary-user sessions must verify HTTP isolation; admin/catalog checks do not replace them. Tester provisioning, fixture writes, auth settings and history repair require explicit scoped approval. Exact localhost development redirect URLs were approved and configured on October 28, 2026. No public registration, broader identity linking or journal data storage is enabled.

## Journal and publication boundary (local implementation; hosted gate pending)

The new migration keeps journal_entries owner-only and exposes only copied title/body/id/publication date through public_stories column grants. No public source-entry SELECT policy exists. Private changes do not republish; publication/unpublication are explicit mutations with confirmation. Owner IDs and source metadata are not public API fields. Optimistic server revision checks prevent silent stale overwrites. Both tables enable/force RLS; least-privilege grants deny ownership, revision and timestamp mutation. Public snapshots cascade on source deletion. The local 124-check suite passes; actual hosted A/B and writing/publishing tests remain pending. Cloud mode defaults off. No production readiness claim is made. See MVP_MILESTONE.md for complete limits and the reviewed static export fallback.

## Hosted journal verification result — October 28, 2026

The reviewed snapshot migration is now applied to deardaily-dev with explicit approval. Full server-validated A/B IDs differed; 54 hosted account-session/anonymous journal checks passed and synthetic fixtures were cleaned up. Both new tables enable/force RLS. Anonymous private and hidden-owner reads return 401/42501; only explicit public snapshot fields are readable. Browser publication and unpublication were verified. Two advisor findings remain: leaked-password protection disabled and an unindexed FK performance advisory. No warning settings or index changes were applied without approval. CLI history is still unreconciled; do not replay either migration or run db push before separately approved repair. See MVP_MILESTONE.md for exact results and limits.
