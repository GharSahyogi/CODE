// Administrator queues, paged and filtered on the server so the operations
// screen stays fast as records grow. Matching suggestions for requests that
// need an introduction are computed here with the same rules the introduce
// route enforces.
import { chosenPlan } from '../business/plans.mjs';
import { areaMatches, availabilityOverlaps, areaText } from '../../public/areas.js';
import { fail } from '../http.mjs';
import { emailOf, requireRole } from '../auth.mjs';
import { checkRecords } from '../checks.mjs';
import { routinesOf } from '../routines.mjs';
import { daysTaken, withRelief } from '../relief.mjs';
import { decoded, withAreas } from '../areas.mjs';
import { integer } from '../validation.mjs';

export const pageSize = 20;
const closed = "('connected','cancelled','declined')";
const requestFilters = {
  all: '1=1',
  open: `r.status NOT IN ${closed}`,
  needs: "r.status IN ('submitted','declined')",
  requested: "r.status='requested'",
  accepted: "r.status='accepted'",
  family_accepted: "r.status='family_accepted'",
  connected: "r.status='connected'",
  closed: "r.status IN ('cancelled','declined')"
};
const profileFilters = { all: '1=1', pending: 'p.approved=0', reviewed: 'p.approved=1', paused: 'p.visible=0',
  // A check that has expired or will within 30 days.
  renew: 'EXISTS (SELECT 1 FROM professional_checks c WHERE c.professional_id=p.user_id AND c.expires_at<(unixepoch()+2592000)*1000)' };
const introductionFilters = { all: '1=1', ready: "e.status='family_accepted'", connected: "e.status='connected'" };

// Case-insensitive substring search across the given columns.
function searchClause(text, columns) {
  if (!text) return { sql: '1=1', params: [] };
  const pattern = '%' + text.toLocaleLowerCase('en-IN').replace(/[\\%_]/g, match => '\\' + match) + '%';
  return { sql: '(' + columns.map(column => `lower(coalesce(${column},'')) LIKE ? ESCAPE '\\'`).join(' OR ') + ')', params: columns.map(() => pattern) };
}

// Headline counts for the operations dashboard (GET /api/dashboard).
export const adminCounts = get => get(`SELECT
  (SELECT count(*) FROM requirements WHERE status NOT IN ${closed}) AS open_requests,
  (SELECT count(*) FROM professionals WHERE approved=0) AS profiles_to_review,
  (SELECT count(*) FROM enquiries WHERE status='family_accepted') AS ready_to_connect,
  (SELECT count(*) FROM incidents WHERE status<>'closed') AS safety_open,
  (SELECT count(*) FROM incidents WHERE status<>'closed' AND urgency='urgent') AS safety_urgent,
  (SELECT count(*) FROM payments WHERE status='reported') AS payments_to_check`);

