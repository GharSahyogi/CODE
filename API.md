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

`POST /api/v1/directory/search` requires a family session. Body: `{category:"",locality:"",offset:0}`. Empty category/locality means no filter; locality is a case-insensitive substring. Returns `{professionals,total,offset,hasMore}` with up to 12 profiles in a stable ID order. Invalid categories or offsets are rejected.

Only internally reviewed, visible profiles with explicit directory consent appear. Returned fields are limited to ID, name, service category, locality, experience, skills and stated availability. Contact details, charges, consent timestamps and account credentials are excluded. Profiles are not available booking slots or confirmed employees.

`POST /api/v1/profile` accepts `directoryConsent:true` to opt in; omission or false withdraws it. Existing profiles default to no directory consent. Saving a profile requires renewed internal review before listing.

## Account settings endpoints

These endpoints require a cookie or bearer session and accept POST JSON:

- `/api/v1/account/name`: `{name}` updates the signed-in user's display name (1–80 trimmed characters). Email and role cannot be changed here.
- `/api/v1/account/password`: `{currentPassword,newPassword}` verifies the current password and sets a different password of 12–128 characters. Other web and mobile sessions are revoked; the current session keeps its original expiry.
- `/api/v1/account/revoke-sessions`: `{}` revokes all other sessions while keeping the current session.

Changes are recorded in the audit log without password or token contents. Password changes use the authentication attempt limit and reject concurrent stale updates. Password recovery without the current password still needs a verified delivery provider.

## Founding 100

`POST /api/v1/founding/visit` accepts `{token}` anonymously and returns only invitation recognition and the proposed-benefits/preview status. It records an open without activating membership. Invalid and disabled tokens return the same 404 response.

Admin-only POST endpoints: `admin/founding/create` creates a stable batch capped at 100; `admin/founding/list` lists private campaign records and links; `admin/founding/export` additionally includes each QR as SVG; `admin/founding/update` accepts `{id,reference,enabled}` for anonymous household references and reversible invitation disabling. Contacts and communication consents remain in the survey system; none are collected by the anonymous QR pages.

Real founding enrollment: family-authenticated `POST /api/v1/founding/claim` takes `{mobile,locality,token?}` and atomically claims one enabled slot. Indian mobile numbers must contain 10 digits and are stored as unverified. Optional token selects its invitation; without one, the next free slot is used. Returns `{membership,name}` with GS-001 through GS-100. Repeat claims by the same account are idempotent. `POST /api/v1/founding/membership` returns only the signed-in family's saved membership. Benefits remain proposed and coupons are not issued.

## Public website routes

Public service links now use `/services/<id>`. Existing hash service links remain supported. `/services`, `/how-it-works`, `/join`, `/help`, `/privacy` and `/terms` return HTML. `/sitemap.xml` and `/robots.txt` support discovery. JSON API contracts are unchanged.

Service pages include scope in the initial HTML. The catalogue accepts a `q` website query parameter for client-side filtering. Existing JSON catalogue icon fields are preserved for legacy clients.
