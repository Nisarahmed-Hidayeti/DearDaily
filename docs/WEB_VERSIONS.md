# DearDaily Web versions

The web version series is separate from Android and npm package versions. The
historical `v1.0.0` and `v1.0.0-rc.1` tags remain unchanged. The saved source for
DearDaily Web v1.0.0 is
`6af983afd8414cd7fc72da2e3964b5cd9ea228cb` on
`releases/web-v1.0.0`.

The checked-in release boundary at
`release-boundaries/web-v1.1.0.json` reserves the intentional jump from that
baseline to comments release `web-v1.1.0`. Any already-issued, ordered
`web-v1.0.x` history before the marker is preserved; the publisher does not
invent missing tags to fill the gap. Later verified releases increment from
the last web tag, so the next patch is `web-v1.1.1`; `1.1.9` advances to `1.2.0`
and `1.99.9` to `2.0.0`.

The saved baseline can be the second parent of a protected merge into main.
The publisher still requires the release branch to point to the exact saved
source, proves that source is an ancestor of the first mainline merge that
contains it, and orders the baseline before that merge and the v1.1.0 boundary.
An unreachable baseline or one merged after the boundary is rejected.

PR #254 introduced the original web-series baseline, numbering logic, tests,
and automatic tag workflow. This release adapts its numbering and race tests,
and replaces that automatic workflow with one manually gated publisher. The
pull request workflow only verifies code; it never creates tags. The publisher requires the
exact current main SHA, every currently required branch check, the active
production Netlify deploy for that SHA, both production comments build flags,
the public server rollout switch, and successful live health and security.txt
routes. It checks the saved v1.0.0 branch and refuses conflicts, failed or
skipped checks, superseded builds, non-production deploys, and rollback SHAs.
Tag creation uses an atomic, non-forced push. A duplicate run on the same
deployed source is idempotent; a conflicting tag is an error requiring review.

After production verification, run from a checkout of the exact main commit:

```sh
node scripts/web-version.mjs <full-main-sha> <netlify-deploy-id>
gh release create web-v1.1.0 \
  --title "DearDaily Web v1.1.0 — Comments" \
  --notes-file docs/COMMENTS_RELEASE_NOTES.md
```

Never run the publisher for a pull request preview, an unpublished main
commit, or a deploy that does not match the supplied SHA. Rollbacks keep tags
and the additive database schema intact; corrections after a stable release
need a new version. `npm test` exercises numbering, release gates, conflicts,
reordering, duplicate runs, rollback rejection, and concurrent tag writers in
a disposable local Git remote.
