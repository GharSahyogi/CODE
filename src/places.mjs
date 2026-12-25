// Where a visit happens, and how the two sides reach each other on the day.
// A family gives an address for one request. A professional sees it only while a visit to that family is booked:
// it goes when the visit is complete or cancelled, or a day after it should have ended. Phone numbers are shown
// to the other side only when their owner has chosen that. The team can always see both.
import { requireRole } from './auth.mjs';
import { fail } from './http.mjs';
import { notifier } from './notifications.mjs';
import { field, recordId } from './validation.mjs';

const day = 86_400_000;
const booked = `FROM visits v JOIN enquiries e ON e.id=v.enquiry_id JOIN requirements r ON r.id=e.requirement_id`;

// Adds the address and numbers that this person may see to their list of visits.
export function withPlaces(all, user, visits, now = Date.now()) {
  const mine = { family:'r.family_id=?', professional:'e.professional_id=?', admin:'1=1' }[user.role];
  const rows = new Map(all(`SELECT v.id,pl.address,pl.directions,pl.share_phone,f.name AS family_name,f.phone AS family_phone,p.phone AS professional_phone,w.phone_consent_at
    ${booked} JOIN users f ON f.id=r.family_id JOIN users p ON p.id=e.professional_id LEFT JOIN professionals w ON w.user_id=p.id LEFT JOIN visit_places pl ON pl.requirement_id=r.id
    WHERE v.status='confirmed' AND v.ends_at>? AND ${mine}`, now - day, ...(user.role === 'admin' ? [] : [user.id])).map(row => [row.id, row]));
  return visits.map(visit => {
    const row = rows.get(visit.id);
    if (!row) return visit;
    const place = row.address ? { address:row.address, directions:row.directions } : null;
    const shown = { place };
    if (user.role === 'family') {
      if (place) place.share_phone = row.share_phone === 1;
      if (row.phone_consent_at && row.professional_phone) shown.professional_phone = row.professional_phone;
    } else if (user.role === 'professional') {
      if (place) Object.assign(place, { family_name:row.family_name }, row.share_phone && row.family_phone ? { family_phone:row.family_phone } : {});
    } else Object.assign(shown, { family_name:row.family_name, family_phone:row.family_phone, professional_phone:row.professional_phone });
    return { ...visit, ...shown };
  });
}
// The address a family used last, to start the next one from.
export const lastPlace = (all, family) => all(`SELECT pl.address,pl.directions,pl.share_phone FROM visit_places pl JOIN requirements r ON r.id=pl.requirement_id
  WHERE r.family_id=? ORDER BY pl.updated_at DESC,pl.requirement_id DESC LIMIT 1`, family)[0] ?? null;

export function placeRoutes(deps) {
  const { get, all, run, transaction, audit, now = Date.now } = deps;
  const notices = notifier(deps);
  function ownRequest(body, user) {
    requireRole(user, 'family');
    const request = get("SELECT id FROM requirements WHERE id=? AND family_id=? AND status='connected'", recordId(body, 'request'), user.id);
    if (!request) fail(404, 'You can add an address once you’re connected with a professional.');
    return request.id;
  }
  return {
    'POST /api/visits/place': ({ body, user }) => {
      transaction(() => {
        const id = ownRequest(body, user);
        const address = field(body, 'address', 300);
        const directions = field(body, 'directions', 300, true);
        const share = body.sharePhone === true ? 1 : 0;
        if (address.length < 8) fail(400, 'Write the full address, so they can find you.');
        if (share && !user.phone) fail(409, 'Add your mobile number first.');
        const before = get('SELECT address,directions,share_phone FROM visit_places WHERE requirement_id=?', id);
        run(`INSERT INTO visit_places(requirement_id,address,directions,share_phone,updated_at) VALUES (?,?,?,?,?)
          ON CONFLICT(requirement_id) DO UPDATE SET address=excluded.address,directions=excluded.directions,share_phone=excluded.share_phone,updated_at=excluded.updated_at`,
          id, address, directions, share, now());
        audit(user.id, 'visit_place_saved', id);
        if (before?.address === address && before.directions === directions) return;
        for (const { professional_id } of all(`SELECT DISTINCT e.professional_id ${booked} WHERE r.id=? AND v.status='confirmed' AND v.ends_at>?`, id, now())) notices.notify(professional_id, 'visit_place_saved', id);
      });
    },
    'POST /api/visits/place/remove': ({ body, user }) => {
      transaction(() => {
        const id = ownRequest(body, user);
        if (run('DELETE FROM visit_places WHERE requirement_id=?', id).changes) audit(user.id, 'visit_place_removed', id);
      });
    },
    // Its own choice, so changing it never sends the profile back for review.
    'POST /api/profile/phone': ({ body, user }) => {
      requireRole(user, 'professional');
      if (typeof body.enabled !== 'boolean') fail(400, 'Choose whether to show your number.');
      transaction(() => {
        if (!get('SELECT 1 FROM professionals WHERE user_id=?', user.id)) fail(409, 'Create your profile first.');
        if (body.enabled && !user.phone) fail(409, 'Add your mobile number first.');
        run('UPDATE professionals SET phone_consent_at=? WHERE user_id=?', body.enabled ? new Date(now()).toISOString() : null, user.id);
        audit(user.id, body.enabled ? 'phone_shared' : 'phone_hidden', user.id);
      });
    }
  };
}
