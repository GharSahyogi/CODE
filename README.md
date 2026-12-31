# GharSahyogi

See [PRODUCT_PLAN.md](PRODUCT_PLAN.md) for the web, Android and iOS launch roadmap and [API.md](API.md) for the shared API and native session contract. The current deployment is for testing; launch development is in progress.

GharSahyogi is an early-stage family-support platform concept for babysitting, japa maid care, cooking and non-medical elderly care. The current local demo supports consent-based professional profiles, family requests and team-reviewed manual introductions. A locality-level pilot is still being explored; no customer traction, completed placements or AI integration is established.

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
- `src/static.mjs` serves public pages and assets, in the language chosen on the device. `src/validation.mjs`, `src/auth.mjs` and `src/http.mjs` hold shared helpers.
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

   Set `RAILWAY_DEPLOYMENT_DRAINING_SECONDS=10`, so that the old copy has time to finish before a new release takes over; otherwise Railway may report a crash. Leave `PORT` to Railway. Configure `/healthz` as the service health-check path. On Railway, sign-in rate limits use the visitor address from the edge's `X-Real-IP` header automatically. Behind any other reverse proxy that sets `X-Real-IP` or appends `X-Forwarded-For`, set `TRUST_PROXY=1`; never set it when clients connect directly.
4. Generate a public domain and verify that `/healthz` returns `{"status":"ok"}`. Test registration and the manual introduction workflow with synthetic data, then redeploy once to confirm the database persists.

Do not enter real family or professional records into a public demo. Email verification is available but optional. The app has no public access gate. Safety reports and support messages reach the team, but the site can't make sure someone answers them. Back up the volume before using any non-disposable records.

## Running the business

Sign in as an administrator and open **Launch checklist**. It shows what is ready, what is missing and where to fix it. Everything below starts empty or off, and nothing appears to the public until you fill it in.

**Before you open**

1. **Business details**: your legal name, address, contact details, who handles complaints, and how families pay you.
2. **Policies**: read and edit the four drafts, replace each `[Decide: …]`, have a lawyer review them, then publish. A published version can't be edited. Write a new one instead, and people are asked to accept it.
3. **Open areas**: list where each service is offered. Families elsewhere can join a waiting list. Closing the last area closes the service everywhere, until you open another or choose **Open everywhere**.
4. **Plans and prices**: write a plan, check it, then publish it to the service page.
5. **Team**: invite at least one other administrator, and turn on a sign-in code in Account.

**Each day**

- Look for the yellow or red buttons at the top of the dashboard: safety concerns and payments to check.
- **Requests**: introduce a professional. If the family asked for someone, they are already selected.
- **Agreements**: once a family and professional are connected, prepare an agreement and send it. Nothing is owed until the family accepts.
- **Payments**: when a family says they have paid, check your bank or UPI account, then confirm. The receipt appears for them at once. Recording a payment or refund never moves money.
- Turn on notifications on your own phone (Account), so you hear about requests, payments and urgent safety concerns at once.
- You are reminded once about a request with no introduction, a reported payment or a support message after a day, and an unanswered introduction after two. An urgent safety concern with no owner repeats every four hours, day and night.
- If the connection drops while you record a payment, press the button again: it won't be saved twice. You are asked before a second cash payment of the same amount on the same day is saved.
- A wrong payment entry is cancelled with a reason, not edited. Its receipt number stays in the records.

- **Help messages**: answer people who wrote from the Help page without an account. Reply by email or phone, then mark the message as answered.

**Each month**

- **Reports**: see the month in numbers, download spreadsheets for your accountant, and check each professional's statement.
- **Visit records**: settle visits that nobody marked complete, or that the two sides disagree about.

**When something goes wrong**

- **Safety**: urgent reports are also emailed to `ALERT_EMAIL`. Give each one an owner. Notes are private to the team unless you tick the box to share them. Record what you decided before closing it.
- To stop a professional working, remove their approval, or report a problem with a check, which also cancels their upcoming visits.

**Booking rules** (under Business details) decide whether your team reviews a request before a professional is asked. Leave it on unless you are sure.

