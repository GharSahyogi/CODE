# GharSahyogi

GharSahyogi is a private web pilot that helps families connect with household service professionals for babysitting, nanny services, cooking and non-medical elderly care.

## How the pilot works

- **Families** submit a request with a service, locality, schedule and budget.
- **Professionals** create a profile with their experience, skills, availability and charges. They can accept or decline introductions.
- **Administrators** review profiles, propose introductions and coordinate accepted introductions offline.

The pilot matches approved, available profiles by service and locality. Administrators review schedule, skills and charges manually. Profile approval records an internal review. Identity and background checks are outside the pilot workflow.

## Run the pilot locally

These steps apply once the pilot source files (`server.mjs`, `package.json`, `public/` and `.env.example`) are in your checkout. Use Node.js 24 or newer. The app uses Node.js and SQLite without external packages.

1. Copy the environment template.

   ```sh
   cp .env.example .env
   ```

2. To create the first administrator, uncomment and set `ADMIN_EMAIL` and `ADMIN_PASSWORD` in `.env`. Use a valid email and a password of at least 12 characters.
3. Start the server.

   ```sh
   npm start
   ```

4. Open [GharSahyogi on localhost](http://127.0.0.1:3000). Families and professionals can register on the site.

Use synthetic records when testing. The local database defaults to `data/pilot.sqlite`. Keep `.env` and the database out of version control.

## Test an introduction

1. Register a professional and save a profile with the service, locality, availability and consent to introductions.
2. In a separate browser session, register a family and submit a request with the same service and locality.
3. Sign in as the administrator, approve the profile and request an introduction.
4. Sign in as the professional and accept the introduction. The administrator can then coordinate it offline and mark it connected.

Run the automated pilot workflow test with `npm test`.
