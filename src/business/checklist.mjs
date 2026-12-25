// What is ready for opening and what is still missing. It says whether something is set, never its value.
import { areasLimited } from './open-areas.mjs';
import { requireRole } from '../auth.mjs';
import { backupFolder, listSnapshots } from '../backups.mjs';
import { policyKinds } from '../../public/policy-text.js';
import { publishedPolicies } from './policies.mjs';

// Things only a person can confirm. Ticks are kept in the "launch" setting.
export const manualSteps = ['lawyer', 'accountant', 'monitor', 'volume_backups', 'phones', 'support_cover'];

export function checklistRoutes({ get, all, settings, delivery, databasePath = process.env.DB_PATH || 'data/pilot.sqlite', env = process.env, now = Date.now }) {
  const count = (sql, ...args) => get(sql, ...args).n;
  return {
    'POST /api/admin/checklist': ({ user }) => {
      requireRole(user, 'admin');
      const business = settings.read('business');
      const payments = settings.read('payments');
      const retention = settings.read('retention');
      const live = new Set(publishedPolicies(all).map(item => item.kind));
      const missingDetails = [['legal_name', 'legal name'], ['address', 'address'], ['complaints_name', 'person who handles complaints']].filter(([key]) => !business[key]).map(([, label]) => label);
      if (!business.phone && !business.email) missingDetails.push('phone or email');
      const missingPolicies = Object.keys(policyKinds).filter(kind => !live.has(kind)).map(kind => policyKinds[kind].title.toLowerCase());
      const admins = count("SELECT count(*) AS n FROM users WHERE role='admin' AND deleted_at IS NULL");
      const withCodes = count("SELECT count(*) AS n FROM users WHERE role='admin' AND deleted_at IS NULL AND sign_in_code=1");
      const professionals = count('SELECT count(*) AS n FROM professionals WHERE approved=1 AND visible=1');
      const areas = count('SELECT count(*) AS n FROM open_areas');
      const plans = count("SELECT count(*) AS n FROM plans WHERE status='published'");
      const [newest] = databasePath === ':memory:' ? [] : listSnapshots(backupFolder(databasePath)).filter(item => item.kind === 'daily');
      const recent = Boolean(newest && now() - newest.time < 2 * 86_400_000);
      const downloaded = get("SELECT max(created_at) AS at FROM audit WHERE action='copy_downloaded'").at;
      const copied = downloaded ? Date.parse(downloaded.replace(' ', 'T') + 'Z') : 0;
      const item = (id, done, title, detail, section) => ({ id, done:Boolean(done), title, detail, ...(section ? { section } : {}) });
      return {
        groups:[
          { title:'Your business', items:[
            item('details', !missingDetails.length, 'Business details', missingDetails.length ? `Add your ${missingDetails.join(', ')}.` : 'Shown on every page.', 'Business details'),
            item('policies', !missingPolicies.length, 'Policies', missingPolicies.length ? `Not published yet: ${missingPolicies.join(', ')}.` : 'All four are published.', 'Policies'),
            item('retention', retention.requests && retention.support, 'How long you keep data', retention.requests && retention.support ? 'Periods are set.' : 'Choose how long to keep old requests and support messages.', 'People’s data')] },
          { title:'What you offer', items:[
            item('areas', areas && areasLimited(get), 'Open areas', !areasLimited(get) ? 'Open everywhere, so families anywhere can subscribe.' : areas ? `${areas} listed.` : 'Closed everywhere. Open an area to take new subscriptions.', 'Open areas'),
            item('professionals', professionals, 'Checked professionals', professionals ? `${professionals} approved and open to work.` : 'Nobody is approved and open to work yet.', 'Professionals'),
            item('plans', plans, 'Plans and prices', plans ? `${plans} on the site.` : 'None published. You can still agree a price with each family.', 'Plans and prices'),
            item('payments', payments.upi_id || payments.instructions, 'How families pay you', payments.upi_id || payments.instructions ? 'Shown on each accepted agreement.' : 'Add your UPI ID or payment instructions.', 'Business details')] },
          { title:'Running the site', items:[
            item('email', delivery?.name === 'resend', 'Sending email', delivery?.name === 'resend' ? 'Connected to Resend.' : 'Set RESEND_API_KEY in Railway, or nobody can reset a password or get updates.'),
            item('alerts', env.ALERT_EMAIL?.trim(), 'Problem alerts', env.ALERT_EMAIL?.trim() ? 'An address is set for problems and urgent safety concerns.' : 'Set ALERT_EMAIL in Railway. Urgent safety concerns are emailed there too.'),
            item('backups', recent, 'Daily backup', recent ? 'The last copy is less than two days old.' : 'No recent copy was found. Check the deploy log.'),
            item('copy', copied && now() - copied < 15 * 86_400_000, 'A backup kept somewhere else', copied ? (now() - copied < 15 * 86_400_000 ? 'Downloaded in the last two weeks.' : 'The last download is more than two weeks old.') : 'Every backup is on the same disk as the site. Download one and keep it safe.', 'Backups'),
            item('secure', env.COOKIE_SECURE === '1', 'Secure sign-in', env.COOKIE_SECURE === '1' ? 'Sign-ins are only sent over HTTPS.' : 'Set COOKIE_SECURE to 1 in Railway.'),
            item('team', admins > 1, 'More than one administrator', admins > 1 ? `${admins} people can run the site.` : 'If you lose access, nobody else can help families. Invite someone you trust.', 'Team'),
            item('codes', withCodes === admins, 'Sign-in codes for the team', withCodes === admins ? 'Everyone uses one.' : `${withCodes} of ${admins} administrators use one. Turn it on in Account.`)] }
        ],
        manual:Object.fromEntries(manualSteps.map(step => [step, settings.read('launch')[step] === true]))
      };
    }
  };
}