Online payment is not available yet. It needs a payment provider, its business verification, and an adapter in `src/business/online-payments.mjs`.

## Money

Open **Money** to see who owes you, how much and since when, with the longest first and a number to call. The dashboard shows a yellow button when something is over a week late.

**Reminders to pay** are off until you choose them: on the day a payment is due, three days later and a week later. Each is sent once for each payment, between 8 am and 9 pm, and not while you are checking a payment the family told you about. You can also send one by hand, once a day. Your team always hears when something is a week late.

**Paying by UPI.** Add your UPI ID under Business details. A family then sees "Pay ₹9,000 by UPI" on their agreement, which opens their own UPI app with the amount filled in, or shows a code to scan. The note says `GharSahyogi` and the agreement number, so you can match it. The site never handles the money and can't see whether it arrived: the family tells you the transaction number, you check your account, then confirm. Try it with your own UPI ID and a small amount before you rely on it. Some UPI apps limit links to personal IDs, so a business UPI ID works best.

**Paying professionals.** Under Money, choose the month of work. Each person's pay is worked out from completed visits and the pay in their agreements. After you have paid them, record it. They are told, and see it on their monthly statement. A wrong entry is cancelled with a reason, not edited.

**When work stops.** Ending an agreement stops its regular visits on the same day, unless you untick the box. Stopping regular visits does not end the agreement, so its price carries on: your team is told, and the family sees a note.

## How families feel

The day after a first finished visit, and then about once a month, a family is asked "How is it going?" on their dashboard. Only your team reads the answer. It is not a review, and the professional never sees it. When the answer is not "Going well", your team is told and the dashboard shows who needs a call. Open **Feedback**, call them, and write down what was done.

## What professionals read before accepting

The area, days, hours, budget and the duties a family writes, including food allergies. The request form tells families this. Requests sent before 25 December 2026 keep their duties with your team, and the professional is told to ask you.

## Google, Apple and mobile number sign-in

Each one is off until its values are set as Railway service variables, and appears by itself after the next deploy. Keep the values in Railway only. Administrators always use their email, password and code.

| Way | What you need | Variables |
| --- | --- | --- |
| Google | A Google Cloud project with an OAuth consent screen, published, and an OAuth client of type Web application. Redirect address: `https://gharsahyogi.in/sign-in/google/return` | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` |
| Apple | A paid Apple Developer membership, an App ID, a Services ID for the website and a Sign in with Apple key. Return address: `https://gharsahyogi.in/sign-in/apple/return` | `APPLE_CLIENT_ID` (the Services ID), `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY` (the whole key file; line breaks may be written as `\n`) |
| Mobile number | An MSG91 account, and DLT registration of your business, sender name and message, which Indian rules require. Then an OTP template containing `##OTP##` | `MSG91_AUTH_KEY`, `MSG91_TEMPLATE_ID`. `SMS_DAILY_LIMIT` caps texts a day (200 unless set) |

- Google or Apple opens an existing account by itself only when that company runs the mailbox and the email was already confirmed here. Otherwise the person signs in with their password and adds it from **Account**.
- A mobile number signs someone in only after they enter a code sent to it. Numbers typed into a form or by the team don't count. Texts go to Indian numbers only, five a day each. A number not used here for 90 days is refused, because networks reuse numbers.
- Some people hide their email with Apple. To reach them, register your sending address with Apple's private email relay.

## Household survey

The QR code on the homepage opens `/survey`: a short introduction, the 15 questions of the printed household survey, then a page where people can leave their details. It works on their own phone, in English or Hindi, without an account. Open **Survey** to download the code for printing, read the answers and download them as a spreadsheet.

