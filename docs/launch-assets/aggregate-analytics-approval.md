# DearDaily aggregate analytics proposal

**Status:** Approval required. This proposal adds no production collection.

Measure weekly public homepage and guide views, plus clicks on the homepage writing link. A click counts intent to start writing. It cannot tell us whether anyone wrote or saved an entry. Use Search Console separately for organic clicks and impressions.

If approved, send a small same-origin POST at those public surfaces only. Accept only a fixed page category and either a view or writing-link click. Use credential omission and no referrer. Respect Global Privacy Control and Do Not Track. Keep no cookies, cross-request identifiers, raw events, referrers, query strings, IP-derived attributes, search terms, user agents or precise timestamps in analytics storage. Never attach instrumentation to the editor, private routes or media endpoints.

Increment a private UTC weekly counter atomically. Retain weekly totals for 90 days and suppress counts below 10 in shared reports. No individual activity view or public reporting endpoint. Disable the endpoint and the sender with a server-side deployment gate.

The hosting layer necessarily handles IP and request metadata. Before shipping, verify its operational log behavior and retention, choose a free storage path, and verify that logs do not copy analytics request bodies. Restrict the endpoint to strict allowlisted values and same-origin requests, bound its request size and resource use, and test with synthetic data only. Update the privacy notice and confirm any consent requirements before enabling. Do not enable collection without explicit owner approval of this exact scope.
