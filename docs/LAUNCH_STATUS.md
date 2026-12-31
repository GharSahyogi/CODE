# Launch status

See [the plan](LAUNCH_PLAN.md) and [how to run the business](../README.md#running-the-business). Updated 27 December 2026.

Every step is built and tested. Nothing new shows to the public until it is filled in or switched on.

| Step | State | How to turn it on |
| --- | --- | --- |
| 1. Safe to run every day | Built. Monitors get an answer, browser checks run in Safari's engine | Team, and Account for sign-in codes |
| 2. Launch checklist | Built | Launch checklist |
| 3. Business details and policies | Built, with four drafts to review | Business details, Policies |
| 4. Where the business is open | Built, with a waiting list | Open areas. With none listed, everywhere is open |
| 5. Plans and prices | Built | Plans and prices |
| 6. Agreements, payments and receipts | Built for UPI, bank and cash | Agreements |
| 6b. Online payment | Interface and tests only. No provider is connected | Needs a provider, its verification, and an adapter |
| 7. Booking a professional directly | Built | Professionals share open times from their dashboard. Booking rules decide if your team reviews first |
| 8. Safety and visit corrections | Built | Always on |
| 9. Running the books | Built | Reports |
| 10. People's data | Built | People's data for retention. Downloads are in each person's Account |
| After the plan: nothing missed | Built. Phone notifications, an installable app, and reminders for anything left waiting | Each person turns notifications on for their own device. Reminders are always on |
| After the plan: Hindi | Built. Every screen, email and notification for families and professionals, and the Founding 100 pages. Plans and policies take Hindi that you write | People choose it for themselves. The site opens in English until they do |
| After the plan: reaching people | Built. Mobile numbers, the address for booked visits, and joining links for people without an email | Numbers are optional until you tick the box in Booking rules. The team makes links when it needs them |
| After the plan: regular visits | Built. The same days every week, accepted once and booked four weeks ahead until someone stops them | Professionals use it from a connected introduction. The team can do it for them |
| After the plan: sharing a daily plan | Built. A second professional takes the days the first one doesn't work, under the same agreement | Matches, Connected, Share these visits |
| After the plan: packages | Built. One price for several months, its monthly price for stopping early, and ending by itself | Set **Months covered** on a plan, and check the monthly price when you send the terms |
| After the plan: Founding 100 discount and priority | Built. The discount is off | Business details, Founding 100 discount. Members already come first in the queue |
| After the plan: outside check of the site | Built. GitHub asks the site if it is well about every 15 minutes | Starts once it is on the main branch |
| After the plan: money | Built. Who owes what and since when, paying from a UPI app, reminders, and records of paying professionals | Add your UPI ID in Business details. Reminders are off until you choose them in Money |
| After the plan: feedback | Built. Families tell the team how it is going, privately | Always on |
| After the plan: Google, Apple and mobile number sign-in | Built and tested against stand-ins, not the real services | Each needs an account with that company ([README](../README.md#google-apple-and-mobile-number-sign-in)) |
| After the plan: a bad day | Built. An encrypted backup to keep elsewhere, and a rehearsed way back from nothing | Download the first one in Backups, then one each week |
| After the plan: cover | Built. Shows where you are short of people | Always on, for the team only |

## For the founder, in this order

1. **Railway**: confirm `RESEND_API_KEY`, `ALERT_EMAIL` and `COOKIE_SECURE=1` are set, and turn on volume backups. The checklist shows the first three. Then download a backup from Backups, check that it opens, and keep it away from the server.
2. **Business details**: fill in the page. If you are not registered yet, talk to an accountant first.
3. **Decide the rules**: notice for changing a visit, what is refunded and how fast, how long data is kept, and whether professionals are employed by you or introduced by you. The policy drafts list each one.
4. **Policies**: put those decisions in, ask a lawyer to review all four, then publish.
5. **Areas and prices**: list the first areas and publish at least one plan. Add your UPI ID, pay yourself a small amount from an agreement to try it, and choose which payment reminders to send (Money).
6. **People**: recruit and check the first professionals (use **Invite people** for anyone without an email), invite a second administrator, and agree who watches Safety and Support each day.
7. **Phones**: try a full request on a real iPhone and Android phone, turn on notifications on each, and send yourself a test from Account. Ask every professional to do the same when you approve them.
8. **Hindi**: ask someone who reads Hindi every day to go through the site before you promote it. The wording was not written by a native speaker. Ask your lawyer whether the policies are needed in Hindi too.
9. **Monitoring**: GitHub checks the site and emails when it is down. Make sure those emails reach you, or point a monitoring service at `/healthz` as well.
10. **Later**: choose a payment provider, and decide whether this repository should stay public.

## Known limits

- One server and one database file. This is fine for a first city. Move to PostgreSQL before running more than one server.
- A weekly or monthly price is charged in full from the first day of each period. There is no part-period charge, so settle those with a refund, or with **Take an amount off** when no money goes back.
- Regular visits do not know about public holidays. Cancel those days one at a time, or have the professional add time off before those weeks are booked.
- The site can't see your bank account. It opens the family's UPI app and keeps records, and your team checks that the money arrived.
- Statements use booked visit lengths and show monthly pay for a full month. They are not payslips.
- Updates are in the app, by email, and as phone notifications for people who turn them on. The only text messages are sign-in codes, once a provider is set up.
- iPhones show notifications only after the site is added to the Home Screen. That is Apple's rule.
- Mobile numbers are not checked with a code, so a mistyped number is only found when you call. The site does not send WhatsApp messages or texts itself.
- Families and professionals can use the site in Hindi. Policies, plan names and plan descriptions are in English until you add the Hindi. Agreements stay as your team typed them. Other languages are not available yet.
