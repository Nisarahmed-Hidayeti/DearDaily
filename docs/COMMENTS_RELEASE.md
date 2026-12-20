# Comments release and recovery

The comments feature has two independent gates: `VITE_ENABLE_COMMUNITY=true` and
`VITE_ENABLE_COMMENTS=true` in the production build, plus the database rollout
switch. The migration creates that server switch as **off**. The database
creates every discussion closed. When rollout is confirmed, Share & publish
preselects **Named or anonymous** for a new public copy. Only after the writer
confirms publication and the insert succeeds does the app save this choice.
Existing public copies keep their saved settings. Notifications are a separate
choice and default off. Keep comments closed until the
schema, the exact production build, recovery state, and account-backed checks
have all been verified.

Netlify deploy previews and branch deploys intentionally have no connected
Supabase backend until an isolated hosted test project is provisioned. Their
builds use a rejected placeholder endpoint and disable account, community,
profile-image, and comment features. Verify this boundary on every preview;
never configure previews to use the production Supabase project.

## Before applying the migration

1. Confirm the Supabase project reference, production site ID, current main
   commit, current Netlify production deploy, and a previously successful
   rollback deploy. The production site is `deardaily.blog`; the expected
   Netlify site ID is `81d93937-3fae-4e58-948c-eaaea1993a3a`.
2. Read the hosted migration ledger and compare it with every migration in
   this repository. Stop if history has drifted or any unrelated migration is
   pending. This feature adds only
   `20261219000100_private_story_comments.sql`.
3. Create a protected database recovery point and confirm the supported restore
   procedure. A database backup does not include Storage object bytes; this
   migration does not alter Storage objects.
4. Rebuild an isolated local database from all migrations, run the full pgTAP
   suite, and run the synthetic API journey in CI. Do not use the hosted
   database for tests.

## Rollout

1. Keep `VITE_ENABLE_COMMENTS` absent or false. Apply only the reviewed
   additive migration through the normal migration runner. Verify the hosted
   ledger records it and `dd_comments_rollout_enabled()` returns false.
2. Merge through GitHub's protected process. Wait for the exact main commit's
   required checks and the Netlify production deploy. Verify its source SHA,
   site ID, deploy ID, home page, routes, privacy/help pages, `/.well-known/security.txt`,
   headers, and production feature flag state.
3. Using an owner account with a real AAL2 session, enable the global server
   rollout. Preserve every existing story setting. Set the production
   comments build flag, deploy the exact verified main commit, and verify that
   the site and public rollout RPC both report comments enabled. Do not create
   public test comments or send notifications to real users.
4. Run `node scripts/web-version.mjs <full-main-sha> <netlify-deploy-id>` only
   after those checks pass. It refuses a superseded SHA, non-production deploy,
   failed required check, missing feature flag, closed server switch, unhealthy
   production route, changed saved source, or conflicting web tag. It creates
   lightweight tags atomically and never moves an existing tag. Then publish
   the GitHub release from the verified `web-v1.1.0` tag.

The first main integration containing
`release-boundaries/web-v1.1.0.json` reserves `web-v1.1.0`; there are no made-up
`web-v1.0.x` tags for the gap. The saved `releases/web-v1.0.0` source remains
`6af983afd8414cd7fc72da2e3964b5cd9ea228cb`. A later verified production
release after v1.1.0 receives the next version, starting at v1.1.1. Android
and npm package versions remain independent.

## Rollback

If the rollout fails, first close the server switch through the owner-only AAL2
control and verify the public RPC returns false. Then set the production
comments build flag false and ensure any pending auto-publish cannot overwrite
recovery. If the app build itself needs recovery, republish the recorded
known-good Netlify production deploy and verify its deploy ID and source SHA.
Keep the additive database schema and all comment data. Do not drop comment
tables, restore over newer user data, or move a web tag. Fix forward and repeat
the full verification; a correction after a stable release needs a new version.

Netlify's supported restore operation republishes an earlier successful deploy:
[Netlify deploy management](https://docs.netlify.com/deploy/manage-deploys/manage-deploys-overview/).
Supabase backup and restore boundaries are documented at
[Supabase backups](https://supabase.com/docs/guides/platform/backups).

## User data controls

Comments are public conversation text, even when the displayed attribution is
anonymous. DearDaily can still associate a comment with its account for abuse
handling. Account export warns that it includes the account's own anonymous
writing. Account deletion erases comment text and direct account links while
leaving neutral placeholders where needed to preserve unrelated replies.
Unpublishing detaches the previous discussion. Republication creates a fresh
discussion with the choices shown at publication. Only an explicit, verified
writer action can restore an eligible previous conversation.