- **Where they live comes first.** Everyone can finish, wherever they live. **Survey** counts homes by city, and the spreadsheet has a column for it. The choices are in `public/survey-questions.js`.
- **Details are a choice.** Someone who wants to hear from you leaves a name and where they live, a mobile number and an email if they like, and ticks a box agreeing to it. Others send their answers without them. If someone asks you to remove their details, delete their answers.
- Every home uses the same code. It is separate from the Founding 100 invitations.
- `node scripts/survey-card.mjs` makes the printed card and a full page with the code, with a line for a visit ID if you want to match answers to your own notes.
- Most questions take several answers, and each has a box for anything else. What people write there is shown under the answer, and in its own column of the spreadsheet.
- To change a question, edit `public/survey-questions.js` and its Hindi in `public/hindi.js`. `node scripts/survey-qr.mjs` draws the code again.
- Answers to the survey used before 26 December 2026 are kept, and marked "Earlier survey".

**The second survey** is at `/survey-2`, with its own QR code. It follows the printed "Household & Family Support Survey": homes that have hired someone before get one set of questions, homes that never have get another, and three questions at the end are answered in people's own words. In **Survey**, press **Second survey** to see its code, answers and spreadsheet. The two are never mixed. The homepage shows only the first. Its questions are in `public/survey-second.js`, and `public/surveys.js` lists both surveys.

## Cover

Open **Cover** before you promise a service somewhere, and before you approve time off. For each service and place it shows how many checked people are free at each time of the week, after regular visits are taken off. The ones that need attention come first: nobody works there, a request has no one, or families have regular visits at a time when nobody could step in. Time off and single visits are not counted, so check those when you arrange a replacement.

## Regular visits

For help on the same days every week, such as a cook from Monday to Friday, the professional opens **Set regular days** on a connected introduction and picks the days, time and first day. For someone who would rather do it by phone, your team does it under **Introductions**, Connected, after agreeing the days with them.

The family accepts once. Visits are then booked four weeks ahead, and topped up every hour, until the family, the professional or your team sets a last day. If the agreement has a notice period, the form suggests a last day that respects it, but does not enforce it.

- A single visit can still be moved, cancelled or replaced. A cancelled day is not booked again.
- Days in the professional's time off, or already taken, are left out. Both sides see which days have no visit.
- To change the days or time, send new regular days and choose which ones they replace.
- Booking pauses while a professional's checks need renewing, and carries on once you approve them again. Reporting a problem with a check ends their regular visits.
- A family can have a cook and a babysitter at the same time. Two people for the same service can share the week, but not be there at the same time.
- Several finished visits can be marked complete, or confirmed, with one press.

The rules are in `src/routines.mjs`.

### Sharing a plan between two people

Nobody should work every day without rest, so a plan with daily visits needs a second professional. Under **Matches**, Connected, open **Share these visits with another professional**, choose someone, and add their pay if you have agreed it. They accept, the family sees their checks and approves them, and you press **Mark as connected**. Then set regular days for each person. The days the other one has are shown and left out.

- The family keeps one subscription, one agreement and one price. A price for each visit counts visits by both people.
- Only your team and the second professional see their pay. It is used in their monthly statement.
- When the agreement ends, both people's regular visits stop on the same day. If the main professional closes their account, the shared visits stop too, and the family needs a new match.
- To change who shares the visits, set a last day on their regular visits and ask someone else.

The rules are in `src/relief.mjs`.

## Phone numbers, addresses and people without an email

**Phone numbers.** Families are asked for a mobile number with their first request, and professionals with their profile. It is optional unless you tick "Ask every family and professional for a mobile number" under Business details, Booking rules. Your team sees numbers on requests, profiles, introductions and visits, and can press one to call. A professional or family can choose to show their number to the other side, only while a visit is booked.

**Where to come.** Once a visit is confirmed, the family is asked for the address, and reminded once if they forget. A professional sees it only while a visit for that request is booked. It goes from their screen when the visit is complete or cancelled, or a day after it should have ended. A replacement the family accepts sees it too. The rules are in `src/places.mjs`.

**People who don't use email.** Speak to them first, then open **Invite people**, enter their name and number, and paste the message into WhatsApp or a text. They open the link, agree to your terms themselves, and are in: no email and no password. Links work once and expire after 7 days. They stay signed in on that phone while they use it at least once every 90 days, for up to a year. If they lose it, find them under **Invite people** and make a new sign-in link, which signs the old phone out. Check who you are speaking to first: whoever opens the link is signed in as them. Each link is recorded in Activity. They can add an email and password later in Account.

