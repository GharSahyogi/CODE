// What the public pages show from the founder's settings. Read for each page, so a change appears at once.
import { settingsStore } from './settings.mjs';
import { publishedPolicies } from './policies.mjs';
import { publishedPlans } from './plans.mjs';
import { openAreaList } from './open-areas.mjs';

export function createSite(database) {
  const settings = settingsStore(database);
  return function current() {
    const business = settings.read('business');
    const booking = settings.read('booking');
    return {
      business: Object.fromEntries(Object.entries(business).filter(([, value]) => value)),
      policies: Object.fromEntries(publishedPolicies(database.all).map(({ kind, id, body, published_at }) => [kind, { id, body, published_at }])),
      plans: publishedPlans(database.all),
      areas: openAreaList(database.all),
      direct: !booking.review,
      phone: booking.phone,
      retention: Object.fromEntries(Object.entries(settings.read('retention')).filter(([, value]) => value))
    };
  };
}
