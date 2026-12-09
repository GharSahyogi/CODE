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

## Account settings

These endpoints require a cookie or bearer session and accept POST JSON:

- `/api/v1/account/name`: `{name}` updates the signed-in user's display name (1–80 trimmed characters). Email and role cannot be changed here.
- `/api/v1/account/password`: `{currentPassword,newPassword}` verifies the current password and sets a different password of 12–128 characters. Other web and mobile sessions are revoked; the current session keeps its original expiry.
- `/api/v1/account/revoke-sessions`: `{}` revokes all other sessions while keeping the current session.

Changes are recorded in the audit log without password or token contents. Password changes use the authentication attempt limit and reject concurrent stale updates. Password recovery without the current password still needs a verified delivery provider.
