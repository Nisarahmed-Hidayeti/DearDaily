# DearDaily discoverability and launch notes

Reviewed December 1, 2026. Search observations are qualitative snapshots. They do not establish rank, reach, query volume, or index coverage.

## Search intent and page mapping

| Intent | Query examples | Destination |
| --- | --- | --- |
| Find or use the product | DearDaily, Dear Daily, DearDaily blog, DearDaily journal, DearDaily diary, DearDaily app, free online journal | [Home](https://deardaily.blog/) |
| Evaluate account requirements and where entries live | online journal no sign up, online diary without registration, browser journal, journal saved on device, private writing with optional public stories | [About DearDaily](https://deardaily.blog/about.html) |
| Learn a writing practice | daily journal prompts, how to start journaling, journal entry examples, daily reflection questions, what to write when nothing happened | [Journaling guide](https://deardaily.blog/journal-guide.html) |
| Read public writing | personal storytelling, browse personal essays, public journal stories | [Explore](https://deardaily.blog/explore) |
| Broad comparison or unrelated intent | daily blog, personal blog, online diary, best journaling apps | Review impression data before creating a page. Personal blog searches often imply site building or distribution, beyond the current product. |

Branded variants can overlap with unrelated diary products, such as [Dear Diary](https://mydeardiaryapp.com/). Use the exact DearDaily name, official domain, and consistent logo in press material, README and external profiles. Core use cases already have dedicated pages. Keep prompts and entry examples together until evidence suggests a separate resource would serve a genuinely different need.

- [CozySpace](https://cozyspace.app/online-journal) competes directly on no-sign-up browser journaling. DearDaily can explain its distinct option to publish a separate story while the source stays private.
- [Penzu](https://penzu.com/) competes on private online diary use, and [Day One](https://dayoneapp.com/) on established cross-platform journaling. Avoid competing on unverified security or sync claims. Lead with the immediate browser writing experience.
- [stoic.](https://www.getstoic.com/features) serves guided reflection. The guide should win its place by giving a short exercise and examples that a reader can try today.
- [Storyie](https://storyie.com/) also serves browser writing and selective publication. Clear guest storage and registration details help a reader choose. “My Diary Journal” is ambiguous across store listings. Avoid attributing a feature or ranking to that string without identifying the publisher.

## Crawl and preview controls

The About page and guide deliver visible HTML, canonical metadata and descriptive JSON-LD with zero app JavaScript. The journal Home remains the application. Its HTTP canonical and no-script links identify the public entry points. Explore, legal routes and public stories still rely on the shared client shell for their rendered title and content. Missing routes can return the shell at HTTP 200. Stories and profiles are excluded from the sitemap pending a route-aware release that handles visibility and withdrawal. Authentication and access controls protect private content independently of indexing directives.

Keep public crawl rules accessible. [OpenAI crawler documentation](https://developers.openai.com/api/docs/bots) separates OAI-SearchBot discovery from GPTBot training. [Google's AI search guidance](https://developers.google.com/search/docs/appearance/ai-features) uses normal indexing and snippet eligibility. Google-Extended applies to other model training and grounding uses. The [Perplexity crawler guide](https://docs.perplexity.ai/docs/resources/perplexity-crawlers) identifies PerplexityBot as its discovery crawler and lists its published IP ranges. The existing robots policy stays in place. No crawler-specific content, training opt-out changes, or llms.txt. An HTTP request that presents a bot user agent only tests the response to that header. It cannot prove that the search service visited or indexed the page.

## Owner verification and measurement

1. In [Google Search Console](https://search.google.com/search-console), add the Domain property `deardaily.blog`. Copy the issued TXT value into GoDaddy DNS at the zone apex, verify ownership, and keep the record. Submit `https://deardaily.blog/sitemap.xml` under Sitemaps.
2. Use URL Inspection → Test Live URL on Home, About and the guide. Confirm the declared and selected canonicals once Google has processed the URLs. Use Request Indexing after checking their rendered HTML and availability.
3. In [Bing Webmaster Tools](https://www.bing.com/webmasters/), import the verified Search Console property or use Bing's verification method. Check the imported sitemap or submit it manually. Inspect the same three URLs with Live URL. [Bing verification instructions](https://www.bing.com/webmasters/help/add-and-verify-site-12184f8b) · [Bing URL Inspection](https://www.bing.com/webmasters/help/url-inspection-55a30305)
4. Check the About and guide pages with the [Schema Markup Validator](https://validator.schema.org/). In Search Console, review Pages, Performance and Core Web Vitals after data accrues. Use a mobile lab run to diagnose issues where field data is sparse.
5. Record a weekly aggregate snapshot of indexed sitemap URLs, branded query impressions and average position, non-branded impressions, clicks and CTR by public landing page. Track AI referrals only where already available as aggregate public landing-page referral counts. Missing referrers should stay unattributed. A future guest-writer start metric should collect only an aggregate event count and never send titles, entry content, recordings, exact writing timestamps or user identifiers. No tracker was installed here.
6. In the hosted dashboards, check that Supabase Site URL and exact callback/reset URLs include the apex, legacy recovery paths are still allowed, and Turnstile includes the apex hostname. Verify sign-in and password recovery with a disposable account. Public HTTP probes cannot establish those settings or validate CAPTCHA completion.

## External discovery

**Days 1–30.** Confirm ownership, establish a search baseline and resolve crawl errors for the three target pages. Update the GitHub project website field and brand references to the apex where authorized. Share the journaling exercise only in communities that allow self-promotion, and ask a small number of relevant independent reviewers for feedback on the public guest flow. Measure real replies, relevant referring domains and clicks to the guide. Avoid launch-day prompts to vote or review.

**Days 31–90.** Compare the first and latest 28-day search windows when data is available. Improve the guide for queries with impressions and weak clicks. Offer one original writing exercise to a journaling newsletter or reviewer with a relevant audience. Consider a Product Hunt launch framed around the live guest journal. The published requirements ask for a direct path to use the product. Explain account restrictions and confirm eligibility before submission. Hold AlternativeTo and directories that exclude closed beta or invite-only products until registration is available or an editor confirms the publicly usable guest build qualifies. [Product Hunt listing guide](https://help.producthunt.com/en/articles/17834537-4-build-your-product-page) · [AlternativeTo eligibility](https://alternativeto.net/faq/)

### Submission and press copy

**Name:** DearDaily  
**Tagline:** A browser journal for private writing and optional public stories.  
**Short description:** Start a journal in your browser without signing up. Write from a reflection prompt, organize entries with moods and tags, and export your own copy. Guest writing stays in that browser. Existing members can sync their journals and choose which stories to publish. Current account creation availability is shown on the sign-up screen.
**Project introduction:** DearDaily is maintained in the public DearDaily repository. It puts the writing workspace first and keeps private entries separate from stories readers can discover.  
**Media:** Capture a guest Home, a guest editor with clearly fictional writing, and a phone-width view of the guide. Use the checked-in brand icon. Crop out browser accounts, developer tools, and any personal entries.  
**Links:** [Official site](https://deardaily.blog/) · [Writing guide](https://deardaily.blog/journal-guide.html) · [Repository](https://github.com/Nisarahmed-Hidayeti/DearDaily) · [Support](mailto:deardailywebsite@gmail.com)

External submissions and outreach are pending owner action.

### Explore ranking workload

The discovery scorer prepares each story's seeded score, author, topic and age band once per batch. The selection penalties and stable cursor behavior are unchanged. A local synthetic 120-story benchmark produced identical rankings for 100 seeds. Across five 500-batch samples, the median CPU cost per batch fell from 7.8 ms to 2.2 ms. This measures local scoring, not hosted response time or Core Web Vitals.
