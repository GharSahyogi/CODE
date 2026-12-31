# API v1

The machine-readable contract is [docs/openapi.json](docs/openapi.json) (OpenAPI 3.1). `openapi.test.mjs` fails when a server route is missing from it or a live response stops matching it, so update it with every API change.

All existing workflow endpoints are available under `/api/v1/`; `/api/` remains compatible. Request and response bodies are JSON. Non-success responses contain `{ "error": "message" }` with an HTTP status. Clients must handle 401, 403, 409 and 429 without automatically replaying mutations. Sign-in, registration, password and code checks allow 10 attempts a minute per account and 100 per network address; Founding 100 invitation codes allow 20 per address.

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

## Operations queues

`POST /api/v1/admin/queue` (administrators) returns one page of 20: `{queue:'requests'|'professionals'|'introductions', filter, search, offset}` → `{items,total,offset,pageSize,hasMore}`. Filters: requests `all|open|needs|requested|accepted|family_accepted|connected|closed`; professionals `all|pending|reviewed|paused|renew` (each with its `checks`); introductions `all|ready`. `search` is a case-insensitive substring match (up to 100 characters). Requests that need an introduction carry `matching:{candidates,busy,pending,paused,otherAreas}` using the same rules as `/admin/introduce`. The admin `GET /api/v1/dashboard` returns `{counts,activity,activityHasMore,founding}` only.

## Staff directory

`POST /api/v1/directory/search` requires a family session. Body: `{category:"",city:"",locality:"",days:[],periods:[],offset:0}`; every filter is optional. `city` is a city ID (see below). With a city alone, every profile in that city matches; with a locality too, only profiles that list it among their served localities match. Older clients may send one area string in `locality` (for example `"Baner, Pune"`); a recognised city is split out of it. Profiles whose city is still unknown match on their area text as before. Returns `{professionals,total,offset,hasMore}` with up to 12 profiles in a stable ID order. Invalid categories or offsets are rejected.

Only internally reviewed, visible profiles with explicit directory consent appear. Returned fields are limited to ID, name, service category, city, locality (served localities joined), localities, experience, skills, stated availability text, days and periods. Contact details, charges, consent timestamps and account credentials are excluded. Profiles are not available booking slots or confirmed employees.

`POST /api/v1/profile` accepts `directoryConsent:true` to opt in; omission or false withdraws it. Existing profiles default to no directory consent. Saving a profile requires renewed internal review before listing.

### Asking for a professional

`POST /api/v1/requirements` accepts an optional `professional`: the `id` of a directory profile. It returns 409, saves nothing and explains what to change unless that person is listed, offers the requested service, serves the area and has overlapping weekly availability. People who are not listed all get the same answer, whatever the reason. Asking does not introduce anyone or reserve a time: an administrator still makes the introduction, and both sides still decide.

- Families see `requested_professional_id` and `requested_name` on their own requests.
- `POST /api/v1/admin/queue` and `/admin/matches` return `requested_name` and `matching.requested`: `available` (listed first in `candidates`), `introduced` (already introduced for this request), `unavailable`, or `null` when nobody was asked for.
- Introductions carry `asked_for` (1 or 0). Other professionals are not told that a family asked for someone else.
- Deleting a professional's account removes them from requests that asked for them.

## Account settings endpoints

These endpoints require a cookie or bearer session and accept POST JSON:

