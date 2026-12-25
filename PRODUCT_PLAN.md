# GharSahyogi launch development

The current work is in the [plan to open for business](docs/LAUNCH_PLAN.md), with progress in [launch status](docs/LAUNCH_STATUS.md).

The Railway deployment is a testing environment. The goal is a real subscription service with a web product and Android/iOS apps sharing one backend.

## Confirmed product direction

- Nationwide scope: every city, with actual bookable availability determined by staffed service areas and employee schedules.
- Families browse staff profiles and book services directly.
- GharSahyogi pays staff salaries; customers subscribe according to their needs.
- All services are intended for launch. Confirm whether this means the existing four categories or an expanded home-service catalogue before adding categories.
- No fixed launch deadline or platform constraint has been specified.
- Urban Company is the reference for service discovery and booking usability; GharSahyogi needs its own subscription and employee operating model.

## Revised build order for the subscription product

Design direction: use the supplied reference screens for compact navigation, a customer sidebar, service discovery, staff profiles and a guided booking journey. Apply the official green/orange brand with readable typography and responsive layouts. The customer dashboard now prioritizes services, has real request/decision counts, and opens the request form after service selection. Staff browsing, subscription checkout, messaging and booking management remain separate implementation work; reference-screen reviews, verification badges, guarantees and prices are not real product data.

1. Discovery: searchable service catalogue and shareable service detail pages are implemented. Family-only staff directory now supports service/locality filters, pagination and explicit staff publishing consent. Only visible, internally reviewed, opted-in profiles appear. Structured cities and localities are in place. Next: employee staffing and actual bookable schedules.
2. Subscription configuration: service scope, hours, frequency, duration, inclusions, transparent pricing and cancellation/replacement rules. Commercial rules are pending founder answers.
3. Staff operations: employee onboarding, publishable profile consent, skills, service areas, shifts, leave and replacement assignments. Internal review must remain distinct from completed identity/background verification.
4. Booking engine: subscription entitlement checks, available slots, atomic reservations, overlap prevention, confirmation, rescheduling and cancellation.
5. Family workspace: upcoming visits, assigned employee, subscription usage, renewals, invoices and support.
6. Operations workspace: staffing coverage, schedules, attendance, substitutions, incidents and salary records. Salary calculations require agreed employment and payroll rules.
7. Payments: provider integration, verified webhooks, idempotent subscription activation, failed payments, cancellation and refunds. Never activate paid access from a browser redirect alone.
8. Android/iOS apps reuse the API and booking rules after these contracts are established.

The existing introduction workflow is prototype functionality. Direct booking and subscriptions require the new domain model above; current introductions are not confirmed bookings or paid subscriptions. Earlier pilot milestones below describe existing implementation, not the revised commercial scope.

## 1. Foundation — in progress

- Existing: accounts and roles, professional profiles, family requirements, internal review, manual introductions, consent from both parties, activity history and admin request filters.
- Added: `/api/v1` routes and a shared JavaScript API client. Legacy `/api` routes remain compatible.
- Added: native client login/registration with revocable, expiring bearer sessions. Web sessions remain HttpOnly cookies.
- Added: route modules under `src/routes/`, a separate database module and ordered schema migrations tracked in `PRAGMA user_version`.
- Added an OpenAPI 3.1 contract in docs/openapi.json; a test fails when a route is missing from it or a live response stops matching. Admin queues (requests, profiles, introductions) are paged, filtered and searched on the server, 20 records at a time, with matching suggestions paged separately in groups of 25. Activity history uses event IDs to retrieve 50 events per page.

## 2. Launch account and operational workflows — in progress

- Email verification and password recovery use Resend with 15-minute single-use codes and attempt limits. Phone verification remains pending.
- Added account name settings, current-password-verified password changes and revocation of other web/mobile sessions, a signed-in devices list where each session can be signed out, and account deletion that anonymises the account while keeping request and introduction history. Remaining: data retention periods (an open decision).
- Define and implement professional verification, safeguarding, incident reporting and support handling with the operations team.
- Added budget and rate periods plus optional visit duration throughout the introduction workflow. Legacy values remain unspecified. No commercial prices are assumed.
- Added structured cities, served localities and weekly day/time-of-day availability for profiles and requests, with migration of existing area text and matching on city, locality and overlapping availability. Launch cities remain an open decision. Calendar reservations and recurring schedules still require a booking model.
- Connected introductions now support professional time offers, family confirmation, rescheduling, cancellation before the start, and professional completion after the end. See API.md for pilot rules. Weekly offers support 2–12 dates with individual changes and cancellation from a selected date. Commercial cancellation rules, prices, refunds and payments remain open.
- Added persistent in-app notifications for request, introduction, approval, cancellation and withdrawal events (Updates in the web navigation). Each update is also emailed through Resend to verified, opted-in addresses, with retries and an Account settings switch. SMS is deferred for the pilot (codes and updates stay on email). Next: mobile push.

