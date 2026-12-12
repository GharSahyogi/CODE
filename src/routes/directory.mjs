import { normalizeLocality } from '../../public/services.js';
import { fail } from '../http.mjs';
import { requireRole } from '../auth.mjs';
import { categories, field, integer } from '../validation.mjs';

export function directoryRoutes({ get, all }) {
  return {
    'POST /api/directory/search': ({ body, user }) => {
      requireRole(user, 'family');
      const service = field(body,'category',80,true);
      if (service && !categories.includes(service)) fail(400, 'Choose a service category.');
      const locality = normalizeLocality(field(body,'locality',100,true));
      const offset = integer(body,'offset',1000000);
      const conditions = `p.approved=1 AND p.visible=1 AND p.directory_consent_at IS NOT NULL
        AND (?='' OR p.category=?) AND (?='' OR normalize_locality(p.locality)=?)`;
      const params = [service,service,locality,locality];
      const total = get(`SELECT count(*) AS total FROM professionals p WHERE ${conditions}`, ...params).total;
      const professionals = all(`SELECT p.user_id AS id,u.name,p.category,p.locality,p.experience,p.skills,p.availability
        FROM professionals p JOIN users u ON u.id=p.user_id WHERE ${conditions}
        ORDER BY p.user_id DESC LIMIT 12 OFFSET ?`, ...params,offset);
      return {professionals,total,offset,hasMore:offset + professionals.length < total};
    }
  };
}