- `/api/v1/account/name`: `{name}` updates the signed-in user's display name (1–80 trimmed characters). Email and role cannot be changed here.
- `/api/v1/account/password`: `{currentPassword,newPassword}` verifies the current password and sets a different password of 12–128 characters. Other web and mobile sessions are revoked; the current session keeps its original expiry.
- `/api/v1/account/revoke-sessions`: `{}` revokes all other sessions while keeping the current session.
- `GET /api/v1/account/sessions` lists the account's active sessions: `{sessions:[{id, device, client, created_at, last_seen_at, expires, current}]}`. `device` is a coarse label such as "Chrome on Android" (the raw user agent is not stored), `client` is `web` or `mobile`, and times are milliseconds since the epoch. Sessions created before migration 6 have no details.
- `/api/v1/account/sessions/revoke`: `{id}` signs out one other session. Use `/api/v1/logout` for the current one.
- `GET /api/v1/notifications` returns up to 30 in-app notifications, newest first, and the account-wide unread count: `{notifications:[{id, kind, subject, message, created_at, read_at}], unread}`. `subject` is the request, visit or introduction id the notification refers to, and times are milliseconds since the epoch. When more updates exist, pass the optional response field `nextBefore` as `?before=<nextBefore>` to fetch the next page. The boundary is exclusive.
- `/api/v1/notifications/read`: `{id}` marks one notification read, `{}` marks all of them read. Returns `{ok, unread}`.
- `/api/v1/account/delete`: `{password, confirm:'DELETE'}` anonymises a family or professional account (not admins): sign-in, contact details, profile, sessions, codes and notifications are removed; requests and introductions stay with the name replaced, and unfinished ones are closed.
- `/api/v1/account/email-notifications`: `{enabled:true|false}` turns email copies of notifications on or off. Turning them off also cancels any still waiting to be sent. `GET /api/v1/session` returns the current setting as `user.email_notifications` (1 or 0). Emails only go to verified addresses.
- `/api/v1/account/phone`: `{phone}` saves a mobile number, or removes it when empty. Ten digits are taken as Indian; others need a country code. `GET /api/v1/session` returns `user.phone`. `/requirements` and `/profile` accept an optional `phone` too, which the founder can make required (the `booking` setting).
- `/api/v1/account/email/add`: `{email, password}` for an account that joined with a link (`user.link_only` is 1 and `user.email` is empty).
- `/api/v1/account/language`: `{language:'en'|'hi'}` sets the language for emails and notifications. Families and professionals only. `GET /api/v1/session` returns it as `user.language`, or `null` until one is chosen. API responses stay in English: the website translates them with `public/translate.js`, which native clients can reuse.
- `/api/v1/account/email/send-code`: `{}` emails a 6-digit verification code. Returns 409 if the email is already verified and 429 within 60 seconds of the previous code.
- `/api/v1/account/email/verify`: `{code}` marks the email verified. `GET /api/v1/session` returns `user.email_verified` (`0` or `1`).

Changes are recorded in the audit log without password or token contents. Password changes use the authentication attempt limit and reject concurrent stale updates.

## Password recovery

These endpoints need no session and use the authentication attempt limit:

- `/api/v1/password/forgot`: `{email}` always returns `{ok:true}`, whether or not an account exists. If it does, a 6-digit code is emailed, at most once per 60 seconds.
- `/api/v1/password/reset`: `{email,code,newPassword}` sets a new password of 12–128 characters, signs out every web and mobile session and marks the email verified. The client signs in again afterwards.

Codes expire after 15 minutes, work once, are stored only as hashes, and stop working after 5 wrong guesses. Requesting a new code replaces the previous one. Reset and verification codes are separate.

Set RESEND_API_KEY on the server to use Resend for both code flows. DELIVERY_PROVIDER=resend requires the key at startup. The local stub is disabled on Railway, with secure cookies or in production. The reset request always returns the same acknowledgement, even if delivery fails.

## Founding 100

`POST /api/v1/founding/visit` accepts `{token}` anonymously and returns invitation recognition, preview status and published benefits. It records an open without activating membership. Invalid and disabled tokens return the same 404 response.

Admin-only POST endpoints: `admin/founding/create` creates a stable batch capped at 100; `admin/founding/list` lists private campaign records and links; `admin/founding/export` additionally includes each QR as SVG; `admin/founding/update` accepts `{id,reference,enabled}` for anonymous household references and reversible invitation disabling. Contacts and communication consents remain in the survey system; none are collected by the anonymous QR pages.

A signed-in family posts `{mobile,locality,token,coupon}` to `/api/v1/founding/claim`. For first enrollment, the invitation must be enabled and unclaimed. The printed single-use code must match that invitation. The mobile number must be ten digits starting with 6–9 and remains unverified. The server returns `{membership,name}` with the reserved ID from GS-001 through GS-100. Repeat claims by the same account return its existing membership. Use `POST /api/v1/founding/membership` to retrieve it.

New families can post the same fields plus `{name,email,password,role:"family"}` to `/api/v1/founding/register` to create their account and enroll in a single transaction.

Admin operations under `/api/v1/admin/founding/` accept POST requests. Use `summary` for campaign counts and enrollment records. Both `reset-coupon` and `release` accept `{id}` and rotate the invitation code. Only `release` removes the membership and frees the reserved slot. Invitation codes do not grant a payment discount.

`POST /api/v1/admin/founding/add` holds a place for a family without an account: `{id, name, mobile, email, locality, address, agreed:true}`, with a mobile number or an email. `id` is the number on their printed card. They can claim it later with that card, if the mobile number or the account's email matches. Releasing a place that was only added by hand keeps its code.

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

## M2 cities, localities and availability

