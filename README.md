# GharSahyogi

See [PRODUCT_PLAN.md](PRODUCT_PLAN.md) for the web, Android and iOS launch roadmap and [API.md](API.md) for the shared API and native session contract. The current deployment is for testing; launch development is in progress.

GharSahyogi is an early-stage family-support platform concept for babysitting, nanny services, cooking and non-medical elderly care. The current local demo supports consent-based professional profiles, family requests and team-reviewed manual introductions. A locality-level pilot is still being explored; no customer traction, completed placements or AI integration is established.

The product scope excludes maid and housekeeping services. Elderly care in this demo is non-medical. A professional can only be approved after the team records four checks (see Checks on professionals).

## Run locally

Use Node.js 24 or newer. The app uses the built-in Node.js SQLite module and the `qrcode` package for campaign QR artwork. Run `npm ci` to install dependencies before starting.

The [Founding 100 campaign guide](FOUNDING_100.md) covers the four-step invitation journey, member benefits, admin invitation tools and printable QR sheets.

1. Copy `.env.example` to `.env`.

   ```sh
   cp .env.example .env
   ```

2. To create the first administrator, uncomment and set `ADMIN_EMAIL` and `ADMIN_PASSWORD` in `.env`. Use a valid email and a password of at least 12 characters.
3. Start the app.

   ```sh
   npm start
   ```

4. Open [http://127.0.0.1:3000](http://127.0.0.1:3000).

The local database defaults to `data/pilot.sqlite`. Keep `.env` and the database out of source control. Use synthetic records while developing.

## Code layout

- `server.mjs` opens the database, builds the API and starts the HTTP server.
- `src/db.mjs` opens SQLite and applies pending migrations from `src/migrations.mjs`. The applied version is stored in `PRAGMA user_version`. Add a schema change as a new entry at the end of that list. Never edit or reorder a migration that has shipped.
- `src/api.mjs` authenticates the request and dispatches to the route modules in `src/routes/`. Each module returns `{ 'METHOD /api/path': handler }`, and `/api/v1/*` maps to the same handlers.
- `src/static.mjs` serves public pages and assets. `src/validation.mjs`, `src/auth.mjs` and `src/http.mjs` hold shared helpers.
- For password resets and email verification, verify gharsahyogi.in in Resend and set a sending-only `RESEND_API_KEY` in Railway service variables. This selects Resend automatically unless `DELIVERY_PROVIDER` is explicitly set. The default sender is `GharSahyogi <no-reply@gharsahyogi.in>`. Override it with `RESEND_FROM` on a verified domain. Redeploy and test both flows with a controlled account. Never commit a key. Local development without a key uses the console stub.
- `founding.mjs` keeps the Founding 100 campaign, including its own table, separate from the core routes.

## Deploy a demo on Railway

This app can run as a small single-instance demo. The SQLite database must live on a Railway volume so records survive redeploys.

1. Push the code to GitHub, create a Railway project from the `GharSahyogi/CODE` repository, and deploy the `main` branch. Use `npm start` as the start command.
2. Attach a volume to the app service at `/data`.
3. Set these service variables:

   ```text
   HOST=0.0.0.0
   DB_PATH=/data/pilot.sqlite
   COOKIE_SECURE=1
   ADMIN_EMAIL=your-admin-email
   ADMIN_PASSWORD=use-a-long-unique-password
   ```

   Leave `PORT` to Railway. Configure `/healthz` as the service health-check path. On Railway, sign-in rate limits use the visitor address from the edge's `X-Real-IP` header automatically. Behind any other reverse proxy that sets `X-Real-IP` or appends `X-Forwarded-For`, set `TRUST_PROXY=1`; never set it when clients connect directly.
4. Generate a public domain and verify that `/healthz` returns `{"status":"ok"}`. Test registration and the manual introduction workflow with synthetic data, then redeploy once to confirm the database persists.

Do not enter real family or professional records into a public demo. Email verification is available but optional. The app has no public access gate or safeguarding workflow yet. Private support messages exist, but no response time or escalation policy is defined. Back up the volume before using any non-disposable records.

## Checks on professionals

Before approving a professional, an administrator records four checks under Professionals: photo ID, home address, two references and police verification. The team carries the checks out; the site records the type of document, the date and who checked it. It never stores ID numbers or copies.

- Approval and connecting a family are both blocked until every check is passed and current.
- Police verification expires a year after its issue date. The Renewal due filter shows anything expiring within 30 days.
- Every hour and at startup, approved professionals with missing or expired checks are paused and told what is needed. Confirmed visits stay booked.
- Reporting a problem removes approval, withdraws open introductions and cancels upcoming visits.
- A professional who changes their account name must show their photo ID and police document again.

The list lives in `public/checks.js`. The public pages describe these checks as done before every introduction, so only record a check that was really carried out.

## Error alerts

Set `ALERT_EMAIL` to the address that should hear about problems. The server emails it when a request fails unexpectedly, a daily backup fails, update emails are given up, startup fails or the process crashes. The same problem is sent at most once an hour, with no more than ten alerts an hour in total. Alerts leave out request contents, and emails, tokens and long numbers are removed from the error text.

Alerts are sent by the app through Resend, so they cannot report that the whole site, its host or Resend is down. Point an external uptime monitor at `/healthz` for that.

## Backups

The server keeps verified copies of the database in `backups` beside it (`/data/backups` on Railway):

- `daily-…` once a day, keeping seven.
- `upgrade-…` before a release changes the database, keeping three. If this copy fails, startup stops and the data is left alone.

These copies are on the same volume as the database. Also turn on Railway's scheduled volume backups (service settings, Backups tab), and remember that deleting the volume deletes those too. Copies contain personal data and can include accounts that were deleted afterwards.

To restore:

1. Set `RESTORE_BACKUP` to a file name from the backups folder, or to `latest`, and redeploy. The names are in the deploy log.
2. Check the log for `Restored …`, then sign in and check recent records.
3. Remove the variable.

Everyone is signed out, unsent update emails are dropped, and anything saved after the copy was made is lost, so repeat any account deletions requested since then. The replaced database is kept as `replaced-….sqlite`; delete it once you no longer need it. The restore runs once per value. To repeat the same one, add a label, for example `latest@2`.

To roll back a release that changed the database, deploy the previous release with `RESTORE_BACKUP` set to the matching `upgrade-…` copy. The previous release must already include this backup feature; anything older cannot restore the copy or open the upgraded database.

## Try the manual introduction flow

1. Register a professional, create a profile, and consent to profile review.
2. In a separate browser session, register a family and submit a request with the same service and locality.
3. Sign in as the administrator, review the profile and request an introduction.
4. Sign in as the professional and accept or decline. If accepted, the family chooses whether to continue; the administrator can mark the introduction connected only after both sides agree.

The administrator dashboard lets the team search family requests by service, locality or family details, filter by workflow status, and review recent profile, request, review and introduction actions. The checks each professional must pass are recorded there too.

Run the existing workflow checks with `npm test`.

## Current product boundaries

- Matches require the same service and locality text, compared case-insensitively with repeated whitespace collapsed. No approximate or map-based location matching is used. The administrator reviews schedule, duties, skills and charges manually.
- Family requests capture days, hours and frequency, plus service-specific duties or preferences. Professionals describe their skills, duties, languages and availability.
- No clinical care, AI matching or production deployment are included.
- The first locality, first launch category, safeguarding process and pricing model remain open decisions.
- Do not present proposed pilot targets as completed outcomes.
