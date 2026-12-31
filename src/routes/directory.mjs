import { areaMatches, availabilityOverlaps, servesText, whenText } from '../../public/areas.js';
import { publicChecks } from '../checks.mjs';
import { fail } from '../http.mjs';
import { requireRole } from '../auth.mjs';
import { categories, field, integer } from '../validation.mjs';
import { knownLocalities, profileMatches, searchFilter, withAreas } from '../areas.mjs';

// Who families can find and ask for: approved, open to introductions and published with their consent.
const listed = 'p.approved=1 AND p.visible=1 AND p.directory_consent_at IS NOT NULL';

// Checks that a family can ask for this professional, and explains what to change when they don't fit the request.
export const listedPerson = (db, all, id) => withAreas(db, all(`SELECT p.*,u.name FROM professionals p JOIN users u ON u.id=p.user_id WHERE p.user_id=? AND ${listed}`, id))[0];
export function requestedProfessional({ db, all }, id, service, wanted) {
  const person = listedPerson(db, all, id);
  if (!person) fail(409, 'This professional is no longer taking requests. Let our team choose someone, or pick another profile.');
  if (person.category !== service) fail(409, `${person.name} is listed under ${person.category.toLowerCase()}. Choose that service, or let our team choose someone.`);
  if (!areaMatches(person, wanted)) {
    fail(409, `${person.name} serves ${servesText(person)}. Enter one of those areas, or let our team choose someone.`);
  }
  if (!availabilityOverlaps(person, wanted)) {
    fail(409, `${person.name} is usually free ${whenText(person)}. Include one of those times, or let our team choose someone.`);
  }
  return person;
}

export function directoryRoutes({ db, all }) {
  return {
    'POST /api/directory/search': ({ body, user }) => {
      requireRole(user, 'family');
      const service = field(body,'category',80,true);
      if (service && !categories.includes(service)) fail(400, 'Choose a service category.');
      const wanted = searchFilter(body);
      const offset = integer(body,'offset',1000000);
      // Area and availability rules live in src/areas.mjs; pilot volumes allow filtering after the SQL query.
      const matches = withAreas(db, all(`SELECT p.user_id AS id,u.name,p.category,p.city,p.locality,p.experience,p.skills,
        p.availability,p.avail_days,p.avail_periods,p.openings_consent_at IS NOT NULL AS shares_openings FROM professionals p JOIN users u ON u.id=p.user_id
        WHERE ${listed} AND (?='' OR p.category=?)
        ORDER BY p.user_id DESC`, service, service), 'id').filter(profile => profileMatches(profile, wanted));
      const professionals = matches.slice(offset, offset + 12).map(({avail_days, avail_periods, ...profile}) => profile);
      const done = publicChecks(all, professionals.map(profile => profile.id));
      for (const profile of professionals) profile.checks = done.get(profile.id);
      return {professionals,total:matches.length,offset,hasMore:offset + professionals.length < matches.length};
    },

    // Localities served by reviewed, open profiles in a city, offered as spelling suggestions.
    'POST /api/localities': ({ body, user }) => {
      if (!user) fail(401, 'Sign in to continue.');
      return { localities: knownLocalities(db, body.city) };
    }
  };
}
