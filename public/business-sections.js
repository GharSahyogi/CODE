// The business part of the administrator sidebar, in order.
import { agreementsSection } from './agreements-view.js';
import { settingsSections } from './business-view.js';
import { careSections } from './care-view.js';
import { peopleSections } from './people-view.js';
import { moneySections } from './money-view.js';
import { copiesSections } from './copies-view.js';
import { coverSections } from './cover-view.js';
import { contactSections } from './contact-view.js';
import { feedbackSections } from './feedback-view.js';
import { surveySections } from './survey-view.js';

export const businessSections = {
  ...careSections.before,
  Agreements: {path:'admin/agreements', render:agreementsSection},
  ...moneySections,
  ...contactSections,
  ...feedbackSections,
  ...surveySections,
  ...coverSections,
  ...peopleSections,
  ...careSections.after,
  ...settingsSections,
  ...careSections.last,
  ...copiesSections
};
