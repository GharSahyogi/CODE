# API v1

All existing workflow endpoints are available under `/api/v1/`; `/api/` remains compatible. Request and response bodies are JSON. Non-success responses contain `{ "error": "message" }` with an HTTP status. Clients must handle 401, 403, 409 and 429 without automatically replaying mutations.

The website uses `public/api-client.js` with same-origin cookies. Native clients can reuse `createApiClient({baseUrl, getToken})`, with an HTTPS base URL and a secure-storage token reader. Browser cross-site access is not enabled.

`GET /api/v1/catalog` is public and returns `{services}` with stable IDs, names, descriptions, scope, exclusions and preparation guidance. It contains no staff records, pricing or availability promises. Website detail links use `/#service/<id>` and can be shared directly.

## Native sessions

- `POST /api/v1/mobile/login`: `{email,password}`.
- `POST /api/v1/mobile/register`: `{email,password,name,role}`; role is `family` or `professional`.
- Both return `{ok:true,accessToken,tokenType:"Bearer",expiresIn:604800}` and set no cookie.
- Send `Authorization: Bearer <accessToken>` to authenticated endpoints. Tokens are stored hashed on the server and expire after seven days.
- `POST /api/v1/logout` with `{}` revokes the supplied session. Reauthentication is required after expiry; refresh tokens are not implemented.
- `GET /api/v1/session` returns `{user,categories}`; `GET /api/v1/dashboard` returns the role-specific workspace data.

## Introduction lifecycle

Family submits requirement → admin reviews a matching profile and requests introduction → professional accepts → family agrees → admin marks connected. Either party can decline at its decision step. The backend enforces ownership and transition order across every client.

Mobile token support is a foundation, not a complete mobile identity system. Contact verification, recovery, device session controls and provider integrations are tracked in PRODUCT_PLAN.md.

## Staff directory

`POST /api/v1/directory/search` requires a family session. Body: `{category:"",locality:"",offset:0}`. Empty category/locality means no filter; locality must match the complete profile area after trimming, collapsing whitespace and ignoring case. Use the same area string when requesting an introduction. Returns `{professionals,total,offset,hasMore}` with up to 12 profiles in a stable ID order. Invalid categories or offsets are rejected.

Only internally reviewed, visible profiles with explicit directory consent appear. Returned fields are limited to ID, name, service category, locality, experience, skills and stated availability. Contact details, charges, consent timestamps and account credentials are excluded. Profiles are not available booking slots or confirmed employees.

`POST /api/v1/profile` accepts `directoryConsent:true` to opt in; omission or false withdraws it. Existing profiles default to no directory consent. Saving a profile requires renewed internal review before listing.

## Account settings endpoints

These endpoints require a cookie or bearer session and accept POST JSON:

- `/api/v1/account/name`: `{name}` updates the signed-in user's display name (1–80 trimmed characters). Email and role cannot be changed here.
- `/api/v1/account/password`: `{currentPassword,newPassword}` verifies the current password and sets a different password of 12–128 characters. Other web and mobile sessions are revoked; the current session keeps its original expiry.
- `/api/v1/account/revoke-sessions`: `{}` revokes all other sessions while keeping the current session.
- `/api/v1/account/email/send-code`: `{}` emails a 6-digit verification code. Returns 409 if the email is already verified and 429 within 60 seconds of the previous code.
- `/api/v1/account/email/verify`: `{code}` marks the email verified. `GET /api/v1/session` returns `user.email_verified` (`0` or `1`).

Changes are recorded in the audit log without password or token contents. Password changes use the authentication attempt limit and reject concurrent stale updates.

## Password recovery

These endpoints need no session and use the authentication attempt limit:

- `/api/v1/password/forgot`: `{email}` always returns `{ok:true}`, whether or not an account exists. If it does, a 6-digit code is emailed, at most once per 60 seconds.
- `/api/v1/password/reset`: `{email,code,newPassword}` sets a new password of 12–128 characters, signs out every web and mobile session and marks the email verified. The client signs in again afterwards.

