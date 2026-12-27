// Values only the founder can decide. Each starts empty or on its safest choice, and nothing
// reaches the public until it is filled in here.
import { businessLabels } from '../../public/business-labels.js';
import { requireRole } from '../auth.mjs';
import { fail } from '../http.mjs';
import { field, validEmail } from '../validation.mjs';

const limits = {legal_name:120, address:300, phone:40, email:254, support_hours:120, complaints_name:80, complaints_email:254, complaints_phone:40, registration:60, tax_number:30};
const months = value => {
  if (value === '' || value == null) return null;
  if (!/^\d{1,3}$/.test(String(value)) || Number(value) < 1 || Number(value) > 120) fail(400, 'Enter a number of months from 1 to 120, or leave it empty.');
  return Number(value);
};
const yes = value => {
  if (typeof value !== 'boolean') fail(400, 'Choose yes or no.');
  return value;
};
const definitions = {
  business: {
    start: Object.fromEntries(Object.keys(limits).map(key => [key, ''])),
    read(body) {
      const value = {};
      for (const [key, max] of Object.entries(limits)) {
        const label = businessLabels[key];
        const text = typeof body[key] === 'string' ? body[key].trim().replace(/[ \t]+/g, ' ') : '';
        if (text.length > max) fail(400, `${label} is too long.`);
        if (text && key.endsWith('email') && !validEmail(text)) fail(400, `${label}: enter a valid email.`);
        value[key] = text;
      }
      return value;
    }
  },
  // How families pay today. Shown on an accepted agreement.
  payments: {
    start: { upi_id:'', instructions:'' },
    read(body) {
      const upi_id = field(body, 'upi_id', 100, true);
      if (upi_id && !/^[a-z0-9._-]{2,}@[a-z]{2,}$/i.test(upi_id)) fail(400, 'Enter a UPI ID such as name@bank, or leave it empty.');
      return { upi_id, instructions:field(body, 'instructions', 500, true) };
    }
  },
  booking: {
    // review: the team introduces a family to the person they asked for. Off: the professional is asked at once.
    // phone: a request or profile needs a mobile number, so the team can always call.
    start: { review: true, phone: false },
    read: body => ({ review: yes(body.review), phone: body.phone === true })
  },
  // Messages to families about money they owe. All off until the founder decides (src/business/books.mjs).
  reminders: {
    start: { due: false, three: false, seven: false },
    read: body => ({ due: body.due === true, three: body.three === true, seven: body.seven === true })
  },
  // What Founding 100 members save on every price, as a percentage. 0 is off (src/business/founding-discount.mjs).
  founding: {
    start: { discount: 0 },
    read(body) {
      const text = String(body.discount ?? '').trim() || '0';
      if (!/^\d{1,2}$/.test(text) || Number(text) > 50) fail(400, 'Enter a discount from 0 to 50 percent.');
      return { discount: Number(text) };
    }
  },
  // What the founder has confirmed outside the site (Launch checklist).
  launch: {
    start: {},
    read: body => Object.fromEntries(['lawyer', 'accountant', 'monitor', 'volume_backups', 'phones', 'support_cover'].map(step => [step, body[step] === true]))
  },
  retention: {
    start: { requests: null, support: null },
    read: body => ({ requests: months(body.requests), support: months(body.support) })
  }
};

export function settingsStore({ get, run }, now = Date.now) {
  return {
    read(key) {
      const row = get('SELECT value FROM settings WHERE key=?', key);
      return { ...definitions[key].start, ...(row ? JSON.parse(row.value) : {}) };
    },
    save(key, value, user) {
      run(`INSERT INTO settings(key,value,updated_at,updated_by) VALUES (?,?,?,?)
        ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at,updated_by=excluded.updated_by`,
        key, JSON.stringify(value), now(), user.id);
    }
  };
}

export function settingsRoutes({ get, run, transaction, audit, settings }) {
  return {
    'POST /api/admin/settings': ({ user }) => {
      requireRole(user, 'admin');
      return Object.fromEntries(Object.keys(definitions).map(key => [key, settings.read(key)]));
    },
    'POST /api/admin/settings/save': ({ body, user }) => {
      requireRole(user, 'admin');
      if (!Object.hasOwn(definitions, body.key)) fail(400, 'Choose a listed setting.');
      const value = definitions[body.key].read(body);
      transaction(() => {
        settings.save(body.key, value, user);
        audit(user.id, 'settings_' + body.key, user.id);
      });
    }
  };
}
