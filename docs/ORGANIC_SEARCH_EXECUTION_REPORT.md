# DearDaily organic search execution

**Prepared:** 6 December 2026

**Scope:** Ethical organic discovery for DearDaily while preserving private writing, existing themes, browser-local guest writing, and the concurrent offline-release work.

## Baseline and evidence limits

- Production was checked before this branch was deployed. The homepage returned HTTP 200 from Netlify and advertised `https://deardaily.blog/` as canonical. The `www` host redirected to the apex host.
- The live sitemap listed six URLs: the homepage, Explore, Privacy, Terms, the journaling guide, and About. It had no `lastmod` values.
- `robots.txt` allowed all crawlers and listed that sitemap. App, authentication, account, moderation, development, and sample routes already had `X-Robots-Tag: noindex` protection in Netlify configuration. This work preserves those rules; robots directives are not treated as authorization.
- A public search-provider check for `site:deardaily.blog`, `"DearDaily" journal`, and `"Dear Daily journal"` returned no DearDaily result in that check. This adapter is not a complete Google or Bing index report and does not prove the site is unindexed.
- No authorized Google Search Console, Bing Webmaster Tools, or analytics connector was available. The signed-in Google account was denied access to both the `sc-domain:deardaily.blog` property and the `https://deardaily.blog/` URL-prefix property, so no GSC metrics could be read. Indexed URL counts, exclusions, queries, impressions, clicks, CTR, positions, referring domains, real-user performance, and conversion baselines therefore remain **unavailable**, not zero. No search volume, ranking, traffic, backlink, or authority figures are inferred.
- Repository search found no existing analytics integration. No tracker was added; public-page visits and anonymous guest-writing starts cannot yet be compared from first-party data.
- A single Lighthouse run against the pre-change production homepage on 6 December measured desktop performance 0.79 (LCP 1.9s, TBT 50ms, CLS 0.001) and mobile performance 0.61 (LCP 3.6s, TBT 1,420ms, CLS 0). These are laboratory measurements, not field Core Web Vitals. The mobile homepage's long main-thread tasks are an existing performance issue; this SEO revision focuses on static public content and does not yet optimize the app shell.
- On the local production build, `/online-journal.html` scored 1.00 in Lighthouse on desktop (LCP 0.2s, TBT 0ms, CLS 0) and 1.00 on mobile (LCP 0.8s, TBT 0ms, CLS 0). These are local lab runs, not production measurements or field data.
- Field INP and Core Web Vitals remain unavailable because there was no Search Console/CrUX account access.
- Logo design and source artwork are outside this change. The existing SVG/PNG assets are retained without redrawing or editing the mark.

## Implemented in this branch

- Updated the homepage description and social metadata; added one canonical and accurate Organization, WebSite, and WebApplication JSON-LD using only verified facts. No social profile, rating, award, review, or user-count claims were added.
- Uses the supplied brand assets from the latest main revision exactly as provided, including 16/32/48 favicon PNGs, 180/192/512 icons, maskable icon, SVG/ICO favicon, and 1200×630 social image. The SEO changes reference these assets directly and do not redraw or modify the logo artwork.
- Added static, self-canonical informational pages with distinct content and intent:
  - `/online-journal` — browser-local guest writing, account availability, and storage limitations.
  - `/journal-prompts` — original prompts organized by theme.
  - `/journal-entry-examples` — clearly fictional examples.
  - `/guides/journaling-for-students` — practical student guidance.
  - `/guides/gratitude-journaling` — non-prescriptive gratitude practice guidance.
  - `/guides/travel-journal` — travel journaling and privacy guidance without claiming offline availability.
- Consolidated `/online-diary` and `/journal-without-account` to `/online-journal`; consolidated `/guides/how-to-journal` and `/guides/daily-journal-routine` to the existing `/journal-guide.html`. Added extensionless canonical routes for the new static pages.
- Replaced the blanket SPA catch-all with explicit rewrites for the existing React route families and added a noindex 404 page, so arbitrary unknown paths can receive Netlify's real 404 instead of the app's HTTP 200 soft 404. Unknown IDs within valid dynamic story/profile route patterns still depend on application-level content lookup.
- Expanded the sitemap to twelve canonical URLs with modification dates tied to this content update. Private routes and user story URLs are excluded.
- Explicitly allowed OAI-SearchBot for public content. Kept GPTBot's separate training preference unspecified. Public crawl permission does not change account access or publishing controls.
- Added a production post-deploy IndexNow notification that submits only an allowlisted set of public site pages (or the canonical public sitemap as a fallback). Removed/changed known public page files map only to their former public canonical URL. Journal, account, auth, and other private/story-specific paths are never included. The notification does not block a deploy if the external service rejects it.
- Added topic links from the guest dashboard and static page navigation. Added Privacy and Terms canonical metadata. Updated the client metadata hook to maintain one canonical and synchronize Open Graph/Twitter page metadata.
- Added `npm run seo:check` to check sitemap privacy/canonical hygiene, static title/description/H1/canonical/schema, icon dimensions, OAI-SearchBot access, and retained Netlify noindex rules.