Codes expire after 15 minutes, work once, are stored only as hashes, and stop working after 5 wrong guesses. Requesting a new code replaces the previous one. Reset and verification codes are separate.

Delivery goes through `src/delivery.mjs`. `DELIVERY_PROVIDER` defaults to `stub`, the only adapter until a provider is chosen (see docs/OPEN_DECISIONS.md). The stub logs codes to the server console for local testing. With `NODE_ENV=production` it logs that no provider is configured and never prints the code, so recovery does not work for real users until a provider adapter is added.

## Founding 100

`POST /api/v1/founding/visit` accepts `{token}` anonymously and returns invitation recognition, preview status and published benefits. It records an open without activating membership. Invalid and disabled tokens return the same 404 response.

Admin-only POST endpoints: `admin/founding/create` creates a stable batch capped at 100; `admin/founding/list` lists private campaign records and links; `admin/founding/export` additionally includes each QR as SVG; `admin/founding/update` accepts `{id,reference,enabled}` for anonymous household references and reversible invitation disabling. Contacts and communication consents remain in the survey system; none are collected by the anonymous QR pages.

A signed-in family posts `{mobile,locality,token,coupon}` to `/api/v1/founding/claim`. For first enrollment, the invitation must be enabled and unclaimed. The printed single-use code must match that invitation. The mobile number must be ten digits starting with 6–9 and remains unverified. The server returns `{membership,name}` with the reserved ID from GS-001 through GS-100. Repeat claims by the same account return its existing membership. Use `POST /api/v1/founding/membership` to retrieve it.

New families can post the same fields plus `{name,email,password,role:"family"}` to `/api/v1/founding/register` to create their account and enroll in a single transaction.

Admin operations under `/api/v1/admin/founding/` accept POST requests. Use `summary` for campaign counts and enrollment records. Both `reset-coupon` and `release` accept `{id}` and rotate the invitation code. Only `release` removes the membership and frees the reserved slot. Invitation codes do not grant a payment discount.

## Public website routes

Public service links now use `/services/<id>`. Existing hash service links remain supported. `/services`, `/how-it-works`, `/join`, `/help`, `/privacy` and `/terms` return HTML. `/sitemap.xml` and `/robots.txt` support discovery. JSON API contracts are unchanged.

Service pages include scope in the initial HTML. The catalogue accepts a `q` website query parameter for client-side filtering. Existing JSON catalogue icon fields are preserved for legacy clients.

## Founding benefits

Valid visits, successful claims and enrolled membership lookups return `benefits` with title, description and status. The aggregate `benefitsStatus` is `mixed` if proposals remain, otherwise `confirmed`. Hidden rows are omitted.

Administrators can POST `{}` to `/api/v1/admin/founding/benefits` to list editable benefits. POST `{title,description,status}` to `/api/v1/admin/founding/benefits/save` to create one. Include numeric `id` and `revision` to update. Stale updates return 409. Allowed statuses are `confirmed`, `proposed` and `hidden`. Publishing never changes invitation codes or payments.

## M2 request duration and rate periods

- `POST /api/v1/requirements` accepts `budget_unit` alongside the existing rupee budget and optional `duration_minutes` for one visit. Use an integer or digit string from 1 to 1440. Omit the duration or submit an empty string to leave it unspecified. The schedule still describes days and times.
- `POST /api/v1/profile` accepts `charges_unit` alongside the professional's rupee rate. Profile saves replace the rate and its period together.
- Both unit fields accept `hour`, `visit`, `day`, `week` or `month`. The web forms require a choice. Older clients may omit units and receive null for unspecified values on the dashboard. Invalid values return HTTP 400.
- Requests and introductions show the family's period and duration. Professional rates remain private to the professional and administrators. These values express preferences only and do not reserve a slot or authorize payment.