## Notifications and reminders

People choose to turn on notifications for each device. They use the open Web Push standard, so there is no account to set up: the site makes its own key pair and keeps it in the database. Messages are encrypted for one device and never include names or addresses. Signing out, changing a password or removing a device stops them. Android and desktop browsers work from the site. iPhones need it added to the Home Screen first.

Families and professionals are reminded once, between 8 am and 9 pm in India, when an introduction, an agreement or a visit time has waited a day for their answer. Anything older than a week is left for your team. Reminders are listed in `src/nudges.mjs`.

Professionals are also reminded a month and a week before a check runs out, and when a finished visit is not marked complete. Your team hears about expiring checks too, and about work that has started with no agreement. "Visit started" and "visit completed" are not emailed for regular visits, because that would be two emails a day. They still appear in the app and as phone notifications. A visit during time off that nobody moved is cancelled a day later.

People who use the site at least once a week stay signed in for up to 90 days. Administrators sign in every week.

## Hindi

Families and professionals can use every screen in Hindi, and get their emails and notifications in it. They switch with "हिन्दी" on the homepage, in the menu or in the footer. The choice stays on the device and in their account. A link such as `https://gharsahyogi.in/?lang=hi` opens the site in Hindi, so it can be shared. Administrators always work in English.

Screens are written once, in English. `public/translate.js` swaps each line for the Hindi in `public/hindi.js` as it is shown, and public pages are sent in Hindi by the server. A line without a translation stays in English, so nothing breaks, but the checks fail:

- `npm test` finds updates and error messages that have no Hindi, and checks how dates, prices and names read inside sentences.
- `npm run check:journeys` walks through the site in Hindi and fails if any English is left.

When you change a sentence people see, change the English on the left in `public/hindi.js` to match, and update the Hindi. Wrap anything people type or are called in `own()` from `public/components.js`, so it is shown exactly as they wrote it.

Plans and policies are your own words, so you add the Hindi yourself. Each plan has **In Hindi (optional)** under Edit, and each saved policy draft has **Add Hindi (optional)**. Anything left empty shows in English, and a policy without Hindi says so. A new version of a policy starts without Hindi, so an old translation is never shown beside new rules. The names and terms on an agreement stay as your team typed them.

The Founding 100 pages are in Hindi too. If you rewrite a member benefit, its new words show in English until they are added to `public/hindi.js`.

## Checks on professionals

Before approving a professional, an administrator records four checks under Professionals: photo ID, home address, two references and police verification. The team carries the checks out; the site records the type of document, the date and who checked it. It never stores ID numbers or copies.

- Approval and connecting a family are both blocked until every check is passed and current.
- Police verification expires a year after its issue date. The Renewal due filter shows anything expiring within 30 days.
- Every hour and at startup, approved professionals with missing or expired checks are paused and told what is needed. Confirmed visits stay booked.
- Reporting a problem removes approval, withdraws open introductions and cancels upcoming visits.
- A professional who changes their account name must show their photo ID and police document again.

The list lives in `public/checks.js`. The public pages describe these checks as done before every introduction, so only record a check that was really carried out.

## Locked out

Use **Forgot password?** first. If no code arrives and nobody else on the team can sign in, whoever runs the server can reset one administrator:

1. In the service variables, set `ADMIN_EMAIL` and a new `ADMIN_PASSWORD` (12–128 characters), and set `ADMIN_RESET` to any word you haven't used before.
2. Deploy. The log says `Administrator sign-in reset` (or `created`, if no account had that email).
3. Sign in, change the password in Account, then remove `ADMIN_RESET` and `ADMIN_PASSWORD`.

It signs that administrator out everywhere and turns off their sign-in code. Nothing else changes, and the reset is recorded in Activity. Each word works once.

After every deploy the log also says how many accounts there are, such as `Accounts: 12 families, 5 professionals, 1 on the team.`

## Error alerts