- City IDs: `delhi-ncr`, `mumbai`, `bengaluru`, `hyderabad`, `chennai`, `kolkata`, `pune` (shared list in `public/areas.js`). The list is a matching vocabulary, not a statement of staffed coverage.
- Localities compare by key: case, spacing and punctuation are ignored (`Sector-56` equals `sector 56`); there are no partial matches. PIN codes are localities too.
- Availability uses `days` (`mon` to `sun`) and `periods` (`morning` 6 am–12 pm, `afternoon` 12–5 pm, `evening` 5–9 pm, `night` 9 pm–6 am). Send both or neither. Two sides overlap when they share at least one day and one time of day. Unstated availability never excludes a match. Free-text `schedule` and `availability` remain as notes.
- `POST /api/v1/requirements` accepts `city`, `locality`, `days` and `periods`. Without `city`, a recognised city is split out of `locality`.
- `POST /api/v1/profile` accepts `city`, `localities` (array or comma-separated string, 1–10), `days` and `periods`. Older clients may still send one `locality` string. The `locality` field returned for a profile is the served localities joined with commas.
- `POST /api/v1/localities` with `{city}` requires a session and returns `{localities}` served by reviewed, open profiles in that city, for consistent spelling.
- Dashboards return `city`, `days` and `periods` on requests and introductions, and `localities` on profiles.
- `POST /api/v1/admin/introduce` requires the same service, a matching area and overlapping availability.
- Migration: on first start, existing requests and profiles whose area text names a known city, suburb or PIN prefix (for example `Sector 56, Gurugram`) get that city and their remaining localities. Others stay unstructured and keep the old text matching. Availability stays unstated until the owner edits the record.

`POST /api/v1/admin/matches` accepts a request `id` and `offset`. The queue and this endpoint return up to 25 eligible candidates per request with `matching.offset` and `matching.moreMatches`.

## Administrator activity history

`POST /api/v1/admin/activity` requires an administrator session. Send `{}` for the latest page or `{ "before": 123 }` for events with IDs below the previous page's `nextBefore`. The response contains `activity`, `hasMore` and `nextBefore`. Pages contain up to 50 events in descending ID order. New events do not shift older pages. An empty page returns `nextBefore: null`.

Dashboard responses include `activityHasMore` alongside the latest 50 activity records. Activity records include their event `id`.

## Pilot visit scheduling

All paths use the existing session and /api/v1 prefix. GET /dashboard includes `visits` with id, enquiry_id, request_id, category, locality, professional_name, series_id (null for one-time visits), starts_at and ends_at (epoch milliseconds), and status. Each party sees their own visits. Administrators see the combined schedule. Future offers and confirmed visits are followed by up to ten recent closed records. Expired offers disappear.

- POST /visits/offer accepts `{enquiry,start,duration_minutes}` from the connected professional. Start uses Indian local time in YYYY-MM-DDTHH:mm format. Length is 1–1440 minutes and must match any specified request duration. Up to five future offers per introduction reserve the professional's time. Adjacent times are allowed. The full interval must fit both structured schedules when specified.
- POST /visits/confirm accepts `{id}` from the family. To move an upcoming visit, include `replace` with the existing visit ID for that introduction. The change is atomic. A family cannot confirm overlapping visits.
- POST /visits/cancel accepts `{id,status}` from either party before the start. Supply the expected status, offered or confirmed. A cancelled time cannot be reactivated.
- POST /visits/complete accepts `{id}` from the professional after a confirmed visit ends.

Changes return `{ok:true}`. Refresh the dashboard on a conflict (409). Times are pilot appointments only. No payments, fees or subscription entitlements are created.

### Weekly visits

- Offer an optional `weeks` of 1–12 (default 1). The server reserves every date at the same IST time or rolls back the entire offer. Each series uses one of five offer slots and expires at the first start time.
- Group proposed rows by `series_id`. To accept, pass the first visit ID and the exact numeric `weeks` count. All dates are confirmed together. A weekly offer adds dates without replacing existing bookings. To move one confirmed date, confirm a one-time offer with `replace` set to the specific visit ID.
- Cancel one confirmed visit with the normal cancellation body. For this and all later confirmed dates in the series, add `scope:"remaining"` and `ids` containing the affected numeric visit IDs in chronological order. A proposed series must be declined or withdrawn as a whole using the first ID and all IDs. A stale list returns 409.

