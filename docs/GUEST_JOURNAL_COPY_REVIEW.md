# DearDaily guest journal and private-first review

Status: candidate implementation on `codex/simplicity-private-first`. GitHub CI
passed against the isolated synthetic database and browser fixtures on commit
`c29e8938c9c6c1fe975397e043a176e66f594fc3`. This does not certify the hosted
database or production behavior.

## Intended user behavior

- A browser guest journal remains its own local identity. Creating or signing in
  to an account does not move, delete, or rewrite those local entries. Signing
  out returns to the guest workspace on the same browser profile.
- When signup finds a readable guest journal, the form clearly names the entry
  count and offers **Copy my journal** or **Keep it only on this browser**. The
  copy choice is confirmed by the labelled create-account action. The guest
  originals remain readable after a successful copy.
- Only a newly created, contact-confirmed account can claim the source. Signing
  in to an existing account does not import it. A second account cannot claim a
  source already claimed by the first account. Google signup leaves the guest
  journal local and explains the email-signup copy path.
- A copy creates independent private journal rows with new cloud IDs. It
  preserves supported text, date, mood (including unset), category, tags,
  status, rich formatting, music selection, timestamps when present, and pin
  time. It never creates a public story or imports the public profile.
- Before transfer, the browser checks that the whole local collection still
  matches the consented snapshot. Added, removed, edited, corrupt, or unsupported
  entries stop the copy before more writes. Photos and voice notes are currently
  detected and blocked because their private media needs its own secure transfer
  protocol. Local originals remain intact in every case.
- The server reserves target IDs and a content-free source manifest. Retries
  reuse those IDs. Each cloud entry is read back and compared before it is
  marked verified; completion requires every manifest item. Deleting a cloud
  copy marks its manifest item deleted so a retry cannot recreate it.

## Data and authorization boundaries

Signup metadata is treated as an untrusted request. A restricted database
trigger captures only the source UUID and the user's copy/keep-local decision
when the Auth user is created. The source is claimed only after Auth confirms
the user's email or phone. Every transfer RPC checks `auth.uid()`, confirmation,
the immutable captured intent, and the one-source claim. Browser storage holds
only a source UUID, entry IDs, SHA-256 revisions, and retry state; it does not
make a second copy of journal bodies for the transfer.

The database manifest contains no journal content. Private rows remain protected
by existing ownership policies. Copy RPCs are granted only to authenticated
users, run with a pinned empty search path, and expose generic failures. Public
story rows are outside the copy path. Account deletion erases the source entry
IDs and revision fingerprints while retaining only the anonymous source claim
needed to prevent reassignment.

This is a first-account copy, not ongoing guest-to-cloud synchronization. Later
guest edits stay in the browser. Existing guest media and voice notes cannot be
copied yet; a transfer stops rather than dropping those attachments.

## Other private-first changes in this candidate

- Public category and tags start empty and are separate from private metadata.
- A new entry has no assumed mood; common mood choices appear first and the
  remaining choices stay available on request.
- Private tags and pins no longer inherit the narrower public limits.
- Empty private titles remain empty in storage. Public snapshots retain an
  existing title on update and use a neutral title for an empty source title.
- Same-day journal pagination now uses the modification timestamp as a stable
  tie-breaker.
- The normal settings page uses curated themes without the advanced custom
  background editor. Cover selection starts with twelve options and can expand
  to the full gallery. Duplicate recovery controls were removed.
- Signed-in dashboards no longer expose guest drafts as cloud transfer actions;
  old transfer links explain how to return to the local journal.

## Validation evidence

Passed locally:

- `npm run typecheck`
- `npm run lint`
- `npm run build`
- `npm run seo:check` (7 pages and 12 sitemap URLs)
- `git diff --check`
- Targeted guest-copy, auth, music-publication, and photo-consent UI tests
- `git diff --check`

Passed in GitHub Actions on `c29e8938c9c6c1fe975397e043a176e66f594fc3`:

- Dependency review and CodeQL
- `npm ci`, frozen Deno voice-gateway check, and `npm audit --audit-level=high`
- Typecheck, lint, all 104 frontend test files, production build, release-page,
  SEO, PWA, service-worker and Netlify-header checks
- Route/readiness matrix: 242 records, zero failures
- Offline/recovery browser tests in Chromium, Firefox and WebKit
- Isolated Supabase migration reset and account-backed comments checks
- Database suite: 28 pgTAP files and 753 tests, all passed; the guest-copy
  test verifies source isolation, account confirmation, retries, exact private
  fields, deletion behavior and account-deletion manifest cleanup
- Synthetic private-entry, public-voice lifecycle and profile-image permission
  checks

Blocked or not verified in this local sandbox:

- Supabase/pgTAP migration tests: no usable local Docker daemon. The Supabase
  CLI also attempted to write its telemetry file under the read-only home
  directory before it could start the test database.
- Offline and release browser scripts: the sandbox denied the local HTTP server
  listener (`listen EPERM` on `127.0.0.1`).
- `npm audit`: the npm advisory endpoint could not resolve from this network
  (`EAI_AGAIN registry.npmjs.org`).
- Hosted Auth, production database, user data, live account flows, and media
  transfer: not accessed or tested. The Netlify preview has no Auth service
  configured, so its sign-in controls are disabled; no live signup was tried.

The draft PR's Netlify preview deployed successfully. It is a preview only.
No production migration, Auth setting, merge, production deployment, tag, or
release is part of this candidate.
