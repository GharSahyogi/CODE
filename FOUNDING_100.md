# Founding 100 enrollment and QR campaign

## Live customer flow

Scan the QR on a printed invitation. The four steps cover the invitation, enrollment and card, member benefits and launch updates. The page uses the official brand, supplied family imagery, responsive layouts and reduced-motion support.

Browsing requires a valid invitation link. No account or payment is needed to browse. To enroll, create or sign in to a family account from the Membership page. The website returns to the campaign after signup/login. Enter the single-use code printed with your QR, a 10-digit Indian mobile number and your locality. The server assigns a real member ID from **GS-001 to GS-100**, saves it to the account and displays the personalized card. The SVG download contains the saved ID and display name. The customer dashboard's Founding membership link reopens the card.

An account can enroll only once; retries return its existing ID. A mobile number already used for enrollment cannot be used by a different account. Mobile and email ownership are not yet verified, so these checks do not establish unique household identity. Staff should reconcile memberships with survey records.

## IDs, capacity and invitations

The server prepares a stable batch of 100 random 256-bit invitation links on startup. Existing links survive restart and redeploy on the persistent database. An invitation claims its assigned slot; enrollment requires a valid invitation. A transaction prevents double allocation, and further enrollment is rejected when all enabled slots are claimed.

## Administrator workflow

Sign in as administrator and open **Founding 100**. The page shows enrolled and opened counts, member IDs, mobile numbers/localities, anonymous survey references and invitation state. References should contain survey IDs rather than contact data.

Use **Add a family** for someone you have spoken to who hasn't registered online. Ask them first, then choose the number on the card you give them. Their place is held at once, without an account. If they scan the card later and register with the same mobile number or email, the account joins the same number. **Remove family** deletes their details and leaves the printed card usable.

Use **Reset coupon** to replace a lost code. The old code stops working and an enrolled family keeps its membership. Use **Release** only when you intend to remove the family from its slot. It clears the enrollment details and issues a new code. The QR link stays the same. After either operation, replace outdated printed copies before distribution.

Download the printable QR sheets, open the HTML file and print or save as PDF at 100% scale. Each invitation has a unique QR with a four-module white quiet zone and Q error correction. Private sheets must stay with the team. Print only the private invitation export. Older generic QR files point to the invitation gate and cannot grant access.

Test final printed codes on multiple phones before distribution. The test batch's 100 QR codes were independently decoded against their printed URLs. Open counts include reloads and are not unique-person counts.

## Deployment and privacy

Use the existing Railway persistent database volume. `npm ci` installs the QR dependency. `PUBLIC_ORIGIN` defaults to https://gharsahyogi.in and must be HTTPS outside localhost. The origin determines printed destinations; changing it does not automatically redirect old printed codes.

Invitation URLs contain random tokens, not contact details or survey references. Admin endpoints require administrator access. Family endpoints return only the signed-in family's membership. Membership data is not part of the public campaign response. Claims and admin changes are audited without passwords or session tokens.

## Benefits and launch-time work

Membership enrollment is real and free. The numbered card and lifetime membership are included for all members. Seven-day early access, priority matching, replacement assistance subject to availability, the post-launch hamper and future member offers start as confirmed. The proposed 20% lifetime subscription discount awaits survey and financial review.

In **Founding 100 → Manage member benefits**, edit an existing item or add a new one. Hidden items are private to admins. Proposed items appear under Pending approval. Confirmed items require a confirmation prompt. To approve a proposal, update the text with approved terms before changing its status. Changes apply to every family on the next page load. Returning families can use the Founding 100 membership link in their dashboard.

Publishing updates the displayed terms only. Cards are not payment credentials or active coupons. No payment, marketing message or call is triggered by enrollment.

**The discount** is a separate setting, off to begin with: **Business details → Founding 100 discount**. Once it has a percentage, members see what they save while choosing a plan, and your team gets a ticked box when preparing a member's agreement. Enter the full price; the site takes the discount off, and the family sees both prices before accepting. Changing the setting never changes an agreement that exists. Update the benefit's wording at the same time.

**Priority**: members who need a professional come first in New subscriptions, and are marked there and in Replacements.

Early access, the hamper and member offers are still arranged by your team. The pages are in English and Hindi. A benefit you rewrite shows in English until its Hindi is added to `public/hindi.js`.

Mobile verification, account recovery, communication-consent collection/delivery providers and booking/payment integrations remain launch-time work. Benefits require approved economics, eligibility, dates, hamper budget and support/replacement processes before activation.