Professional time off uses POST `/time-off/preview`, `/time-off/save` and `/time-off/withdraw`. Start and end use India local time (`YYYY-MM-DDTHH:mm`). Preview returns confirmed and offered visit arrays. Save requires their exact ordered ID arrays as `confirmed` and `offered`; review again after a 409. Saving withdraws an entire unanswered weekly offer when any date overlaps. Confirmed visits remain confirmed with `time_off_conflict=1` and require follow-up. New offers and confirmations cannot overlap active time off. Withdrawal clears applicable flags without restoring cancelled offers. Professional and admin dashboards include `timeOff`; families see only conflicts on their own visits.

Families can POST `/visits/request-reschedule` with a visit `id`. Only an owned, confirmed visit that has not started is eligible. Repeated requests are idempotent and do not resend notifications. The schedule exposes `reschedule_requested=1` on the original visit. The professional and admins are notified. The reservation remains until the family accepts an alternative offer using `replace` or cancels. The new confirmed visit has no pending request.

Single-visit replacements use `/replacements/request` (family, original visit ID), `/candidates` and `/propose` (admin), `/respond` (proposed professional, `decision: accept|decline`), `/confirm` (family), and `/withdraw` (family or admin). All paths after request take the replacement record ID. Propose also takes `professional`. Dashboards expose scoped `replacements`. Candidates returns up to 50 reviewed, visible, matching profiles with no overlapping active offer, confirmed visit or time off. Candidate availability and ownership are rechecked server-side. Proposals do not reserve time. Family confirmation rechecks professional and household availability inside the transaction, marks the original visit moved, creates a separate connected request/introduction and confirmed visit, and links it through `new_visit_id`. Other weekly dates keep their original professional. Declining returns the request to the admin queue; withdrawal preserves the original booking. Cancelled, moved or started original visits cannot transfer, and their pending replacements disappear from active lists. The replacement record preserves the original-to-new visit link for audit.

Visit attendance is self-reported. POST `/visits/check-in` lets the assigned professional record server time once during the scheduled interval, provided there is no active time-off conflict. `/visits/complete` continues to require the scheduled end to have passed and now records `completed_at`; a missing check-in remains null. POST `/visits/confirm-attendance` lets the owning family confirm a completed visit once. Dashboard visits expose `checked_in_at`, `completed_at`, and `family_confirmed_at` as epoch milliseconds or null. These records do not verify physical attendance or determine payment.

The existing 30-second notification worker queues one reminder per confirmed visit in the next 24 hours, using a persisted `reminded_at` marker. Both family and professional receive an in-app update; email respects verification and opt-in settings. Weekly dates are handled individually. Cancelled, moved, started, deleted-account and time-off-conflicting visits are skipped. A restored future visit can qualify on a later poll. Email delivery rechecks that the visit is still confirmed, future and free of time-off conflicts, including on retries. Reminder creation and both notifications commit atomically. There is no SMS or mobile push reminder.

Private support uses POST `/support/create`, `/support/list` and `/support/reply`. Families and professionals can create a `general`, `visit` or `attendance` request with `message` (1–2000 trimmed characters) and optional `visit` ID. Visit and attendance topics require an owned visit; attendance requires a confirmed/completed visit whose scheduled start has passed. One open request per reporter/topic/visit is allowed, with up to 20 open requests per reporter. Reports never alter visit status or attendance timestamps.

Only the reporter and administrators can read a thread or reply. The other participant in a visit cannot read the report. List defaults to `filter: open`, also accepts `resolved` or `all`, and returns 20 newest records, message history and `nextBefore`; pass that cursor as `before` for older requests. Replies require `id`, current `version`, `message` and `status`. Admins can keep open or resolve with a response. Reporters can reply or reopen using `status: open`. Stale versions return 409 without overwriting replies. Notifications contain only a generic update, never report text. Account deletion removes message text from the reporter's threads and from messages authored by that account, and closes their requests. Structural audit history remains. Resolution is a support status, not an attendance correction, refund, or liability decision.

## Professional checks

`POST /api/v1/admin/check` (administrators) records one check: `{id, kind:'identity'|'address'|'references'|'police', outcome:'passed'|'problem', method, issued}`. `method` must be one listed in `public/checks.js`. `issued` (YYYY-MM-DD) is required for a passed police check, which expires 365 days later. `POST /api/v1/admin/review` with `approved:true` and `POST /api/v1/admin/connect` return 409 until every check is passed and current. Directory profiles, and family enquiries from `accepted` onwards, carry `checks:[{kind, checked_at}]`.

## Administrator accounts

