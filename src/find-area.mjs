// Turns a phone's or computer's position into the name of an area, for "Use current location".
// OpenStreetMap's public service names the place. It allows one request a second in total and asks callers to say who
// they are (AREA_LOOKUP_AGENT), so requests wait in line and answers are kept. AREA_LOOKUP_URL points to another
// Nominatim server when the site outgrows it. It is told only a rounded position, never who is asking.
import { cityFromText, cityName, isCity, tidyLocality } from '../public/areas.js';
import { fail, limitAreaLookups } from './http.mjs';

const mostKept = 1000;
const mostWaiting = 4;

const plain = text => String(text ?? '').replace(/\s+(?:(?:Greater )?Municipal Corporation|City Corporation|District)$/i, '').trim();

// {city, locality, label}: city is a listed city's name or empty, locality is what goes in the field.
export function areaFrom(address = {}) {
  const pin = /^[1-9]\d{5}$/.test(address.postcode ?? '') ? address.postcode : '';
  const towns = [address.city, address.town, address.municipality, address.county, address.state_district].map(plain).filter(Boolean);
  const city = cityName([...towns, pin].map(cityFromText).find(Boolean) ?? '');
  // The town as people know it: "Noida" inside Delhi NCR, or the city itself where it isn't listed.
  const town = towns.find(name => cityFromText(name)) ?? towns[0] ?? '';
  const part = [address.suburb, address.neighbourhood, address.quarter, address.village, address.hamlet]
    .map(name => plain(name).replace(/^(?:Zone|Ward) \d+\s+(?=\D)/i, '')).find(name => name && !isCity(name)) ?? '';
  const unique = names => [...new Set(names.filter(Boolean))].join(', ');
  // Searches compare the locality alone, so a listed city isn't repeated in it.
  const locality = tidyLocality((city ? part || pin || (isCity(town) ? '' : town) : unique([part, town]) || pin).slice(0, 100)) ?? '';
  return { city, locality, label:unique([part, town || city, pin]) };
}

export function areaRoutes({ request = fetch, now = Date.now, wait = ms => new Promise(resolve => setTimeout(resolve, ms)) } = {}) {
  const kept = new Map();
  let line = Promise.resolve();
  let waiting = 0;
  let last = -Infinity;

  async function ask(latitude, longitude) {
    const pause = last + 1100 - now();
    if (pause > 0) await wait(pause);
    last = now();
    const url = new URL(process.env.AREA_LOOKUP_URL || 'https://nominatim.openstreetmap.org/reverse');
    url.search = new URLSearchParams({ format:'jsonv2', lat:latitude, lon:longitude, zoom:'16', addressdetails:'1', 'accept-language':'en' });
    const response = await request(url, { redirect:'error', signal:AbortSignal.timeout(6000),
      headers:{ 'User-Agent':process.env.AREA_LOOKUP_AGENT || 'home-services-area-lookup/1.0' } });
    if (!response.ok) throw new Error(`Area lookup failed (HTTP ${response.status}).`);
    return areaFrom((await response.json()).address);
  }

  return {
    'POST /api/area/find': async ({ req, body }) => {
      limitAreaLookups(req);
      const { latitude, longitude } = body;
      if (![latitude, longitude].every(Number.isFinite) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) fail(400, 'We couldn’t read your location.');
      // Outside India there is nothing to look up.
      if (latitude < 6 || latitude > 38 || longitude < 68 || longitude > 98) return { city:'', locality:'', label:'' };
      // About 100 metres: enough for the area, not the home.
      const place = [latitude.toFixed(3), longitude.toFixed(3)];
      const key = place.join();
      let answer = kept.get(key);
      if (!answer) {
        if (waiting >= mostWaiting) fail(503, 'We couldn’t look up your area just now.');
        waiting++;
        answer = line.then(() => ask(...place)).finally(() => { waiting--; });
        line = answer.catch(() => {});
        kept.set(key, answer);
        if (kept.size > mostKept) kept.delete(kept.keys().next().value);
      }
      try { return await answer; }
      catch (error) {
        if (kept.get(key) === answer) {
          kept.delete(key);
          console.error(error.message);
        }
        fail(503, 'We couldn’t look up your area just now.');
      }
    }
  };
}
