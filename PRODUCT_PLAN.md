# GharSahyogi launch development

The Railway deployment is a testing environment. The goal is a real service for families and professionals, with a web product and Android/iOS apps sharing one backend. This plan is a proposed implementation sequence; launch geography, operations and commercial terms still need founder decisions.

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

Core introduction prototype plus the first shared API foundation. Public launch and mobile applications are not yet complete. Ship focused increments to GitHub; treat Railway auto-deploys as testing releases until release readiness is completed.