export function operationsRoutes({ db, get, all }) {
  // Mirrors the client's former matching panel: candidates plus reasons when there are none.
  function matching(request, professionals, offset = 0) {
    const sameService = professionals.filter(p => p.category === request.category);
    const sameArea = sameService.filter(p => areaMatches(p, request));
    const candidates = sameArea.filter(p => p.approved && p.visible && availabilityOverlaps(p, request));
    // Whoever the family asked for comes first, unless they were already introduced for this request.
    const asked = request.requested_professional_id;
    let requested = null;
    if (asked) {
      const index = candidates.findIndex(p => p.user_id === asked);
      requested = get('SELECT 1 FROM enquiries WHERE requirement_id=? AND professional_id=?', request.id, asked) ? 'introduced'
        : index < 0 ? 'unavailable' : 'available';
      if (requested === 'available') candidates.unshift(...candidates.splice(index, 1));
    }
    return {
      requested, offset, moreMatches: candidates.length > offset + 25,
      candidates: candidates.slice(offset, offset + 25).map(p => ({ user_id: p.user_id, name: p.name, availability: p.availability, days: p.days, periods: p.periods,
        charges: p.charges, charges_unit: p.charges_unit })),
      busy: sameArea.filter(p => p.approved && p.visible && !candidates.includes(p)).length,
      pending: sameArea.filter(p => p.visible && !p.approved).length,
      paused: sameArea.filter(p => !p.visible).length,
      otherAreas: [...new Set(sameService.filter(p => p.approved && p.visible && !sameArea.includes(p)).map(areaText))]
    };
  }

  const queues = {
    // Founding 100 members who need a professional come first, because they were promised priority matching.
    requests(filter, search, offset) {
      const where = requestFilters[filter];
      const text = searchClause(search, ['r.category','r.city','r.locality','u.name',emailOf('u'),'u.phone','r.schedule','r.details']);
      const from = `FROM requirements r JOIN users u ON u.id=r.family_id WHERE ${where} AND ${text.sql}`;
      const total = get(`SELECT count(*) AS total ${from}`, ...text.params).total;
      const items = all(`SELECT r.*, u.name AS family_name, ${emailOf('u')} AS family_email, u.phone AS family_phone,
        (SELECT asked.name FROM users asked WHERE asked.id=r.requested_professional_id) AS requested_name,
        (SELECT i.member_id FROM founding_invitations i WHERE i.family_id=r.family_id AND i.member_id IS NOT NULL) AS founding_member,
        ${chosenPlan} ${from} ORDER BY (r.status IN ('submitted','declined') AND EXISTS (SELECT 1 FROM founding_invitations i WHERE i.family_id=r.family_id AND i.member_id IS NOT NULL)) DESC,r.id DESC LIMIT ? OFFSET ?`,
        ...text.params, pageSize, offset).map(row => ({ ...row, ...decoded(row) }));
      const needing = items.filter(item => ['submitted', 'declined'].includes(item.status));
      if (needing.length) {
        const categories = [...new Set(needing.map(item => item.category))];
        const professionals = withAreas(db, all(`SELECT p.*, u.name FROM professionals p JOIN users u ON u.id=p.user_id
          WHERE u.deleted_at IS NULL AND p.category IN (${categories.map(() => '?').join(',')}) ORDER BY p.user_id DESC`, ...categories));
        for (const item of needing) item.matching = matching(item, professionals);
      }
      return { items, total };
    },
    professionals(filter, search, offset) {
      const text = searchClause(search, ['u.name',emailOf('u'),'u.phone','p.category','p.city','p.locality','p.skills']);
      const from = `FROM professionals p JOIN users u ON u.id=p.user_id WHERE ${profileFilters[filter]} AND ${text.sql}`;
      const total = get(`SELECT count(*) AS total ${from}`, ...text.params).total;
      const items = withAreas(db, all(`SELECT p.*, u.name, ${emailOf('u')} AS email, u.phone, u.link_only ${from} ORDER BY p.user_id DESC LIMIT ? OFFSET ?`, ...text.params, pageSize, offset));
      const records = checkRecords(all, items.map(item => item.user_id));
      for (const item of items) item.checks = records.get(item.user_id);
      return { items, total };
    },
    introductions(filter, search, offset) {
      const text = searchClause(search, ['u.name','f.name','r.category','r.city','r.locality']);
      const from = `FROM enquiries e JOIN requirements r ON r.id=e.requirement_id JOIN users u ON u.id=e.professional_id JOIN users f ON f.id=r.family_id
        WHERE ${introductionFilters[filter]} AND ${text.sql}`;
      const total = get(`SELECT count(*) AS total ${from}`, ...text.params).total;
      const items = all(`SELECT e.*, r.category, r.city, r.locality, r.avail_days, r.avail_periods, r.schedule, r.budget, r.budget_unit,
        r.duration_minutes, u.name AS professional_name, u.phone AS professional_phone, (SELECT m.name FROM enquiries o JOIN users m ON m.id=o.professional_id WHERE o.id=e.relief_for) AS shares_with, f.name AS family_name, f.phone AS family_phone, coalesce(r.requested_professional_id=e.professional_id,0) AS asked_for ${from}
        ORDER BY e.status='family_accepted' DESC, e.id DESC LIMIT ? OFFSET ?`, ...text.params, pageSize, offset);
      const routines = routinesOf(all, items.filter(item => item.status === 'connected').map(item => item.id));
      for (const item of items) {
        item.routines = routines.filter(routine => routine.enquiry_id === item.id);
        item.days_taken = item.status === 'connected' ? daysTaken(all, item.id) : 0;
      }
      return { items:withRelief({ db, get, all }, items), total };
    }
  };
  const filters = { requests: requestFilters, professionals: profileFilters, introductions: introductionFilters };

  return {
    'POST /api/admin/matches': ({ user, body }) => {
      requireRole(user, 'admin');
      const id = integer(body, 'id', Number.MAX_SAFE_INTEGER);
      const offset = integer(body, 'offset', 1000000);
      const request = get(`SELECT r.*, (SELECT asked.name FROM users asked WHERE asked.id=r.requested_professional_id) AS requested_name
        FROM requirements r WHERE r.id=? AND r.status IN ('submitted','declined')`, id);
      if (!request) fail(404, 'Request unavailable.');
      const professionals = withAreas(db, all(`SELECT p.*,u.name FROM professionals p JOIN users u ON u.id=p.user_id
        WHERE u.deleted_at IS NULL AND p.category=? ORDER BY p.user_id DESC`, request.category));
      return {id, requested_professional_id:request.requested_professional_id, requested_name:request.requested_name, matching:matching({...request,...decoded(request)}, professionals, offset)};
    },
    'POST /api/admin/queue': ({ body, user }) => {
      requireRole(user, 'admin');
      const queue = body.queue;
      if (!Object.hasOwn(queues, queue)) fail(400, 'Choose a queue.');
      const filter = body.filter ?? 'all';
      if (typeof filter !== 'string' || !Object.hasOwn(filters[queue], filter)) fail(400, 'Choose a valid filter.');
      const search = typeof body.search === 'string' ? body.search.trim() : '';
      if (search.length > 100) fail(400, 'Use a shorter search.');
      const offset = body.offset === undefined ? 0 : integer(body, 'offset', 1_000_000);
      const { items, total } = queues[queue](filter, search, offset);
      return { items, total, offset, pageSize, hasMore: offset + items.length < total };
    }
  };
}
