// Where there are enough people, and where there are not: for each service and place, who can work at each time of
// the week, less those already booked for regular visits. It answers "who could step in?" before anyone has to.
import { cityName, dayParts, localityKey, weekdays } from '../../public/areas.js';
import { indiaDate } from '../../public/agreement-terms.js';
import { requireRole } from '../auth.mjs';
import { patternOf } from '../openings.mjs';
import { categories } from '../validation.mjs';

const india = 330 * 60_000;
const minute = 60_000;
const monday = Date.parse('2027-01-04T00:00:00Z') - india;
const cells = weekdays.length * dayParts.length;
// The times of the week a timetable touches, as "day * parts + part".
function touched({ days, start_minute, duration_minutes }) {
  const found = new Set();
  weekdays.forEach((_, index) => {
    if (!(days & (1 << index))) return;
    const start = monday + (index * 1440 + start_minute) * minute;
    const end = start + duration_minutes * minute;
    // One slice at a time, because a night runs into the next day.
    for (let time = start; time < end; time += 30 * minute) {
      const { avail_days, avail_periods } = patternOf(time, time + minute);
      found.add(Math.log2(avail_days) * dayParts.length + Math.log2(avail_periods));
    }
  });
  return found;
}

export function coverOf(all, now = Date.now()) {
  const people = new Map(all(`SELECT p.user_id AS id,u.name,p.category,p.city,p.avail_days,p.avail_periods FROM professionals p JOIN users u ON u.id=p.user_id
    WHERE p.approved=1 AND p.visible=1 AND u.deleted_at IS NULL AND coalesce(p.city,'')<>'' ORDER BY u.name,p.user_id`).map(row => [row.id, { ...row, places:new Set(), busy:new Set() }]));
  for (const { professional_id, locality_key } of all('SELECT professional_id,locality_key FROM professional_localities')) people.get(professional_id)?.places.add(locality_key);

  const places = new Map();
  const place = (category, city, locality) => {
    if (!category || !cityName(city)) return null;
    const key = [category, city, localityKey(locality)].join('|');
    if (!places.has(key)) places.set(key, { category, city, locality:locality ?? '', open:0, waiting:0, families:0, booked:new Set() });
    return places.get(key);
  };
  for (const { category, city, locality } of all('SELECT category,city,locality FROM open_areas')) for (const service of category ? [category] : categories) place(service, city, locality);
  for (const row of all("SELECT category,city,locality,count(*) AS n FROM requirements WHERE status IN ('submitted','declined') GROUP BY category,city,locality")) { const spot = place(row.category, row.city, row.locality); if (spot) spot.open += row.n; }
  for (const row of all('SELECT category,city,min(locality) AS locality,count(*) AS n FROM waiting_list WHERE told_at IS NULL GROUP BY category,city,locality_key')) { const spot = place(row.category, row.city, row.locality); if (spot) spot.waiting += row.n; }
  for (const row of all(`SELECT t.days,t.start_minute,t.duration_minutes,e.professional_id,r.family_id,r.category,r.city,r.locality FROM routines t JOIN enquiries e ON e.id=t.enquiry_id JOIN requirements r ON r.id=e.requirement_id
    WHERE t.status='active' AND (t.ends_on IS NULL OR t.ends_on>=?)`, indiaDate(now))) {
    const times = touched(row);
    for (const time of times) people.get(row.professional_id)?.busy.add(time);
    const spot = place(row.category, row.city, row.locality);
    if (!spot) continue;
    spot.families++;
    for (const time of times) spot.booked.add(time);
  }

  return [...places.values()].map(({ booked, ...spot }) => {
    const key = localityKey(spot.locality);
    const here = [...people.values()].filter(person => person.category === spot.category && person.city === spot.city && (!key || person.places.has(key)));
    const free = Array.from({ length:cells }, (_, cell) => {
      const day = Math.floor(cell / dayParts.length);
      const part = cell % dayParts.length;
      // Someone who has not said when they work is counted at any time, as in matching.
      return here.filter(person => (!person.avail_days || person.avail_days & (1 << day)) && (!person.avail_periods || person.avail_periods & (1 << part)) && !person.busy.has(cell)).length;
    });
    const alone = [...booked].filter(cell => !free[cell]).sort((a, b) => a - b);
    return { ...spot, people:here.map(({ id, name }) => ({ id, name })), free, booked:[...booked].sort((a, b) => a - b), alone, short:!here.length || alone.length > 0 || spot.open > 0 };
  }).sort((a, b) => Number(b.short) - Number(a.short) || (b.open + b.waiting + b.families) - (a.open + a.waiting + a.families) || a.category.localeCompare(b.category) || a.locality.localeCompare(b.locality));
}

export function coverRoutes({ all, now = Date.now }) {
  return {
    'POST /api/admin/cover': ({ user }) => {
      requireRole(user, 'admin');
      const places = coverOf(all, now());
      return { places:places.slice(0, 100), more:Math.max(0, places.length - 100) };
    }
  };
}
