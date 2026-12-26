# DearDaily guest journal and security review

Updated: 2026-12-26

This review describes the private-first guest journal copy candidate in PR
[#265](https://github.com/Nisarahmed-Hidayeti/DearDaily/pull/265). It records
repository and CI evidence separately from owner-reported production actions.
It is not a claim that the hosted service is fully secure.

## Product behavior

- Guest writing remains a distinct browser-local workspace. Signing in to an
  existing account does not import it. Signing out returns to the guest workspace
  in that browser profile.
- On first email-account creation, the user can explicitly choose to copy the
  current guest journal or keep it local. Copying starts only after the new
  account is confirmed. Google signup leaves the guest journal local.
- The cloud entries use new IDs and remain private. Guest originals stay in the
  browser. Later changes on either side do not change the other copy.
- The copy checks a consented source snapshot and stops on changed, invalid, or
  unsupported entries. Private photo and voice attachments are blocked until a
  safe transfer path exists; the implementation does not silently omit them.
- The server reserves cloud IDs and stores a content-free manifest. Each write
  is read back before verification. Retries reuse reserved IDs; deleting a copy
  is recorded so a retry cannot recreate it.
- Public stories are outside this copy path. Nothing is published automatically.

## Authorization and data boundaries

- Signup metadata is an untrusted request. A database trigger captures only the
  source identifier and the user's copy/keep-local decision.
- The source claim is tied to the newly created, contact-confirmed account.
  Existing-account sign-in cannot claim it, and a source can be claimed only
  once.
- Copy RPCs check the authenticated caller, confirmation, captured intent, and
  source claim. MFA step-up is required for the copy RPCs and private pin RPC.
- Copy bookkeeping tables have RLS enabled and forced, no direct client table
  grants, and store source IDs, hashes, target IDs and states rather than entry
  bodies. RPCs use a pinned empty search path and are executable only by
  authenticated users.
- Account deletion removes the user's copy manifest and fingerprints while
  preserving the anonymous source claim needed to prevent reassignment.

## Other candidate changes

- Private tags and pins no longer inherit narrower public-story limits.
- New entries do not receive an automatic mood; common mood choices are shown
  first and the rest remain available.
- Private metadata stays separate from public story fields. Empty private titles
  remain empty in storage.
- Same-day journal pagination uses a stable timestamp cursor.
- Cover selection starts compactly, and duplicate recovery controls were
  removed from the normal settings page.

## Candidate verification

At PR head `94d8bec85fbf9b12cd61841d035e54bfd68c49a4`, GitHub reported success
for Dependency review, CodeQL, and Verify frontend and account security. The
candidate checks included dependency audit, typecheck, lint, production build,
SEO/PWA/service-worker and header assertions, 530 frontend tests, 242
route/viewport records, Chromium/Firefox/WebKit offline recovery, isolated
Supabase reset, 73 comments checks, 861 pgTAP tests, and synthetic
voice/media/profile-image checks.

This note is a documentation correction. Re-run and verify all required checks
on the resulting exact PR head before merge; results from the previous head do
not certify a later commit.

## Production evidence and remaining gates

The owner-provided terminal output dated 2026-12-26 reports that these four
migrations were applied and the follow-up local/remote migration lists matched:

- `20261222000300_preserve_private_journal_metadata.sql`
- `20261223000100_first_guest_journal_copy.sql`
- `20261223000200_stable_private_journal_cursor.sql`
- `20261226000100_optional_private_journal_mood.sql`

The same output reports successful deployment of `media-gateway` and
`voice-gateway`. These reports are not independent runtime verification of
the deployed functions.

The latest local and private Drive backup evidence available during this review
was the verified paired database/Auth and Storage backup from Dec 23. A fresh
paired encrypted backup and isolated restore verification are still required
before the web merge. Do not merge until the owner supplies sanitized
`CROSS_ARCHIVE_RESTORE=PASS` evidence for a newer pair.

Public privacy, terms, sign-in and security.txt pages rendered during a
read-only browser check. The browser already had a signed-in session. Its first
homepage accessibility snapshot included journal-card summaries; I stopped
there, did not open an entry or continue through signed-in account routes, and
did not include the displayed content in this report. I could not confirm
whether those entries were synthetic, so I treated them as private. Direct
response-header retrieval was unavailable in this environment because public
DNS resolution failed; the live CSP and other headers therefore remain
unverified here.

No PR merge, production web deployment, release tag, production SQL, or
private-row inspection is part of this review.
