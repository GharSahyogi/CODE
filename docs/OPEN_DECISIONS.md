# Open decisions

The site now has a place for most of these, and each starts empty or off. See [launch status](LAUNCH_STATUS.md) for the order to settle them in.

- Launch cities, localities and actual employee coverage.
- Approved prices, subscription hours, frequency, duration and inclusions.
- Cancellation, replacement, refunds and entitlement rules.
- Founder sign-off on the four required checks (`public/checks.js`), who carries them out and how disputes are handled.
- Staff salary and payroll rules.
- Payment provider remains open. Decided 2026-12-13: the pilot keeps verification codes, password reset and update emails on email through Resend; SMS is deferred, with no provider chosen.
- Privacy and terms approval, retention periods and support ownership.
- Managed PostgreSQL, staging/production hosting and monitoring ownership.
- Licensed/original photographs.
- Mobile signing credentials, store accounts, physical device QA and founder release sign-off.

# Access and validation

GitHub pushes to main are working. Formal launch approval is separate from deployment.
M1 engineering checks passed. The founder requested M2 development. Visual and policy sign-off remain outstanding for launch.

M1 login uses the working email/password API in a native dialog. OTP delivery requires a selected provider in M4. City examples are browsing preferences, not staffed availability. App download links remain unavailable until real store releases exist.