## 3. Android and iOS — after API/account foundation

Use React Native with Expo and TypeScript as the proposed shared mobile stack. Keep the existing website and use the same API and domain rules for all clients. Confirm framework versions against official documentation when scaffolding.

- Build authentication, onboarding, family requests, professional profile and introduction decision screens.
- Store mobile session tokens in platform secure storage; never AsyncStorage, logs or embedded configuration. Reauthenticate after expiry; add token rotation before public release.
- Add navigation, deep links, push permissions, accessible layouts and poor-network states.
- Deliver Android internal testing and iOS TestFlight builds before store releases. Signing credentials and store accounts are separate release dependencies.

## 4. Release readiness

- Move to managed PostgreSQL before multiple app instances; migrate existing records explicitly. SQLite currently requires one instance and its persistent volume.
- Separate staging and production databases, secrets and domains; configure backups and prove restoration.
- Add durable audit retention, application error monitoring, health alerts and CI checks.
- Validate authorization, session expiry/revocation, state transitions, accessibility and complete user journeys on web and physical Android/iOS devices.
- Complete privacy/terms, support ownership and deletion workflows; obtain founder sign-off on service area, launch category, verification criteria and pricing.

## Current milestone

Founding 100 pre-launch campaign: four responsive invitation steps, administrator-managed benefits with confirmed and proposed sections, personalized membership card, stable capped invitation batch, admin scan tracking and printable QR export. See FOUNDING_100.md. The production batch is prepared automatically; an administrator downloads the private household QR sheets. Enrollment uses a matching one-time invitation code. Admins can rotate codes or release slots. Benefit activation, discount redemption and launch notifications remain pending.

Core introduction prototype plus the first shared API foundation. Public launch and mobile applications are not yet complete. Ship focused increments to GitHub; treat Railway auto-deploys as testing releases until release readiness is completed.

## M1 public site rebuild — engineering checks passed

See [M1 acceptance evidence](docs/M1_AUDIT.md) for the current browser, accessibility, performance and workflow results. M2 engineering started at the founder’s request. Formal launch approval remains separate. Commercial availability, OTP delivery and public release remain separate decisions.

Professional time off is now self-managed availability. Professionals review affected visits before saving. Families and admins receive updates when confirmed visits need attention, and admins have a Time off section. Confirmed appointments remain in the schedule for rescheduling or cancellation. This does not establish employment, paid leave or approval policies. Automatic replacement assignment, attendance and visit reminders remain future work.

Families can request a new time from a future confirmed visit. Professionals and admins see the pending request and receive an update. Existing offers and family acceptance handle the actual move; the request itself does not release the reserved time or promise a response deadline.

Single-visit replacement handling is implemented. Families request another professional, admins select a matching available profile, the professional accepts, and the family confirms. The original booking remains until an atomic transfer succeeds. The transferred visit has a separate connected request and introduction, linked to the original through replacement history; other series dates stay unchanged. Proposals do not reserve time or guarantee coverage. Service charges and commercial replacement entitlements remain subject to founder decisions. Attendance, visit reminders and support reporting remain next priorities.

Visit reminders and self-reported attendance are implemented. The notification worker sends one reminder within 24 hours through existing in-app/email preferences. Professionals can record a start during the scheduled visit and completion after its scheduled end; families can confirm that a completed visit happened. Missing starts remain visible. These records do not establish verified attendance, working hours or payroll. Attendance disputes and support handling remain follow-up work.

Private support requests and attendance disputes are implemented for families and professionals, with an administrator Support queue, open/resolved filters, older-request pagination, message history, version-checked responses and reopening. Visit-card shortcuts prefill the visit number. Disputes do not modify attendance or booking history. No response-time guarantee, emergency monitoring, refund rule or automatic adjudication is assumed. Evidence uploads, controlled attendance corrections and a defined support escalation policy remain future work.

Public site redesign (23 December 2026). The homepage opens with a week planner: service, days and times of day use the same ids as a care request, and the choice carries through registration into the request form. The first-visit location dialog is gone; the request form asks for the area. Colours come from the brand mark (forest `#064b32`, ember `#e9611b`) through tokens in `public/design-system.css`, and type is Anek Latin (SIL OFL, self-hosted). Public copy states that identity and background checks are not done. Pages and code revalidate with ETags, fonts and images are cached for a week, broken links show a page, and account lookups are indexed (migration "account lookup indexes").

Visual redesign (25 December 2026). Every screen now shares one look, "steel and turmeric", which replaces the colours described above. The homepage week planner is a masala dabba: seven bowls in a steel tin, one for each day. Turmeric `#ffc629` marks where someone acts or decides, leaf green `#064b32` from the logo is for text and actions, and cool steel greys are the quiet surfaces. A filling bowl shows status and progress across requests, visits, checks and the Founding 100 card. Tokens and the reasons for them are in `public/design-system.css`; shared styles are in `public/style.css`. Service photos are square crops (`public/care/bowl-*.webp`) made from the full pictures beside them. The Founding 100 pages, downloadable card and printable QR sheets use the same palette, and printed sheets now say "Invitation code", matching the registration form.

