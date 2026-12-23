# Reference audit and M1 acceptance

## Actual stack

Plain HTML and CSS with browser JavaScript modules.
Client-rendered screens in public/app.js.
Node.js 24 HTTP server without a framework.
Built-in SQLite persistence and cookie/bearer sessions.
Node test runner and qrcode runtime dependency.

## Observed reference patterns

Urban Company home redirected to Delhi NCR during the initial browser review. The observed city page uses a compact logo/location/search/profile header, bordered category grid beside promotional media, a trust-information block, horizontally grouped service cards, and a dense company/customer/professional/social footer. Phone authentication opened a dedicated route with country prefix, phone input, disabled Continue control and policy links. No OTP was requested.

The visual target uses a constrained desktop grid, 16–24px internal card spacing, clear heading/body hierarchy, rounded rectangular controls, neutral surfaces and persistent service-selection context.

## Engineering acceptance · 12 December 2026

The public discovery and introduction experience passes the M1 engineering checks. Founder acceptance is pending. This record does not approve commercial launch.

The original four viewport comparisons in `output/m1/comparison-*.webp` show the reference city page and package selection alongside the original site. They are historical. GharSahyogi exposes service scope and requests. It has no paid cart. Third-party checkout was never exercised.

| Area | Evidence |
| --- | --- |
| Public discovery | Home, catalogue, four service pages, how it works, join, help, privacy and terms have canonical URLs and page-specific JSON-LD. The Founding 100 invitation gate is tested separately. |
| Navigation | Filtered catalogue, empty search, service switch, canonical URL and back navigation tested without a page reload. |
| Location and sign-in | City and locality selection (the first-visit prompt was removed on 23 December 2026), sign-in dialog and required family registration checkbox tested in Chrome. Location is a browsing preference. |
| Controls | Shared badges, panels, actions, empty state, request form and professional editor rendered together at both widths. Registration, request and profile forms have required consent and privacy links. Directory listing is opt-in. These are UI checks, not an audit of stored consent history. |
| Accessibility | Chrome at 360 and 1440 CSS pixels, 12 routes each. No axe violations or page-level horizontal overflow in the tested default views. |
| Performance | Local mobile Lighthouse scored 93 on home and 100 on cooking. Largest contentful paint was 3.23 s and 1.73 s respectively. These are single lab samples. |
| Data flows | Nine Node tests passed, including family and professional introductions, directory visibility and Founding 100 enrollment, capacity and code rotation. |

## Repeat the checks

Use Node 24 or later with Chrome installed. Run `npm ci`, `npm test`, `npm run check:m1` and `npm run check:performance`. Browser checks use a temporary local server and in-memory database. The current JSON summaries and generated home, cooking and component screenshots go to `output/m1/current/`. Screenshots stay local. CI runs Node tests on 24 and 26 and browser checks on 24. Earlier files directly under `output/m1/` reflect the previous design.

## Remaining decisions

Founder review covers the visual result and ownership of images, policies and support. Automated Chrome checks do not establish physical-device or screen-reader usability. Profile review is internal. Staff coverage, verification, commercial plans and production release remain separate. Email and password are active. OTP and store delivery are deferred to M4 and M5.
