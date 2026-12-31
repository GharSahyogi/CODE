// What the public pages show from the founder's settings. Read for each page, so a change appears at once.
import { settingsStore } from './settings.mjs';
import { publishedPolicies } from './policies.mjs';
import { hindiForPolicy } from './policy-translations.mjs';
import { publishedPlans } from './plans.mjs';
import { areasLimited, openAreaList } from './open-areas.mjs';

export function createSite(database) {
  const settings = settingsStore(database);
  return function current(hindi = false) {
    const business = settings.read('business');
    const booking = settings.read('booking');
    return {
      business: Object.fromEntries(Object.entries(business).filter(([, value]) => value)),
      policies: Object.fromEntries(publishedPolicies(database.all).map(policy => {
        const { kind, id, body, published_at } = policy;
        const translation = hindi && hindiForPolicy(policy);
        return [kind, { id, body, published_at, ...(translation ? { hindi:translation } : {}) }];
      })),
      plans: publishedPlans(database.all, hindi),
      areas: areasLimited(database.get) ? openAreaList(database.all) : [],
      limited: areasLimited(database.get),
      direct: !booking.review,
      phone: booking.phone,
      retention: Object.fromEntries(Object.entries(settings.read('retention')).filter(([, value]) => value))
    };
  };
}
