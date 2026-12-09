# API v1

All existing workflow endpoints are available under `/api/v1/`; `/api/` remains compatible. Request and response bodies are JSON. Non-success responses contain `{ "error": "message" }` with an HTTP status. Clients must handle 401, 403, 409 and 429 without automatically replaying mutations.

The website uses `public/api-client.js` with same-origin cookies. Native clients can reuse `createApiClient({baseUrl, getToken})`, with an HTTPS base URL and a secure-storage token reader. Browser cross-site access is not enabled.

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
