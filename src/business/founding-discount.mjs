// The Founding 100 discount. It is off until the founder sets it (Business details). The team sees it when preparing
// terms for a member, and the price in the terms the family accepts already has it taken off.
import { settingsStore } from './settings.mjs';

// The member number of a family with an account, or null.
export const memberNumber = (get, family) => get('SELECT member_id FROM founding_invitations WHERE family_id=? AND member_id IS NOT NULL', family)?.member_id ?? null;
export const memberDiscount = (deps, family) => memberNumber(deps.get, family) ? (deps.settings ?? settingsStore(deps)).read('founding').discount : 0;
export const discounted = (price, percent) => Math.round(price * (100 - percent) / 100);
