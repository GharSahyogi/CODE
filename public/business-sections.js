// The business part of the administrator sidebar, in order.
import { agreementsSection } from './agreements-view.js';
import { settingsSections } from './business-view.js';
import { careSections } from './care-view.js';
import { peopleSections } from './people-view.js';
import { moneySections } from './money-view.js';

export const businessSections = {
  ...careSections.before,
  Agreements: {path:'admin/agreements', render:agreementsSection},
  ...moneySections,
  ...peopleSections,
  ...careSections.after,
  ...settingsSections,
  ...careSections.last
};
