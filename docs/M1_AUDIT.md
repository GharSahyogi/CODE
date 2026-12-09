# Reference audit and M1 acceptance

## Actual stack

Plain HTML and CSS with browser JavaScript modules.
Client-rendered screens in public/app.js.
Node.js 24 HTTP server without a framework.
Built-in SQLite persistence and cookie/bearer sessions.
Node test runner and qrcode runtime dependency.

## Observed reference patterns

Urban Company home redirected to Delhi NCR during the initial browser review. The observed city page uses a compact logo/location/search/profile header, bordered category grid beside promotional media, a trust-information block, horizontally grouped service cards, and a dense company/customer/professional/social footer. Phone authentication opened a dedicated route with country prefix, phone input, disabled Continue control and policy links. No OTP was requested.

The visual target uses a constrained desktop grid, 16–24px internal card spacing, clear heading/body hierarchy, rounded rectangular controls, neutral surfaces and persistent service-selection context. Exact reference spacing and type measurements remain unverified. Mobile and package/cart reference captures remain blocked by a certificate error in the scripted browser. No bypass was attempted.

## Gap list

- Header lacked location selection.
- Search was confined to the home service section.
- Service links used hash routing.
- Home used editorial copy and decorative glyphs.
- Photography provenance required a neutral placeholder.
- Pricing placeholders appeared publicly.
- Multiple CSS layers used inconsistent scales.
- Service detail lacked category navigation.
- Authentication replaced the page rather than opening a dialog.
- Footer lacked legal and help routes.
- Page metadata was generic.
- No sitemap or robots response existed.
- Forms lacked consistent privacy notice and consent.
- No automated responsive accessibility evidence existed.
- OTP delivery, staffed locations and approved commercial data remain unavailable.

## Implemented checks

See the QA output for screenshots, axe findings and Lighthouse reports. Existing introduction and Founding 100 tests remain required. Location selection stores browsing preference in session storage and makes no availability claim. Email/password remains the functional authentication method until M4 OTP delivery exists.

## Acceptance limitations

M1 cannot be declared fully accepted while reference mobile/package/cart comparisons remain unverified. Phone-first OTP is deferred to the configured delivery integration. Legal/support ownership is pending. The component styles are a foundation, not a complete independently exercised component gallery. Existing campaign and workspace visual styles still require a full token consolidation and consent review. No production release or push is implied by local commits.

## Measured results

Mobile Lighthouse performance measured 100 on home and cooking service. Axe returned zero violations across home, cooking, help, join, privacy, terms and how-it-works at 360px and 1440px. Screenshots and JSON reports are saved in output/m1. Login dialog opening and Escape dismissal passed at both widths. Five Node tests pass. These checks do not establish every existing user journey or physical-device accessibility.

## Final acceptance run

The environment-provided CA certificates restored certificate-validated access to the reference. The four comparison sheets in `output/m1` pair actual browser captures of both sites at the same viewport. The city home presents location and search before category selection and service rails. The category page groups packages by service type with scope, detail and selection controls. GharSahyogi presents four catalogue categories, included/excluded duties and a request action until real plans exist. The reference exposes an empty cart. Authenticated third-party checkout was not exercised.

Mobile browser journeys exercised catalogue navigation, filtering, empty results, keyboard sign-in tabs, modal registration, consent, family request submission, directory loading, server error, retry, empty directory and sign-out. Node integration tests exercise multi-role introductions and Founding 100 claims. Source catalogue icon fields remain available for legacy API consumers. The website uses Lucide SVGs and text labels.

Latest mobile Lighthouse performance: home 100 and cooking 99. Seven routes at 360px and 1440px passed axe with zero findings and fit the viewport. Production OTP delivery and app-store releases belong to M4 and M5. Email is the active sign-in method until an OTP provider is configured.
