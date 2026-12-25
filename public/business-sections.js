// The business part of the administrator sidebar, in order.
import { agreementsSection } from './agreements-view.js';
import { settingsSections } from './business-view.js';
import { careSections } from './care-view.js';
import { peopleSections } from './people-view.js';
import { moneySections } from './money-view.js';
import { feedbackSections } from './feedback-view.js';

export const businessSections = {
  ...careSections.before,
  Agreements: {path:'admin/agreements', render:agreementsSection},
  ...moneySections,
  ...feedbackSections,
  ...peopleSections,
  ...careSections.after,
  ...settingsSections,
  ...careSections.last
};
