# DearDaily Web versions

[PR #253](https://github.com/Nisarahmed-Hidayeti/DearDaily/pull/253) is DearDaily Web **v1.0.0**.
Its reviewed source is [6af983a](https://github.com/Nisarahmed-Hidayeti/DearDaily/commit/6af983afd8414cd7fc72da2e3964b5cd9ea228cb).
Keep the snapshot branch `releases/web-v1.0.0` at that commit. The older
`v1.0.0` from #211 and the Android and npm versions stay independent.

## Numbering

After #253 lands, the first eligible run creates `web-v1.0.0` at the saved
source. It recognizes the actual merge, squash or rebase commit as the same
version. If automation is installed later, that first run also labels the
current verified main tip `web-v1.0.1`. It does not backfill intermediate builds.

Each new main tip that passes the **Verify frontend and account security**
push workflow receives one new source tag. Failed checks, previews, superseded
builds, and reruns of a tagged commit consume no number. A tag identifies source.
Check the live deployment separately.

- `1.0.8 → 1.0.9 → 1.1.0`
- `1.9.9 → 1.10.0`
- `1.99.9 → 2.0.0`

## Operations

The numbering workflow creates lightweight tags using the repository token.
It never pushes to main or moves an existing tag. If a run fails, check the
saved branch, main history and existing web tags, then rerun the failed job.
A conflicting or out-of-order tag requires investigation. Keep old tags
intact even during a deployment rollback. A repository tag ruleset restricting
updates and deletions for `web-v*` can protect against manual edits. Keep tag
creation available to the workflow.

Run `npm test -- scripts/web-version.test.mjs` to test the sequence without
contacting GitHub.
