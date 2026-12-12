// Structured cities, served localities and weekly availability for profiles and family requests.
// Kept apart from server.mjs so route and migration modules can adopt it unchanged.
import {
  cities, weekdays, dayParts, maxServedLocalities, localityKey, inferArea,
  maskFrom, namesFrom, areaMatches, availabilityOverlaps
} from './public/areas.js';

const columns = [
  ['requirements', 'city', 'TEXT'], ['requirements', 'avail_days', 'INTEGER'], ['requirements', 'avail_periods', 'INTEGER'],
  ['professionals', 'city', 'TEXT'], ['professionals', 'avail_days', 'INTEGER'], ['professionals', 'avail_periods', 'INTEGER']
];

export function migrateAreas(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS professional_localities (
    professional_id INTEGER NOT NULL REFERENCES professionals(user_id) ON DELETE CASCADE,
    locality_key TEXT NOT NULL, name TEXT NOT NULL,
    PRIMARY KEY (professional_id, locality_key)
  )`);
  const added = [];
  for (const [table, column, type] of columns) {
    if (!db.prepare(`PRAGMA table_info(${table})`).all().some(item => item.name === column)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
      added.push(table + '.' + column);
    }
  }
  // One-time backfill when the city columns first appear. Areas whose city can't be recognised stay
  // unstructured and keep matching on their text, exactly as before. Availability stays unstated.
  if (!added.includes('requirements.city')) return;
  db.exec('BEGIN IMMEDIATE');
  try {
    for (const row of db.prepare('SELECT id, locality FROM requirements').all()) {
      const {city, localities} = inferArea(row.locality);
      if (city) db.prepare('UPDATE requirements SET city=?, locality=? WHERE id=?').run(city, localities.join(', '), row.id);
    }
    for (const row of db.prepare('SELECT user_id, locality FROM professionals').all()) {
      const {city, localities} = inferArea(row.locality);
      if (!city) continue;
      db.prepare('UPDATE professionals SET city=? WHERE user_id=?').run(city, row.user_id);
      saveLocalities(db, row.user_id, localities.slice(0, maxServedLocalities));
    }
    db.exec('COMMIT');
  } catch (error) { db.exec('ROLLBACK'); throw error; }
}

function saveLocalities(db, professionalId, names) {
  db.prepare('DELETE FROM professional_localities WHERE professional_id=?').run(professionalId);
  for (const name of names) {
    db.prepare('INSERT OR IGNORE INTO professional_localities(professional_id, locality_key, name) VALUES (?,?,?)')
      .run(professionalId, localityKey(name), name);
  }
}

function fail(message) { throw Object.assign(new Error(message), { status: 400 }); }

function city(body) {
  if (body.city === undefined || body.city === '') return '';
  if (!cities.some(item => item.id === body.city)) fail('Choose a listed city.');
  return body.city;
}

function availability(body) {
  const days = maskFrom(body.days, weekdays);
  const periods = maskFrom(body.periods, dayParts);
  if (days === null || periods === null) fail('Choose valid days and times of day.');
  if (!days !== !periods) fail('Choose at least one day and one time of day, or leave both empty.');
  return {avail_days: days || null, avail_periods: periods || null};
}

function text(value, max) {
  if (typeof value !== 'string') return '';
  const result = value.trim().replace(/\s+/g, ' ');
  if (result.length > max) fail('Check the locality field.');
  return result;
}

// Family request: {city, locality, days, periods}. Clients that omit city send one area string as before.
export function requestArea(body) {
  const locality = text(body.locality, 100);
  if (!locality || !localityKey(locality)) fail('Check the locality field.');
  let chosen = city(body);
  let name = locality;
  if (!chosen) {
    const inferred = inferArea(locality);
    if (inferred.city && inferred.localities.length) [chosen, name] = [inferred.city, inferred.localities.join(', ')];
  }
  return {city: chosen || null, locality: name, ...availability(body)};
}

// Professional profile: {city, localities:[names] or "a, b", days, periods}, or legacy {locality}.
export function profileArea(body) {
  let chosen = city(body);
  let names;
  if (body.localities !== undefined) {
    const list = Array.isArray(body.localities) ? body.localities : typeof body.localities === 'string' ? body.localities.split(/[,;\n]/) : null;
    if (!list) fail('List the localities you serve.');
    names = list.map(item => text(item, 100)).filter(item => localityKey(item));
  } else {
    const locality = text(body.locality, 100);
    const inferred = chosen ? {city: chosen, localities: [locality]} : inferArea(locality);
    names = inferred.city ? inferred.localities : [locality];
    chosen ||= inferred.city;
    if (!localityKey(locality)) names = [];
  }
  names = names.filter((name, index) => names.findIndex(other => localityKey(other) === localityKey(name)) === index);
  if (!names.length) fail('Add at least one locality or PIN code you serve.');
  if (names.length > maxServedLocalities) fail(`List up to ${maxServedLocalities} localities.`);
  return {city: chosen || null, localities: names, locality: names.join(', ').slice(0, 100), ...availability(body)};
}

export function storeProfileArea(db, professionalId, area) {
  db.prepare('UPDATE professionals SET city=?, avail_days=?, avail_periods=? WHERE user_id=?')
    .run(area.city, area.avail_days, area.avail_periods, professionalId);
  saveLocalities(db, professionalId, area.city ? area.localities : []);
}

// Adds localities and decoded availability to rows that carry a professional's user_id.
export function withAreas(db, rows, idField = 'user_id') {
  const lookup = db.prepare('SELECT name FROM professional_localities WHERE professional_id=? ORDER BY rowid');
  return rows.map(row => ({...row, localities: lookup.all(row[idField]).map(item => item.name), ...decoded(row)}));
}
export const decoded = row => ({days: namesFrom(row.avail_days, weekdays), periods: namesFrom(row.avail_periods, dayParts)});

export function profileMatches(profile, wanted) {
  return areaMatches(profile, wanted) && availabilityOverlaps(profile, wanted);
}

// Search filter: {city, locality, days, periods}, all optional. Legacy clients send only locality text.
export function searchFilter(body) {
  const locality = text(body.locality, 100);
  let chosen = city(body);
  let name = locality;
  if (!chosen && locality) {
    const inferred = inferArea(locality);
    if (inferred.city) [chosen, name] = [inferred.city, inferred.localities.join(', ')];
  }
  return {city: chosen, locality: name, ...availability(body)};
}

// Localities served by reviewed, open profiles in a city: suggestions for consistent spelling.
export function knownLocalities(db, chosenCity) {
  if (!cities.some(item => item.id === chosenCity)) fail('Choose a listed city.');
  const rows = db.prepare(`SELECT min(l.name) AS name FROM professional_localities l
    JOIN professionals p ON p.user_id=l.professional_id
    WHERE p.city=? AND p.approved=1 AND p.visible=1 GROUP BY l.locality_key ORDER BY l.locality_key LIMIT 200`).all(chosenCity);
  return rows.map(row => row.name);
}
