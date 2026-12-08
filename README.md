# GharSahyogi

A private web pilot for arranging babysitting, nanny services, cooking and non-medical elderly care. Families submit requests, professionals register and provide profile details, and an administrator reviews profiles and facilitates introductions.

## Run locally

Use Node.js 24 or newer. No dependency installation is required.

1. Copy `.env.example` to `.env`.
2. Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` with a password of at least 12 characters before starting. This creates the initial administrator if the database has none.
3. Run `npm start` and open http://127.0.0.1:3000.

Family and professional accounts are created via the website. Data persists in `data/pilot.sqlite`. Keep the database and `.env` out of source control.

## Try an introduction

1. Register a professional, enter a city and locality, choose a service and consent to introduction review.
2. Register a family in a separate browser session. Submit a request using the same service and locality text.
3. Sign in as the administrator. Approve the profile and request an introduction from the family request.
4. Sign in as the professional and accept or decline. After acceptance, an administrator can use the contact details in the admin dashboard to coordinate the introduction offline and mark it connected.

Profile approval confirms internal review only. No identity or background check is implied. Showing all four services and accepting private test requests does not establish pilot coverage in any locality. The initial match filter uses service and exact case-insensitive locality text. Admins review schedule, skills and charges manually.

## App integration

The browser uses the JSON API in `server.mjs`. Key endpoints include `GET /api/session`, `GET /api/dashboard`, and POST routes for registration, login, requirements, professional profiles, introductions and acceptance. The initial authentication is a same-origin HTTP-only cookie. A future mobile client will need its own authenticated session flow. This version runs as a single Node process with SQLite. It is intended for local testing with synthetic records. Public operation requires a deployment environment, production authentication and operational trust and privacy processes.

Run `npm test` for the end-to-end API checks.
# CODE