- `POST /api/v1/admin/team/invite` with `{email}` returns a link that works once and expires after 48 hours. The colleague opens it and `POST /api/v1/team/join` creates the account. Only a hash of the link is stored.
- `POST /api/v1/admin/team/remove` signs a colleague out and frees their address. Their name stays in the activity history. Nobody can remove themselves.
- `POST /api/v1/account/sign-in-code` with `{enabled, password}` turns on an emailed code for administrators with a verified email, and returns eight single-use recovery codes. `POST /api/v1/login` then answers `{codeRequired:true, challenge, delivered}` without signing in, and `POST /api/v1/login/code` with `{challenge, code}` finishes. A code allows five wrong guesses. Recovery codes keep working if email fails. A colleague can turn the code off with `POST /api/v1/admin/team/reset-code`.

## Business settings, policies, areas and plans

Everything here starts empty or on its safest choice. Until an administrator fills something in, the public site and existing journeys do not change.

- `POST /api/v1/admin/settings` reads and `/admin/settings/save` writes one group at a time: `business` (name, address, contact, complaints and registration details), `payments` (UPI ID and instructions), `booking` and `retention`.
- `POST /api/v1/admin/policies` lists drafts of the privacy notice, terms, cancellation rules and complaints process. `gaps` names what is missing. `/admin/policies/publish` refuses while anything is missing, fills in the business details and freezes the text. Published versions are kept, with how many people accepted each.
- `GET /api/v1/session` returns `policies`, the current terms and privacy notice. Send their ids as `policies` when registering, or to `POST /api/v1/policies/accept` later. Dashboards return the ones a person has not accepted.
- `POST /api/v1/admin/areas/open` limits where a service is offered. Everywhere is open until an area is listed or closed. After that only listed areas are open, so an empty list means closed. `POST /api/v1/admin/areas/limit` with `{limited:false}` opens everywhere again. A request from elsewhere returns 409 with `code:"not_open"`, and `POST /api/v1/waiting-list/join` adds the family to the waiting list. Opening an area tells the families waiting for it.
- `POST /api/v1/admin/plans/save` and `/admin/plans/status` manage plans. Only published plans are public. `POST /api/v1/requirements` accepts an optional `plan`.
- Plans and agreements have `months`, or null. With `period:"month"` and `months` from 2 to 12, the price covers all those months, is charged once on the first day and doesn't renew. The agreement stays active after them until the team or the family ends it. Requests carry `plan_months` beside `plan_price_paise`.
- Plans have an optional `kind`, such as "Everyday help", with `kind_hi` for Hindi. When a service has published plans of more than one kind, the site asks for the kind first.

## Agreements, payments and receipts

- Amounts are stored as whole paise and accepted as rupees with up to two decimal places.
- `POST /api/v1/admin/agreements/offer` copies the terms into an agreement for a connected family and professional. It is `offered` until the family answers with `POST /api/v1/agreements/answer`, then `active`, and `ended` once a last day is set. A plan can change later without changing the agreement.
- Families see the price, the professional sees only what they are paid, and administrators see both.
- An agreement with `months` is a package: one price, charged once. It needs `monthly_price`, which the family sees before it accepts and pays by if it stops early. Its last day is set when it is accepted, its regular visits stop there, and the server ends it the day after.
- `totals` is worked out the same way everywhere, by `public/agreement-terms.js`: a weekly or monthly price is charged from the first day of each period, and a price per visit once the visit is marked complete. There is no part-period charge. `charged` is the price so far, `taken_off` what refunds took off it, `due` the difference, and `balance` what is left to pay. `received`, `refunded` and `extra` are the money that moved.
- A refund (`kind: refund`) on an active agreement needs `refund_for`: `visits` for visits the family doesn’t pay for, which lowers the charge, or `ahead` for money paid early or by mistake, which doesn’t. After a last day is set, what was paid ahead goes back first and the rest lowers the charge. `extra` is the part of `amount` that is on top of what they paid, such as the 50% for a late cancellation.
- `POST /api/v1/admin/charges/reduce` takes an amount off the charge when no money goes back, with a reason the family sees. `POST /api/v1/admin/charges/restore` cancels one. Agreements return them as `reductions`.
- `POST /api/v1/admin/payments/record` records money that has already moved. `POST /api/v1/payments/tell` lets a family report a payment, which counts once an administrator confirms it. Each recorded payment or refund gets a receipt number such as `GS/26-27/0001`, restarting on 1 April. Entries are never edited or deleted: `/admin/payments/void` marks a mistake as cancelled, with a reason the family can see, and keeps its number.
- Online payment is off. `PAYMENT_PROVIDER` selects an adapter in `src/business/online-payments.mjs`; only a test one exists and it refuses to run on the live site. A payment counts only when the provider's signed message arrives at `POST /api/v1/payments/webhook`, once per message and order.

