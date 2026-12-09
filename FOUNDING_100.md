# Founding 100 QR campaign

## Delivered pre-launch flow

`https://gharsahyogi.in/founding-100` is the campaign preview. Five mobile-first screens cover the welcome, proposed benefits, illustrative membership card, launch steps and thank-you. There is no mandatory registration, contact collection, payment, actual coupon or activation in this journey.

Benefits remain explicitly proposed as requested. The campaign targets the first 100 surveyed Gurugram households across the existing four services. This is separate from the broader nationwide product roadmap.

## Unique household invitations and QR sheets

1. Sign in to the deployed website as an administrator and open **Founding 100**.
2. The server prepares the 100 random 256-bit links automatically on startup. **Create 100 invitations** is also available as an idempotent recovery action. It preserves existing links and does not re-enable revoked invitations.
3. Associate each invitation with an anonymous survey reference. Keep names, contact details and communication permissions in the existing survey system; do not put personal data in the reference or URL.
4. Download the printable QR sheets. Open the downloaded HTML file, then print or save as PDF at 100% scale. The SVG QR artwork includes a four-module white quiet zone and Q error correction.
5. Verify that the destination domain is live. Test every printed QR on multiple physical phones before distribution. Do not distribute disabled invitations or the entire private sheet publicly.

The QR fragment contains a random invitation token, not a name, telephone number or survey reference. It is sent to the server through a POST body to validate the invitation and record an open. Reloads count as additional opens; scan counts are not unique-person counts. The preview URL does not mark a household as invited.

Admin controls show first/last open, open count, activation status and hamper status. Invitations can be disabled or re-enabled; an unavailable invitation reveals no household details. Endpoints require admin authorization. Downloaded invitation links are private campaign material.

## Deployment

The website uses the existing Railway service and persistent volume. Run `npm ci` when installing dependencies. `PUBLIC_ORIGIN` defaults to `https://gharsahyogi.in`; set it explicitly if the final domain changes. The origin must use HTTPS outside localhost. Print QR sheets only after the final origin is confirmed; changing the origin does not redirect already-printed codes automatically.

New database tables and the opt-in staff directory column are added without deleting existing data. Back up the persistent database before production changes.

## Launch-time work still required

This pre-launch QR release deliberately does not issue real membership IDs, coupons or discount entitlements. The card uses `GS-PREVIEW` and `PREVIEW-NOT-VALID`.

Before activation: finalize discount eligibility, economics, hamper budget, early-access dates, referral rewards and replacement/support procedures. Implement verified mobile ownership, account-linked activation, server-side booking discounts and notification providers. Use the separately recorded survey communication consents to determine permitted channels. No messages or calls are sent by this release.

## Artifacts

`node scripts/founding-preview-qr.mjs` regenerates the public campaign preview PNG and SVG in `output/founding`. These are clearly named preview codes and do not replace the 100 household-specific QR sheets from the live admin panel.

## Real enrollment update (supersedes preview-only membership above)

Families can now sign in or create a family account and claim a real membership from screen 3. The system saves their mobile number (currently unverified) and locality, links the claim to their family account, and issues GS-001 through GS-100. An invitation claims its assigned slot; the public QR claims the next enabled, unclaimed slot. Each account can claim once; repeats return the same member ID. Once all 100 slots are filled, further claims are rejected. The customer dashboard links back to the saved card.

Membership enrollment is real. The proposed discount, coupon, hamper and other benefits remain inactive. Mobile verification and promotional communication consent have not been implemented; no marketing communications are sent. An account does not prove unique household identity, and staff should reconcile claims with survey records.
