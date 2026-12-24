// The business part of the administrator sidebar, in order.
import { agreementsSection } from './agreements-view.js';
import { settingsSections } from './business-view.js';

export const businessSections = {
  Agreements: {path:'admin/agreements', render:agreementsSection},
  ...settingsSections
};