## Open times and direct requests

- `POST /api/v1/directory/search` accepts `days` or `periods` alone. Profiles return `shares_openings`.
- `POST /api/v1/profile/openings` with `{enabled}` lets a professional share their open times. It is off until they turn it on, needs directory consent, and does not send the profile back for review.
- `POST /api/v1/directory/openings` with `{id, duration_minutes, from}` returns hourly start times for the next 14 days, at least 24 hours ahead. It leaves out visits, live offers and time off without saying that anything was left out.
- `POST /api/v1/requirements` accepts `start` with `professional` and `duration_minutes`. The time is checked again when the request is sent. It becomes a confirmed visit when that professional and the family are connected, if it is still free. If the team introduces somebody else, the time does not carry over.
- The `booking` setting `review` starts as true: the team introduces every request. When false, a request that names a professional reaches them at once (`direct:1` on the introduction), and accepting connects them, provided their checks are complete. Requests that name nobody always come to the team.

## Safety, visit records, reports and personal data

- `POST /api/v1/safety/report` is for families and professionals, up to five a day. The reporter sees the status and shared notes. Private notes and the decision never leave the team, and nothing tells the other person. An urgent report also emails `ALERT_EMAIL`, without its contents.
- `POST /api/v1/admin/attendance/correct` changes what a visit's record says, once the visit was due to start. The record before and after is kept, and both sides see the reason. This changes what is owed when the price is per visit.
- `POST /api/v1/admin/reports/export` returns `{filename, content}` as CSV. Cells that begin like a formula are marked as text. Months and dates are in India. `POST /api/v1/admin/statements` and `/statements/mine` list a professional's completed visits with the pay agreed for them. They are records of work, not payslips.
- `GET /api/v1/account/export` returns everything held about the signed-in person. Dashboards return every open request and the newest 20 closed ones: `POST /api/v1/requests/older` loads the rest.
- `POST /api/v1/admin/retention` previews what the `retention` periods would clear, and `/admin/retention/clear` clears it if the numbers still match. Only what people wrote in old requests and support messages is removed.
- `POST /api/v1/admin/checklist` says what is ready for opening. It reports whether a value is set, never the value.

## Notifications, reminders and staying signed in

- `GET /api/v1/push/key` returns the site's public key. `POST /api/v1/push/on` saves the browser's subscription (`endpoint`, `keys`), and is called again on each visit to confirm it. `/push/off` and `/push/test` take the `endpoint`. Only the push services of Chrome, Firefox, Safari and Edge are ever contacted. A person can have ten devices.
- Each update makes one copy for each device. It is skipped if the update was read elsewhere first, tried again if the push service is unavailable, and the device is forgotten once its service says it is gone. The payload is `{title, body, url, tag}`.
- A device belongs to whoever is signed in on it. Ending a session early removes it. A session that runs out does not, so people still hear from us, and a device not seen for 60 days is dropped.
- `src/nudges.mjs` sends reminders as ordinary updates, once each.
- `GET /api/v1/session` renews a family's or professional's cookie session when it is used, up to 90 days from sign-in. Bearer tokens and administrator sessions are not renewed.

## Addresses for visits, and links for people without an email

- `POST /api/v1/visits/place` (family): `{request, address, directions, sharePhone}` for a connected request. `/visits/place/remove` takes it away.
- `GET /api/v1/dashboard` adds `place` to a confirmed visit until a day after it should have ended. A professional gets `address`, `directions`, `family_name` and, if shared, `family_phone`, or `null` when the family has not added one. A family gets its own entry back and `professional_phone` if the professional shows it. `lastPlace` is the address the family used last.
- `POST /api/v1/profile/phone` (professional): `{enabled}` shows or hides their number for booked visits. It never affects approval.
- `POST /api/v1/admin/people`, `/admin/people/invite`, `/admin/people/sign-in-link` and `/admin/people/revoke` (administrators) manage links. A link is returned once and only its hash is stored. Sign-in links exist only for accounts without an email.
- `POST /api/v1/people/open`, `/people/join` and `/people/sign-in` use a link's `token`, which travels after `#` so it never reaches server logs. Joining needs `consent:true`.

## Regular visits

