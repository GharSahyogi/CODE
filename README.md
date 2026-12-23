# GharSahyogi

See [PRODUCT_PLAN.md](PRODUCT_PLAN.md) for the web, Android and iOS launch roadmap and [API.md](API.md) for the shared API and native session contract. The current deployment is for testing; launch development is in progress.

GharSahyogi is an early-stage family-support platform concept for babysitting, nanny services, cooking and non-medical elderly care. The current local demo supports consent-based professional profiles, family requests and team-reviewed manual introductions. A locality-level pilot is still being explored; no customer traction, completed placements or AI integration is established.

The product scope excludes maid and housekeeping services. Elderly care in this demo is non-medical. Profile approval records internal review only. Identity and background checks are outside the current workflow.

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

## Try the manual introduction flow

1. Register a professional, create a profile, and consent to profile review.
2. In a separate browser session, register a family and submit a request with the same service and locality.
3. Sign in as the administrator, review the profile and request an introduction.
4. Sign in as the professional and accept or decline. If accepted, the family chooses whether to continue; the administrator can mark the introduction connected only after both sides agree.

The administrator dashboard lets the team search family requests by service, locality or family details, filter by workflow status, and review recent profile, request, review and introduction actions. Internal profile review is not identity verification or a background check.

Run the existing workflow checks with `npm test`.

## Current product boundaries

- Matches require the same service and locality text, compared case-insensitively with repeated whitespace collapsed. No approximate or map-based location matching is used. The administrator reviews schedule, duties, skills and charges manually.
- Family requests capture days, hours and frequency, plus service-specific duties or preferences. Professionals describe their skills, duties, languages and availability.
- No identity or background checks, clinical care, AI matching or production deployment are included.
- The first locality, first launch category, safeguarding process and pricing model remain open decisions.
- Do not present proposed pilot targets as completed outcomes.
