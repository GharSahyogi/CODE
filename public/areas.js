// Shared area and availability rules for the server and the browser.
// The city list is a browsing and matching vocabulary, not a promise of staffed coverage.
// names: other names for the city itself. suburbs: places kept as a locality inside the city.
// pins: three-digit PIN prefixes, used only to suggest a city for an area that names none.
export const cities = [
  {id:'delhi-ncr', name:'Delhi NCR', names:['ncr','delhi','new delhi'],
    suburbs:['gurugram','gurgaon','noida','greater noida','ghaziabad','faridabad'], pins:['110','121','122','201']},
  {id:'mumbai', name:'Mumbai', names:['bombay'], suburbs:['navi mumbai','thane'], pins:['400','401']},
  {id:'bengaluru', name:'Bengaluru', names:['bangalore'], suburbs:[], pins:['560']},
  {id:'hyderabad', name:'Hyderabad', names:[], suburbs:['secunderabad'], pins:['500']},
  {id:'chennai', name:'Chennai', names:['madras'], suburbs:[], pins:['600']},
  {id:'kolkata', name:'Kolkata', names:['calcutta'], suburbs:['howrah'], pins:['700','711']},
  {id:'pune', name:'Pune', names:[], suburbs:['pimpri','chinchwad','pimpri chinchwad'], pins:['411','412']}
];

export const weekdays = [
  ['mon','Mon'], ['tue','Tue'], ['wed','Wed'], ['thu','Thu'], ['fri','Fri'], ['sat','Sat'], ['sun','Sun']
];
export const dayParts = [
  ['morning','Morning (6 am–12 pm)'], ['afternoon','Afternoon (12–5 pm)'],
  ['evening','Evening (5–9 pm)'], ['night','Night (9 pm–6 am)']
];

export const maxServedLocalities = 10;

// Comparison key: case, spacing and punctuation never decide a match ("Sector-56" = "sector 56").
export const localityKey = text => String(text ?? '').normalize('NFKC').toLocaleLowerCase('en-IN')
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// An area as someone typed it, with any PIN code written as six plain digits ("411 045" = "411045").
// Null when a PIN code can't be right: every Indian one has six digits and doesn't start with 0. This checks the form
// of the number, not whether India Post uses it. Small numbers in a list, such as "Phase 1, 2", are left alone.
export function tidyLocality(text) {
  const parts = String(text ?? '').split(/([,;])/);
  for (const [index, part] of parts.entries()) {
    const digits = part.replace(/[०-९]/g, digit => digit.charCodeAt(0) - 0x966).replace(/[\s-]/g, '');
    if (!/^\d+$/.test(digits) || (parts.length > 1 && digits.length < 4)) continue;
    if (!/^[1-9]\d{5}$/.test(digits)) return null;
    parts[index] = part.match(/^\s*/)[0] + digits;
  }
  return parts.join('').trim();
}
export const pinProblem = 'Enter a 6-digit PIN code, such as 411045, or the name of your locality.';

export const cityName = id => cities.find(city => city.id === id)?.name ?? '';

const isCityName = (city, key) => [city.name, ...city.names].some(name => localityKey(name) === key);

export function cityFromText(text) {
  const key = localityKey(text);
  if (/^\d{6}$/.test(key)) return cities.find(city => city.pins.includes(key.slice(0, 3)))?.id ?? '';
  return cities.find(city => isCityName(city, key) || city.suburbs.some(name => localityKey(name) === key))?.id ?? '';
}

export const isCity = text => cities.some(city => isCityName(city, localityKey(text)));

// Split a legacy free-text area such as "Sector 56, Gurugram" into a city and its localities.
// A part that only names the city ("Mumbai") is dropped; suburbs and PIN codes stay as localities.
export function inferArea(text) {
  const parts = String(text ?? '').split(/[,;/|]/).map(part => part.trim().replace(/\s+/g, ' ')).filter(Boolean);
  const city = parts.map(cityFromText).findLast(Boolean) ?? '';
  if (!city) return {city:'', localities:[]};
  return {city, localities:parts.filter(part => !isCity(part))};
}

export function maskFrom(values, choices) {
  const list = Array.isArray(values) ? values : values == null || values === '' ? [] : [values];
  let mask = 0;
  for (const value of list) {
    const index = choices.findIndex(([id]) => id === value);
    if (index < 0) return null;
    mask |= 1 << index;
  }
  return mask;
}
export const namesFrom = (mask, choices) => mask ? choices.filter((_, index) => mask & (1 << index)).map(([id]) => id) : [];

export function availabilityText(item) {
  const days = namesFrom(item.avail_days, weekdays);
  const parts = namesFrom(item.avail_periods, dayParts);
  if (!days.length || !parts.length) return '';
  const label = (ids, choices) => ids.map(id => choices.find(([value]) => value === id)[1].split(' (')[0]).join(', ');
  return label(days, weekdays) + ' · ' + label(parts, dayParts).toLocaleLowerCase('en-IN');
}

const inWords = words => words.length < 2 ? words.join('') : words.slice(0, -1).join(', ') + ' and ' + words.at(-1);
const everyWeek = {mon:'Mondays', tue:'Tuesdays', wed:'Wednesdays', thu:'Thursdays', fri:'Fridays', sat:'Saturdays', sun:'Sundays'};

// Day and time ids as part of a sentence: "on weekdays, in the evening". Empty when either is missing.
export function whenText({days = [], periods = []}) {
  const chosen = weekdays.map(([id]) => id).filter(id => days.includes(id));
  const parts = dayParts.map(([id]) => id).filter(id => periods.includes(id));
  if (!chosen.length || !parts.length) return '';
  const key = chosen.join();
  const on = chosen.length === 7 ? 'every day' : key === 'mon,tue,wed,thu,fri' ? 'on weekdays'
    : key === 'sat,sun' ? 'at weekends' : 'on ' + inWords(chosen.map(id => everyWeek[id]));
  return on + ', ' + (parts.length === dayParts.length ? 'at any time' : inWords(parts.map(id => id === 'night' ? 'at night' : 'in the ' + id)));
}

// Profile: {city, locality, localities:[names]}. Wanted: {city, locality}.
// Structured on both sides: same city, and the wanted locality is one the professional serves
// (a city-only search matches every locality in that city). Otherwise fall back to comparing area text.
export function areaMatches(profile, wanted) {
  const key = localityKey(wanted.locality);
  if (wanted.city && profile.city) {
    return wanted.city === profile.city && (!key || (profile.localities ?? []).some(name => localityKey(name) === key));
  }
  if (!key) return !wanted.city;
  return [profile.locality, ...(profile.localities ?? [])].some(name => localityKey(name) === key);
}

// Unstated availability (legacy records) never rules a match out; stated availability must overlap.
export function availabilityOverlaps(a, b) {
  if (!a.avail_days || !a.avail_periods || !b.avail_days || !b.avail_periods) return true;
  return (a.avail_days & b.avail_days) !== 0 && (a.avail_periods & b.avail_periods) !== 0;
}

// "Baner and Aundh in Pune". Profiles saved before cities existed only have their area text.
export const servesText = ({city, locality, localities}) => localities?.length
  ? inWords(localities) + (city ? ' in ' + cityName(city) : '') : areaText({city, locality});
export const areaText = item => [item.locality, item.city && cityName(item.city)].filter(Boolean).join(', ');