- `POST /api/v1/routines/offer` (professional, or an administrator with `agreed:true`): `{enquiry, days:['mon',…], time:'18:00', duration_minutes, starts_on:'2027-01-04', replaces}`. Times are in India. `replaces` is the id of a current timetable for the same introduction.
- `POST /api/v1/routines/answer` (family): `{id, answer:'accept'|'decline'}`. Accepting returns `booked`, the number of visits booked for the next four weeks.
- `POST /api/v1/routines/withdraw` (professional or administrator) and `POST /api/v1/routines/end` (either side or an administrator): `{id}` and `{id, ends_on}`.
- `GET /api/v1/dashboard` returns `routines` for families and professionals: `{id, enquiry_id, request_id, category, locality, professional_name, days, start_minute, duration_minutes, starts_on, ends_on, status, replaces, first_date, missing, notice_days}`. `missing` lists the days booked so far that have no visit. Visits carry `routine_id`.
- `POST /api/v1/visits/complete` and `/visits/confirm-attendance` accept `{ids:[…]}` for up to 60 visits. All of them change, or none.
- `POST /api/v1/visits/confirm` accepts `extra:true` to add a visit when others are already booked.
- Administrators see the next 60 regular visits in the dashboard, every other booking, and any that need attention.

## Money

- Agreements in `GET /api/v1/dashboard` carry `owed_since` when something is owed, or `next_due` when the next week or month will be.
- `POST /api/v1/payments/upi` (family): `{agreement}` returns a `upi://pay` link and the same link as a QR image, for what is left after payments the family has already reported. It records nothing. Use `/payments/tell` once they have paid.
- `POST /api/v1/admin/money` (administrators): `{month}` returns `families` who owe, `professionals` with work or payments in that month, and the `reminders` setting. `/admin/money/remind` sends `{agreement}` a reminder, at most once a day.
- `POST /api/v1/admin/payouts/record` and `/admin/payouts/void` keep a record of payments to professionals. `/statements/mine` includes `payouts`, `paid` and `total`.
- `POST /api/v1/admin/agreements/end` accepts `stopVisits:true` to set the same last day on the pair's regular visits.

## Feedback

- `POST /api/v1/feedback/give` (family): `{enquiry, score:'good'|'mixed'|'bad', comment}`, for a pair listed in `feedbackDue` on the dashboard. At most once in 30 days for each pair.
- `POST /api/v1/admin/feedback` (administrators): `{filter:'open'|'all', before}`. `/admin/feedback/done` takes `{id, outcome}`.

## Sending something twice

- `/requirements`, `/payments/tell`, `/admin/payments/record` and `/admin/payouts/record` accept `attempt`: 16 to 64 letters, digits or dashes, new for each thing to save. When no answer came back, send the same body with the same `attempt`. If it was already saved, the answer is the same as the first time and nothing is saved again. A different body with that `attempt` gets 409. For `/requirements` it is optional and kept for seven days. For the three payment routes it is **required** and kept with the payment for good. If that payment was cancelled since, the answer is 409 and nothing is recorded.
- These also answer 409 with `code:"repeat"` when something looks like a second copy: the same subscription while the first is being arranged, or the same amount of cash on the same day (or entered as "today" within six hours, on either side of midnight in India). For payments the answer has `like`: `{amount_paise, paid_on, entered_at, receipt_number, status, by, by_family}`. `by` is empty for families. Ask the person, then send `again:true`. `/admin/payments/confirm` does this for cash too.

## Messages from the Help page

- `POST /api/v1/contact/send` (no account needed): `{name, contact, message}`. `contact` is an email or a mobile number. At most five a minute from one address.
- `POST /api/v1/admin/contact` (administrators): `{filter:'open'|'all', before}`. `/admin/contact/done` and `/admin/contact/delete` take `{id}`.

## Household surveys

- `POST /api/v1/survey/send` (no account needed): `{survey, attempt, visit, place, language, answers, details}`. `survey` is 1 (the default) or 2, as listed in `public/surveys.js`. The questions are in `public/survey-questions.js` and `public/survey-second.js`. Each answer is an option's id, or a list of them where `many` is set. `answers.city` is where they live. `notes` holds what someone wrote under a question, by the question's id, up to 300 letters each, or 1,000 for a question answered only in words. `details` is left out unless the person agrees to be contacted: `{name, home, phone, email, agreed:true}`, where `phone` and `email` may be empty. Sending the same `attempt` again saves nothing. At most 40 a minute from one address.
- `POST /api/v1/admin/survey` (administrators): `{filter, before}` returns one survey's answers (`filter` is 1 or 2, and 1 if left out), newest first, with `total`, `cities` (homes in each), `details` (how many left theirs) and `support` counts. `/admin/survey/download` takes the same `filter` and returns a spreadsheet and `/admin/survey/delete` takes `{id}`.