Set `ALERT_EMAIL` to the address that should hear about problems. The server emails it when a request fails unexpectedly, a daily backup fails, update emails are given up, startup fails or the process crashes. The same problem is sent at most once an hour, with no more than ten alerts an hour in total. Alerts leave out request contents, and emails, tokens and long numbers are removed from the error text.

Alerts are sent by the app through Resend, so they cannot report that the whole site, its host or Resend is down. The "Live site" job in `.github/workflows/uptime.yml` asks `/healthz` about every 15 minutes from GitHub, and GitHub emails whoever last changed its schedule when it fails. It can run late, and it stops after 60 days without a commit, so a monitoring service is still the better answer.

## Backups

The server keeps verified copies of the database in `backups` beside it (`/data/backups` on Railway):

- `daily-…` once a day, keeping seven.
- `upgrade-…` before a release changes the database, keeping three. If this copy fails, startup stops and the data is left alone.

These copies are on the same volume as the database, so they are lost with it. Two things cover that:

- **A copy you keep.** In **Backups**, choose a passphrase and download the whole database as one encrypted file. Do this weekly. Keep the file away from the server, and the passphrase apart from the file: it can’t be reset. Use **Check a backup** the first time to see that both work. The team is reminded two weeks after the last download, and told whenever someone downloads one.
- **Railway’s own.** Turn on Railway's scheduled volume backups (service settings, Backups tab), and remember that deleting the volume deletes those too. Copies contain personal data and can include accounts that were deleted afterwards.

To restore:

1. Set `RESTORE_BACKUP` to a file name from the backups folder, or to `latest`, and redeploy. The names are in the deploy log.
2. Check the log for `Restored …`, then sign in and check recent records.
3. Remove the variable.

Everyone is signed out, unsent update emails are dropped, and anything saved after the copy was made is lost, so repeat any account deletions requested since then. The replaced database is kept as `replaced-….sqlite`; delete it once you no longer need it. The restore runs once per value. To repeat the same one, add a label, for example `latest@2`.

To roll back a release that changed the database, deploy the previous release with `RESTORE_BACKUP` set to the matching `upgrade-…` copy. The previous release must already include this backup feature; anything older cannot restore the copy or open the upgraded database.

### If the server is lost

1. Deploy the site again with an empty volume, and set `ADMIN_EMAIL` and `ADMIN_PASSWORD`. This makes a temporary administrator.
2. Sign in, open **Backups**, choose your file, enter its passphrase, and tick **Also put it on this server**.
3. Set `RESTORE_BACKUP` to the name it shows and redeploy. Sign in with your usual password, then remove the variable.

`npm run check:journeys` rehearses this each time: it destroys a server's disk and brings the site back from the file. `latest` never picks a backup that was put back by hand.

## Try the manual introduction flow

1. Register a professional, create a profile, and consent to profile review.
2. In a separate browser session, register a family and choose a published plan with the same service and locality. (Publish one first in Plans and prices.)
3. Sign in as the administrator, review the profile, open New subscriptions and choose Ask this professional.
4. Sign in as the professional and accept or decline. If accepted, the family chooses whether to continue; the administrator can mark the introduction connected only after both sides agree.

The administrator dashboard lets the team search family requests by service, locality or family details, filter by workflow status, and review recent profile, request, review and introduction actions. The checks each professional must pass are recorded there too.

Run the tests with `npm test`, the browser journeys with `npm run check:journeys`, and add `BROWSER=webkit` to run them in the engine behind Safari (`npx playwright install webkit` first). Set `CHROME_PATH` if Chrome is somewhere unusual.

## Current product boundaries

- Matches require the same service and locality text, compared case-insensitively with repeated whitespace collapsed. No approximate or map-based location matching is used. The administrator reviews schedule, duties, skills and charges manually.
- Family requests capture days, hours and frequency, plus service-specific duties or preferences. Professionals describe their skills, duties, languages and availability.
- No clinical care or AI matching is included.
- The first areas, prices, policies and who runs safety each day are the founder's to decide. The site has a place for each, and they start empty.
- Do not present proposed pilot targets as completed outcomes.
