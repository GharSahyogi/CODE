# Plan to open for business

Started 25 December 2026. The goal is a website the team can run a real business on: families find help, agree a price, book visits, pay and get support, and the team can see and fix everything.

## How we get there

Many missing pieces depend on decisions only the founder can make, such as prices, refund rules and legal details. We do not wait for them and we do not invent them. Each one is built as an **administrator setting that starts empty or switched off**. Nothing new appears to the public until the founder fills it in and publishes it.

The first version of the business does not need online payments. The team can agree a plan with a family, record a UPI, bank or cash payment, and send a receipt. Online payment plugs into the same records later.

## Working rules

- Read `PRODUCT_PLAN.md`, `API.md`, `docs/OPEN_DECISIONS.md` and `docs/ASSUMPTIONS.md` first. Keep the stack: Node 24, SQLite, plain JavaScript modules, no framework, no inline styles or scripts.
- One focused branch and pull request for each numbered step below, cut from the latest `main`. Merge only when every GitHub check passes. Merging to `main` deploys the live site, so check `/healthz` and the main public pages after each merge, and stop merging if anything is wrong.
- Migrations only add. Never edit or reorder one that has shipped, and never drop or rewrite existing data.
- New features stay off, or visible to administrators only, until a setting turns them on. Existing journeys must keep working unchanged.
- Every step has tests for permissions, validation and state changes, an entry in `docs/openapi.json` and `API.md`, and a browser check at 360 and 1440 pixels with axe where it adds screens.
- Follow the design notes at the top of `public/design-system.css`. Turmeric marks where someone acts, leaf green is for text and actions, steel is quiet, and a filling bowl shows progress. Plain words, sentence case, no invented claims, reviews, numbers or prices.
- Synthetic data only. This repository is public, so no personal data, secrets or unfixed security details in code, documents or pull requests.

Never do these, even to finish a step:

- Contact real people, or sign in to or change records on the live site.
- Create accounts with other companies, enter keys or passwords, or spend or move money.
- Publish prices, legal terms, guarantees or coverage as if the founder had approved them.
- Change what professionals have already consented to share.
- Force-push, rewrite history or delete branches.

## Steps

Work in this order. If time runs short, finishing fewer steps completely is better than starting them all.

### 1. Safe to run every day
- Answer `HEAD` requests, which uptime monitors use and which return 404 today.
- Run the browser checks in WebKit as well as Chrome in GitHub Actions, because Safari and iPhones are untested. Fix what it finds.
- Staff accounts: an administrator can invite and remove other administrators. Today there is only the first one. Record who did what.
- An optional emailed code when administrators sign in, off by default, with a way back in if email fails.

### 2. Launch checklist for administrators
- A page showing what is ready and what is still missing: email delivery, alerts, backups, business details, approved policies, open areas, published plans, checked professionals. Each item links to the place to fix it. Never show secret values, only whether they are set.

### 3. Business details and policies
- Settings for the legal name, address, phone, email, support hours and the person who handles complaints. Shown in the footer, Help and policy pages only once filled in.
- Drafts of the privacy notice, terms, cancellation and refund policy, and complaints process, written from how the product really works. Drafts stay visible to administrators only, clearly marked, until one is published. Keep each published version and its date, and record which version a person accepted.
- Leave a plain note that a lawyer should review them, including India's data protection and consumer e-commerce rules.

### 4. Where the business is open
- Administrators choose which cities and localities are open for each service. Until any are chosen, everything works as today.
- Elsewhere, families can join a waiting list, and the team can see where demand is.

### 5. Plans and prices
- Administrators create plans for a service: what is included, visits and hours, price, period and notice needed. Plans are drafts until published, and changing one never changes what an existing family agreed to.
- Families see published plans on the service pages. With none published, the pages look as they do now.

### 6. Agreements, payments and receipts
- An agreement links a family, a connected professional and a plan or an agreed price, with a start date and status.
- The team records UPI, bank or cash payments with a reference, corrects mistakes with a visible history, and marks refunds. Amounts are whole paise, never decimals.
- Numbered receipts a family can view and print. Tax details appear only if the founder enters them.
- A payment provider interface with a test adapter only: signed webhooks, safe to receive twice, and access never granted from a browser redirect. It stays off until real keys exist.

### 7. Booking a professional directly
- Search the directory by the days and times a family needs. The server already supports this.
- A separate consent for professionals to show real open times, off by default. Show only open times, never the reason someone is busy.
- A family can pick an open time. A setting decides whether the team reviews it first, and it starts on "yes".

### 8. When something goes wrong
- Report a safety concern from any visit, with urgency, an owner, private notes and a history. Urgent ones are emailed to the team, and the page tells people to call 112 in an emergency.
- Administrators correct attendance after a dispute, keeping the original record and the reason.

### 9. Running the books
- Export requests, visits, payments and receipts as CSV, safe to open in a spreadsheet.
- A monthly statement for each professional: completed visits, hours and agreed rate. This is a record, not payroll.
- A simple monthly summary for the founder.

### 10. People's data
- People can download their own data.
- Retention periods as settings, empty by default, with a preview of what would be removed before anything is.
- Page long histories instead of loading everything.

### 11. Final pass
- Walk through every role from sign-up to receipt in a fresh database, on a phone and a desktop.
- Security review of everything added, and fix what it finds.
- Update `README.md` with how to run the business day to day.

## What only the founder can do

Keep this list current in `docs/LAUNCH_STATUS.md`, in the order it should be done, with exact steps and where to click.

- Approve prices, plans, and cancellation, replacement and refund rules.
- Approve the policies, ideally after a lawyer reviews them. Confirm registration and tax details with an accountant.
- Choose the first areas, and recruit and check the first professionals.
- Confirm who carries out the four checks, who answers support, and how quickly.
- In Railway: confirm email delivery and the alert address, and turn on volume backups. Add an outside uptime monitor for `/healthz`.
- Choose a payment provider and complete its business verification.
- Decide whether this repository should stay public.
- Try the site on a real iPhone and Android phone.

## Reporting

After each step, update `docs/LAUNCH_STATUS.md` with what is live, what is off and how to turn it on, what was tested, and anything unfinished. Say plainly what was not done.
