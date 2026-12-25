// Where each service is offered: everywhere, or only in the listed areas. Listing an area limits the service to the list,
// and it stays limited when the last area is closed, so an empty list then means closed. Only the team opens everywhere again.
import { cityName, localityKey, servesText } from '../../public/areas.js';
import { requireRole } from '../auth.mjs';
import { requestArea } from '../areas.mjs';
import { fail } from '../http.mjs';
import { notifier } from '../notifications.mjs';
import { category, recordId } from '../validation.mjs';

const covers = `(category='' OR category=?) AND city=? AND (locality_key='' OR locality_key=?)`;

// Until the team first lists or closes an area there is no setting, and the list itself decides.
export function areasLimited(get) {
  const saved = get("SELECT value FROM settings WHERE key='coverage'");
  return saved ? JSON.parse(saved.value).limited : Boolean(get('SELECT 1 FROM open_areas LIMIT 1'));
}

export function areaOpen(get, service, { city, locality }) {
  if (!areasLimited(get)) return true;
  return Boolean(get(`SELECT 1 FROM open_areas WHERE ${covers}`, service, city ?? '', localityKey(locality)));
}

// A family can subscribe once its area is open and the service has a published plan.
const hasPlan = (get, service) => Boolean(get("SELECT 1 FROM plans WHERE category=? AND status='published'", service));

// Tells everyone who was waiting for something that is now offered. Called when an area opens and when a plan is published.
export function tellWaiting({ get, all, run }, notices, now) {
  const told = new Set();
  for (const item of all('SELECT * FROM waiting_list WHERE told_at IS NULL')) {
    if (!areaOpen(get, item.category, item) || !hasPlan(get, item.category)) continue;
    run('UPDATE waiting_list SET told_at=? WHERE id=?', now, item.id);
    if (!told.has(item.user_id)) notices.notify(item.user_id, 'area_opened', item.id);
    told.add(item.user_id);
  }
}

export function requireOpenArea(get, service, area) {
  if (areaOpen(get, service, area)) return;
  throw Object.assign(new Error(`We’re not open for ${service.toLowerCase()} in ${servesText({ city:area.city, localities:[area.locality] })} yet. Join the waiting list and we’ll tell you when we are.`),
    { status:409, code:'not_open' });
}

// Grouped for the public pages: [{service, city, localities}]. No localities means the whole city.
export function openAreaList(all) {
  const groups = new Map();
  for (const { category:service, city, locality } of all('SELECT category,city,locality FROM open_areas ORDER BY city,locality')) {
    const key = service + '|' + city;
    if (!groups.has(key)) groups.set(key, { service, city, cityName:cityName(city), localities:[], whole:false });
    if (locality) groups.get(key).localities.push(locality);
    else groups.get(key).whole = true;
  }
  return [...groups.values()].map(({ whole, ...group }) => whole ? { ...group, localities:[] } : group);
}

export function openAreaRoutes(deps) {
  const { get, all, run, transaction, audit, now = Date.now } = deps;
  const notices = notifier(deps);
  const limit = (limited, user) => run(`INSERT INTO settings(key,value,updated_at,updated_by) VALUES ('coverage',?,?,?)
    ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at,updated_by=excluded.updated_by`, JSON.stringify({ limited }), now(), user.id);
  return {
    'POST /api/admin/areas': ({ user }) => {
      requireRole(user, 'admin');
      return {
        limited: areasLimited(get),
        areas: all('SELECT id,category,city,locality FROM open_areas ORDER BY city,locality,category'),
        waiting: all(`SELECT category,city,min(locality) AS locality,count(*) AS families FROM waiting_list WHERE told_at IS NULL
          GROUP BY category,city,locality_key ORDER BY families DESC,city,locality LIMIT 100`)
      };
    },

    'POST /api/admin/areas/open': ({ body, user }) => {
      requireRole(user, 'admin');
      const service = body.category === '' || body.category === undefined ? '' : category(body);
      const names = (typeof body.localities === 'string' ? body.localities : '').split(/[,;\n]/).map(name => name.trim().replace(/\s+/g, ' ')).filter(Boolean);
      if (names.length > 50) fail(400, 'Add up to 50 localities at a time.');
      const areas = names.length ? names.map(locality => requestArea({ city:body.city, locality })) : [{ city:body.city, locality:'' }];
      if (areas.some(area => !area.city || !cityName(area.city))) fail(400, 'Choose a listed city.');
      transaction(() => {
        for (const area of areas) run('INSERT OR IGNORE INTO open_areas(category,city,locality,locality_key) VALUES (?,?,?,?)', service, area.city, area.locality, localityKey(area.locality));
        limit(true, user);
        tellWaiting(deps, notices, now());
        audit(user.id, 'area_opened', user.id);
      });
    },

    'POST /api/admin/areas/close': ({ body, user }) => {
      requireRole(user, 'admin');
      const id = recordId(body);
      transaction(() => {
        if (!run('DELETE FROM open_areas WHERE id=?', id).changes) fail(404, 'Area unavailable.');
        limit(true, user);
        audit(user.id, 'area_closed', id);
      });
    },

    // limited: only the listed areas, which may be none. Otherwise everywhere, whatever is listed.
    'POST /api/admin/areas/limit': ({ body, user }) => {
      requireRole(user, 'admin');
      if (![true, false, 'true', 'false'].includes(body.limited)) fail(400, 'Choose yes or no.');
      const limited = String(body.limited) === 'true';
      transaction(() => {
        limit(limited, user);
        if (!limited) tellWaiting(deps, notices, now());
        audit(user.id, limited ? 'areas_limited' : 'areas_everywhere', user.id);
      });
    },

    'POST /api/waiting-list/join': ({ body, user }) => {
      requireRole(user, 'family');
      const service = category(body);
      const area = requestArea(body);
      transaction(() => {
        if (areaOpen(get, service, area) && hasPlan(get, service)) fail(409, 'We’re already open there. You can choose a plan now.');
        if (get('SELECT count(*) AS n FROM waiting_list WHERE user_id=? AND told_at IS NULL', user.id).n >= 20) fail(409, 'You’re already waiting for 20 areas.');
        run(`INSERT INTO waiting_list(user_id,category,city,locality,locality_key,created_at) VALUES (?,?,?,?,?,?)
          ON CONFLICT(user_id,category,city,locality_key) DO UPDATE SET told_at=NULL`,
          user.id, service, area.city ?? '', area.locality, localityKey(area.locality), now());
      });
    }
  };
}
