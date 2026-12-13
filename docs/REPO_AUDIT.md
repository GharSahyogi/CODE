# Repository review, 13 December 2026

Reviewed the product roadmap, open decisions, schema migrations, API dispatch, directory, dashboard, account and recovery routes, and existing test coverage. This is a focused source review, not a complete release or penetration audit. No deployed environment or browser journey was checked during this review.

## Completed

Password changes now delete outstanding password-reset codes in the same transaction as the password update and session revocation. Previously, a reset code issued before a password change could still replace the new password. A regression test verifies rejection of that code, preservation of the current session, revocation of another session, and successful recovery using a newly requested code.

## Integration with GitHub main through PR #13

The admin dashboard uses the existing 20-record queues and city, locality and availability rules. Matching suggestions page separately in groups of 25. Activity history uses event IDs to load 50 older events at a time.

Migration 11 assigns independent management IDs to active sessions while preserving sign-in credentials and expiry. Account settings show each device’s expiry alongside its last activity.

Family and professional history remains unbounded. The matching service still evaluates the profiles for each relevant category in memory. Subscription entitlements and payment activation remain pending.
