# GharSahyogi launch development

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

1. Discovery: searchable service catalogue and shareable service detail pages are implemented. Family-only staff directory now supports service/locality filters, pagination and explicit staff publishing consent. Only visible, internally reviewed, opted-in profiles appear. Next: structured cities/localities, employee staffing and actual bookable schedules.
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
- Next: separate route/domain/database modules, explicit schema migrations and API contracts; paginate admin datasets before growing beyond pilot volumes.

## 2. Launch account and operational workflows — next

- Verify contact ownership and implement password recovery with short-lived, single-use tokens through a selected delivery provider.
- Added account name settings, current-password-verified password changes and revocation of other web/mobile sessions. Remaining: device session listing, account deletion and data retention controls.
- Define and implement professional verification, safeguarding, incident reporting and support handling with the operations team.
- Add structured cities/localities, service durations, charge units and availability. Current locality text and unqualified charges are insufficient for booking.
- Add a booking lifecycle, cancellation rules and service completion records after introductions. Agree pricing and refund rules before integrating payments.
- Add persistent notifications, followed by email/SMS and mobile push delivery with retries.

## 3. Android and iOS — after API/account foundation

Use React Native with Expo and TypeScript as the proposed shared mobile stack. Keep the existing website and use the same API and domain rules for all clients. Confirm framework versions against official documentation when scaffolding.

- Build authentication, onboarding, family requests, professional profile and introduction decision screens.
- Store mobile session tokens in platform secure storage; never AsyncStorage, logs or embedded configuration. Reauthenticate after expiry; add rotation/device session controls before public release.
- Add navigation, deep links, push permissions, accessible layouts and poor-network states.
- Deliver Android internal testing and iOS TestFlight builds before store releases. Signing credentials and store accounts are separate release dependencies.

## 4. Release readiness

- Move to managed PostgreSQL before multiple app instances; migrate existing records explicitly. SQLite currently requires one instance and its persistent volume.
- Separate staging and production databases, secrets and domains; configure backups and prove restoration.
- Add durable audit retention, application error monitoring, health alerts and CI checks.
- Validate authorization, session expiry/revocation, state transitions, accessibility and complete user journeys on web and physical Android/iOS devices.
- Complete privacy/terms, support ownership and deletion workflows; obtain founder sign-off on service area, launch category, verification criteria and pricing.

## Current milestone

Founding 100 pre-launch campaign: five responsive QR pages, proposed-benefit labels, illustrative card, stable capped invitation batch, admin scan tracking and printable QR export. See FOUNDING_100.md. The production batch is prepared automatically; an administrator downloads the private household QR sheets. Activation, real coupons and launch notifications are separate launch-time work.

Core introduction prototype plus the first shared API foundation. Public launch and mobile applications are not yet complete. Ship focused increments to GitHub; treat Railway auto-deploys as testing releases until release readiness is completed.

## M1 public site rebuild — in progress

Initial implementation preserves the plain JavaScript frontend. Added real public service and information routes, shared visual tokens, neutral homepage photography placeholder, canonical/Open Graph metadata, sitemap and robots responses. Removed the homepage pricing placeholder.

Acceptance remains pending. Reference audit, city selector, complete component library, login modal, consent coverage, structured data, screenshots at 360/1440, Lighthouse and axe checks must be completed before M2. Information pages explicitly identify unresolved policy/support details.

M1 follow-up implements location preferences, header search, Lucide category icons, native authentication dialog, category rail, responsive summary panel, information strips, city footer and privacy consent in shared forms. Public QA covers seven routes at 360px and 1440px with zero axe violations after remediation. Full acceptance still requires reference comparison and the remaining limitations documented in docs/M1_AUDIT.md.

M1 acceptance evidence is now available in output/m1: four reference comparisons, responsive screenshots, axe results and mobile Lighthouse reports. The public catalogue and service pages have distinct server-rendered content, mobile service actions stay available, and the directory provides loading, error and retry states. See the final acceptance run in docs/M1_AUDIT.md. Commercial configuration, OTP delivery and production release remain later milestones.