## Cover

- `POST /api/v1/admin/cover` (administrators) returns `places`: `{category, city, locality, people, families, open, waiting, free, booked, alone, short}`. `free` has 28 counts, Monday morning first, four parts to a day. `booked` and `alone` are positions in it.

## Duties in a request

- `/requirements` accepts `detailsShown:true` when the form has told the family that a professional reads `details` before accepting. Professionals then get `details` with the introduction and with a replacement visit. Without it they get an empty string and `details_private:1`.

## Backups kept elsewhere

Administrators only.

- `POST /api/v1/admin/copies` returns `last` (when one was last downloaded) and `here` (those on the server).
- `POST /api/v1/admin/copies/make` takes `passphrase`, `again` and the account `password`, and returns an encrypted file, not JSON. Sessions, codes and devices are left out.
- `POST /api/v1/admin/copies/return` takes `application/octet-stream`: four bytes with the length of the JSON (big-endian), the JSON `{password, passphrase, keep}`, then the file. It checks the file. With `keep:true` it also stores it for `RESTORE_BACKUP`. It never replaces live data itself.

## Google, Apple and mobile number sign-in

`GET /session` returns `signIn: {google, apple, phone}`, true for each that is set up.

1. `POST /sign-in/start` returns `url`. Send the browser there. It comes back to `/#sign-in=` and one of `done`, `finish`, `connected`, `exists`, `taken`, `other`, `team`, `cancelled`, `expired` or `failed`.
2. Or `POST /phone/code`, then `POST /phone/sign-in` with the code. `finish:true` means someone new.
3. For someone new, `POST /sign-in/pending` says who they are and `POST /sign-in/finish` creates the account. Both need the cookie set in step 1 or 2, so these are for browsers.

`GET /account/sign-in`, `/account/sign-in/remove`, `/account/phone/send-code` and `/account/phone/confirm` manage them. Adding one needs the account password if there is one.

## Subscriptions

- `POST /api/v1/requirements` with a published `plan` starts a subscription. The plan sets `budget` (whole rupees), `budget_unit` and `duration_minutes`; a different length is refused if the plan sets one. The exact price comes back as `plan_price_paise`, with the plan's terms as they were that day. Send `plan_revision` from `GET /api/v1/catalog` with every `plan`: if it is missing or the plan has changed, the answer is 409 with `code:"plan_changed"`. A first visit (`start`) can't be before `start_on`. `start_on` (YYYY-MM-DD, today or later in India) is optional. The website always sends a plan; `budget` is still required without one.
- Professionals get `budget:null` for a subscription, because a plan's price is between the family and the business.
- `POST /api/v1/agreements/cancel` (family): `{id, revision}` for an active agreement. The last day is today plus `notice_days`, and regular visits stop after it. One-off visits stay booked. Regular visits that a stand-in took over stop too. Before `starts_on` it stops at once instead: `ends_on` is today, nothing is owed and every booked visit is cancelled, including any with a stand-in.
- `POST /api/v1/waiting-list/join` also accepts an open area while its service has no published plan. Families are told once both are in place.

## Sharing a subscription between two people

- `POST /api/v1/admin/relief/ask` (administrators): `{enquiry, professional, pay, pay_unit:'visit'|'hour'}`. `enquiry` is the connected introduction to share. Pay is optional. The answers use `/enquiries/respond`, `/family/respond` and `/admin/connect` like any introduction, and the request stays `connected` throughout. `/admin/relief/withdraw` takes the new introduction's `id` until it is connected.
- Introductions have `relief_for`, the id of the main one, or null. The professional also gets `relief_pay_paise` and `relief_pay_unit`, and `days_taken`, the days others have, as a mask with Monday first. Families never get the pay.
- Connected items in the `introductions` queue have `relief: {people, candidates}`.

## Founding 100 discount and Hindi

- `/admin/settings/save` with `{key:'founding', discount}` sets a percentage from 0 (off) to 50. `GET /api/v1/dashboard` gives a family its `foundingDiscount`.
- `/admin/agreements/offer` takes `discount:true` with `discount_percent`, the figure from `ready[].discount`. `price` is the full price. If the figure is out of date the answer is 409. Agreements have `full_price_paise` and `discount_percent`, or null.
- Plans take `name_hi`, `summary_hi` and `includes_hi`. `GET /api/v1/catalog` uses them when the `lang=hi` cookie is set.
- `/admin/policies/save` with `language:'hi'` saves the Hindi beside an existing English draft. That path takes up to 64 KB from an administrator.