## Keyword intent

Prioritize branded terms first: **DearDaily**, **Dear Daily journal**, and **DearDaily diary**. Build support for descriptive, non-branded intent around **free online journal**, **online diary without sign up**, **journal prompts**, **journal entry examples**, **how to start journaling**, and **journaling for students**. The static pages serve distinct intents; no unsupported keyword volume or ranking estimates are supplied. Do not target offline journal or voice-note availability in promotional copy until the relevant feature and eligibility are verified.

Competitor product positioning checked against their own websites: [Day One](https://dayoneapp.com/) emphasizes cross-platform journaling and media; [Penzu](https://penzu.com/) positions a private online diary with prompts; [Journey](https://journey.cloud/) emphasizes multi-platform synchronization; [Cozy Journal](https://cozyjournal.app/) describes a private local-file journal; [Cozyspace](https://cozyspace.app/) is a focus timer/notepad, rather than the similarly named journaling product. “My Diary Journal” is ambiguous: multiple Google Play apps use variants of that name. One prominent listing is [My Diary – Daily Diary Journal](https://play.google.com/store/apps/details?id=mydiary.journal.diary.diarywithlock.diaryjournal.secretdiary), which advertises a locked diary, media, themes, and cloud sync. Verify the specific app before making comparisons. These are qualitative observations, not comparative rankings or market-share data.

## Technical references

- [Google site names](https://developers.google.com/search/docs/appearance/site-names) and [Organization structured data](https://developers.google.com/search/docs/appearance/structured-data/organization): structured data helps identify the site and publisher but does not guarantee a result treatment.
- [Google sitemap guidance](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap?hl=en): include canonical URLs; submission does not guarantee indexing.
- [Google JavaScript SEO guidance](https://developers.google.com/search/docs/crawling-indexing/javascript/javascript-seo-basics): rendering is supported, but static HTML gives public content direct crawlable text.
- [OpenAI crawler documentation](https://developers.openai.com/api/docs/bots): OAI-SearchBot is distinct from GPTBot; search access is not a training preference.
- [Bing URL submission](https://www.bing.com/webmasters/help/url-submission-62f2860b) and [IndexNow protocol](https://www.indexnow.org/documentation): IndexNow is a discovery notification, not an indexing promise.
- [Core Web Vitals thresholds](https://developers.google.cn/search/docs/appearance/core-web-vitals): LCP ≤2.5s, INP ≤200ms, CLS ≤0.1 are good thresholds when measured with eligible field data.

## Launch copy drafts (not published)

**Short description:** DearDaily is a free online journal for writing in your browser and discovering stories their authors choose to share. Guest writing stays in the current browser profile; current account creation availability is shown on the sign-up screen.

**Product Hunt / AlternativeTo / Indie Hackers:** DearDaily is a calm, browser-based journal for everyday writing. Start a guest journal without creating an account, explore original prompts, and read stories people have explicitly chosen to publish. Guest entries stay in the current browser profile, so export important writing before clearing browser data or changing profiles. Current account creation availability is shown on the sign-up screen.

**Show HN:** Show HN: DearDaily, a browser journal focused on low-friction writing. Guest entries are stored in the current browser profile; public stories are opt-in. I built it to make it easier to keep small moments without turning journaling into a productivity system. Feedback on the writing flow and privacy explanations is welcome.

**Reddit / Dev.to:** Lead with a relevant discussion or practical guide (for example, a set of original prompts or a student journaling guide), disclose affiliation, follow each community's self-promotion rules, and do not repost the same promo across communities.

**Pinterest / YouTube / Instagram / TikTok:** Draft a short prompt-led creative such as “one detail from today you want to remember,” show only synthetic writing, and identify DearDaily accurately. Do not show private journals or imply open registration, account sync, voice notes, or offline availability.

**Screenshot asset:** [Empty guest homepage, 1440×1000 PNG](launch-assets/deardaily-guest-home.png). Captured from a clean browser profile with empty local storage; it contains only the empty guest state and product UI. It is a reviewable starting asset, not a platform-specific crop.

**Potential editorial and listing targets (not outreach):** [Hand Daily Reviews](https://reviews.handdaily.com/submit/) accepts free submissions for independent review of web apps, makes no coverage promise, and retains editorial control. [AlternativeTo](https://alternativeto.net/faq/) accepts app submissions from a verified email account. [ElizabethJournals](https://elizabethjournals.com/collaborate-contribute) currently accepts guest topics including bullet journaling, productivity, and self-care (stated 800–1,500-word range); pitch a useful article, not a disguised ad. [Handwritten Work](https://www.handwrittenwork.com/contributions) accepts writing about journaling journeys and related themes. [TechRadar](https://www.techradar.com/computing/websites-apps) covers apps and software, but a developer submission route was not verified; use its editorial contact process only after checking it. No messages have been sent.

**Platform requirements checked:** Product Hunt currently requires a personal account with verified email and a product name, tagline, description, logo, at least one gallery image, launch tag, and maker/hunter role; it says meeting featuring guidance does not guarantee homepage placement ([launch FAQ](https://help.producthunt.com/en/articles/17734646-8-launch-faq-and-myths), [product page setup](https://help.producthunt.com/en/articles/17834537-4-build-your-product-page)). AlternativeTo requires a verified email for a new app submission. Show HN requires a playable thing you made and a title beginning “Show HN” ([guidelines](https://news.ycombinator.com/showhn.html)). Reddit rules differ per community; the r/DigitalJournaling moderators have stated that app self-promotion is not allowed ([reminder](https://www.reddit.com/r/digitaljournaling/comments/1ruvi7f/reminder_of_rule_1_promotion_is_not_allowed_here/)), so do not post the DearDaily launch there. Re-check the live rules for any other subreddit immediately before considering a post. No platform accounts were created and nothing was submitted.

## 30-day and 90-day growth plan

**Days 1–30:** Owner verifies the domain in Search Console and Bing Webmaster Tools, submits the sitemap once, inspects homepage and new canonical pages, and records query/page/device baselines. Check indexing and server errors weekly; improve only pages with actual evidence. Ask the owner to select an analytics and consent approach before adding tracking. Capture mobile and desktop Lighthouse lab runs and any available CrUX/field data separately. Publish no third-party promotion without review.

**Days 31–90:** Compare branded and non-branded query impressions, clicks, CTR and position by landing page/device against the first verified baseline. Fix actual crawl/indexing exclusions. Refresh content only when it improves utility or accuracy; add no thin keyword variants. Review referral quality and organic guest-writing starts with privacy-preserving aggregate measurements after owner analytics approval. Continue independent editorial outreach only after individually checking fit and community requirements.

## Owner actions and remaining limits

1. Grant the signed-in Google account Search Console access (or have the verified owner perform the steps), and verify Bing Webmaster Tools access. Then submit the sitemap, inspect priority URLs, and review indexing exclusions. Both webmaster datasets remain unavailable here.
2. Decide whether GPTBot's training crawl preference should be set explicitly. Search crawler permission for OAI-SearchBot is independent.
3. Review and authorize any analytics/consent approach. No analytics tracker was added, and no journal text, titles, IDs, voice recordings, or sensitive URLs should ever be collected.
4. Approve any external listing, social post, or outreach before publication. The copy above is draft material only. Product Hunt and AlternativeTo require account sign-in; the user should complete or authorize that step directly.

## Performance follow-up (7 December 2026)

The production homepage was remeasured after the crawlable-homepage deployment. A single Lighthouse lab run reported mobile performance 0.63 (LCP 3.8s, TBT 900ms, CLS 0) and desktop performance 0.82 (LCP 1.8s, TBT 10ms, CLS 0.007). Mobile LCP remains above the 2.5s target; no production field INP or CrUX result is available. These are lab runs, not field Core Web Vitals.

A focused route-splitting change defers the journal editor, Explore views, account detail, and development-only checks until their routes are opened. In the local production build, the entry JavaScript chunk decreased from 329.87 KB (102.29 KB gzip) to 280.39 KB (87.24 KB gzip), and the entry CSS decreased from 152.50 KB (29.69 KB gzip) to 101.95 KB (20.97 KB gzip). The 394-test suite passed after the route changes. These bundle sizes do not prove improved LCP; a new Lighthouse run and production verification are still required after deployment.

## Verification record

- Passed: `npm run seo:check` (seven HTML page records, twelve sitemap URLs, schema, IndexNow allowlist and private-route protections).
- Passed: production build and Netlify TOML parse.
- Passed: all 394 unit tests across 91 files.
- Passed: lint and `git diff --check`.
- Passed: local Chromium responsive checks at 320px, 768px, and 1440px across six new content pages, About, the existing journal guide, and 404 (27 page/viewport checks, no horizontal overflow).
- Passed: Netlify deploy preview is ready; header and redirect checks passed. The deployment's “Pages changed” check skipped as expected for these changes. Direct preview checks passed for all six new public pages, four consolidated redirects, five private-route noindex headers, a real HTTP 404 for an unknown path, and supplied icon/social asset MIME types.
- Passed: production deploy published commit `b4d49f5` on 6 December 2026. Netlify processed 41 redirect rules and 13 header rules; its deploy summary reports the IndexNow plugin ran successfully. This confirms the notification hook executed, not that any search engine indexed the URLs.
- Passed: production HTTP checks confirmed public pages and resources return 200, all four aliases return the expected 301, unknown paths return a real 404, private/account/auth/moderation/development/sample routes retain `noindex`, `www` redirects to the apex domain, the sitemap contains 12 public URLs and no private paths, crawler directives include OAI-SearchBot, favicon/icon/social assets have expected MIME types, and the logo/social assets match repository files byte-for-byte. Browser-rendered Privacy and Terms pages also expose unique title, description, canonical and visible H1.
- Production indexing and webmaster query metrics remain unverified without authorized Search Console/Bing access.

## Homepage follow-up

PRs #197 and #198 were already merged when this follow-up began. Production served
the #197 merge, with the public homepage description available in a noscript
element and the homepage canonical repeated in initial SPA responses. These
observations identify technical differences between Home and About. Google's
reason for selecting About remains unverified.

The follow-up gives Home a visible, public HTML preview and a matching guest
heading and description in the interactive app. Other routes use a separate
shell without the homepage canonical. About remains independently indexable.
The deployment does not include personal content in generated HTML.

Record the supplied mobile screenshots as a user observation: spelling
suggestions, unrelated AI associations, About as the landing URL, domain as
site name, and the official favicon appearing. Record future observations with
query, device, locale, region, and date. At 7, 30, 60 and 90 days, compare branded
impressions, clicks, average position and landing URL using Search Console.
The baseline metrics and Google-selected canonicals remain unavailable until
an owner grants access. Prefer granting Search Console property access to an
authorized account. If the owner needs to verify the property first, select
Domain in Search Console, copy the generated TXT value, add it at the apex
without replacing existing records, and verify after DNS propagation.

Google's site-name and generative AI documentation recommends consistent
homepage naming, crawlable content and standard search eligibility. No special
AI markup or autocomplete configuration is required. Existing launch materials
are for owner review. Prioritize a hands-on demo and independent reviews from
relevant journaling and software communities over broad directory submissions.

## Search and performance follow-up (7 December 2026)

Production served `98bfaf2`, which includes PR #201 (`861a332`) and the later security verification. HTTP checks on production found 200 responses and self-canonicals on Home and About. The editor and sign-in paths returned noindex. These are site declarations. Google's selected canonicals and index status were unavailable: the signed-in Google account was denied access to the Domain property and Google offered GoDaddy DNS verification. Bing Webmaster Tools showed its sign-in screen. No sitemap or indexing action was submitted through either dashboard. The owner can verify using Google's GoDaddy flow or grant access from an existing verified owner account. Bing can then import that verified property with permission or use its own verification record.

Local Lighthouse on the deployed homepage measured mobile 68/100, LCP 3.56 s, TBT 858 ms, CLS 0. Desktop measured 97/100, LCP 1.13 s, TBT 15 ms, CLS 0.012. These are single lab runs. The rendered H1 was the mobile LCP element. Lighthouse flagged the chained Google Fonts stylesheet as render-blocking, with 903 ms estimated delay in its mobile trace. A self-hosted-font experiment moved LCP from about 2.71 s on the local baseline to 3.31 s on the first matched candidate run, so it was dropped. The follow-up instead exposes the existing stylesheet directly in the HTML and preconnects to its existing origins. This removes the CSS import chain while preserving its families, weights, and swap behavior. Field impact requires production measurement.

- [External launch kit](launch-assets/organic-launch-kit.md) supplies separate Product Hunt, AlternativeTo, Show HN and reviewer copy with the existing public assets.
- [Aggregate analytics proposal](launch-assets/aggregate-analytics-approval.md) specifies collection, limits and activation gates. Approval is pending and no collection was introduced.