Calmer look (25 December 2026, experiment on the `soothing-ui` branch). "Still water" replaces "steel and turmeric". The homepage week planner is an urli, a bronze bowl of water with a lily pad for each day; choosing a day opens its flower (`public/care/flowers.svg`). Colours and movement follow the research in `docs/COLOUR.md` (now `docs/DESIGN.md`): pale blue where people rest, apricot where they act or decide, and nothing large in a dark colour. Type is lighter, rules are hairlines, and the footer and operations sidebar are no longer dark. Tokens are in `public/design-system.css`. Printed Founding 100 sheets keep the earlier colours. Dashboards have two columns (`columns` in `public/components.js`): the day's work, and one joined surface for contact details, support and safety. The operations sidebar is grouped by kind of work (`sectionGroups` in `public/operations-view.js`). The request form (`.form-part`) and the Account pages (`.settings`) name each subject on the left with its fields on the right. The professionals directory puts search beside the people, and keeps the last results on screen while new ones load. Each update is one line with its actions beside it.

Error alerts and backups (23 December 2026). Unexpected errors, failed jobs, startup failures and crashes are emailed to `ALERT_EMAIL`. The server keeps verified daily database copies and one before each schema upgrade, and restores a chosen copy at startup through `RESTORE_BACKUP`. See README.md. An external uptime monitor, scheduled Railway volume backups and an off-site copy remain to be set up.

Asking for a professional (25 December 2026). Families can ask for someone they find in the staff directory, and the request carries that choice through review, introduction and the professional's own dashboard. The directory shows each person's usual week from the days and times already on their profile. This is a step towards direct booking, not a booking: an administrator still makes each introduction and no time is reserved. Next steps need founder decisions: whether an approved professional can receive a request without the team reviewing it first, and whether professionals agree to show families their free and busy times. Directory consent covers the profile only.

Ready for business (25 December 2026). The [launch plan](docs/LAUNCH_PLAN.md) is built: staff accounts, business details, policies, open areas with a waiting list, plans, agreements, recorded payments with receipts, open times and direct requests, safety reports, visit corrections, reports, exports and data downloads. Founder decisions became settings that start empty or off, so nothing was assumed. Online payment has an interface and a test adapter only. Mobile apps, text messages and PostgreSQL remain for later. [Launch status](docs/LAUNCH_STATUS.md) lists what is left for the founder.

Nothing missed (25 December 2026). People can turn on phone notifications, add the site to their Home Screen, and are reminded about anything left waiting. Notifications use the open Web Push standard with no outside account, and were tested with a real delivery through Google's push service. Apple's was not tested. Text messages remain deferred.

Hindi (25 December 2026). Families and professionals can use every screen in Hindi and receive their emails and notifications in it. One layer translates each line where it is shown, so screens are still written once, and the checks fail when a line has no Hindi. The choice is kept on the device and in the account. Policies, the Founding 100 pages and administration stay in English. A native reader should review the wording before it is promoted. See README.md.

Reaching people (25 December 2026). The team can now call families and professionals, a professional sees the address of a booked visit and nothing sooner, and people without an email can join and sign in with a link from the team. Numbers and addresses are private by default: each side chooses whether the other sees its number, and only while a visit is booked. See README.md.

Regular visits (25 December 2026). A professional, or the team for them, sets the days and time once and the family accepts once. Visits stay booked four weeks ahead until someone sets a last day. Each is an ordinary visit, so moving, cancelling, replacing, attendance and statements work as before. See README.md.

Money (25 December 2026). The team sees who owes what and since when, families pay from their own UPI app with the amount filled in, reminders are a founder setting, and payments to professionals are recorded and shown on their statements. The site keeps records and never moves money. Ending an agreement stops its regular visits. See README.md.

Subscriptions replace requests (26 December 2026). Families no longer send a request. They choose a published plan, then their days, area and start date, and the price comes from the plan. The team still matches a professional and prepares the agreement, so the `requirements` API and tables keep their names; screens call them subscriptions. Families cancel an active subscription themselves, with the last day set by the plan's notice. A service with no published plan offers a waiting list, and families hear once their area is open and a plan is published. Professionals never see a plan's price. The look is "the kitchen calendar", which replaces "still water": see [docs/DESIGN.md](docs/DESIGN.md). **Nobody can subscribe to a service until a plan for it is published in Plans and prices.**

Photos first (26 December 2026). The founder rejected the calendar opening and the pale green after seeing them live. The homepage now opens with four photos that are also the service chooser. Pages are white and grey, amber is the main button, and plum marks what is chosen. This replaces "the kitchen calendar": see [docs/DESIGN.md](docs/DESIGN.md).
