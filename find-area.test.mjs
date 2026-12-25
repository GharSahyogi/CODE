import test from 'node:test';
import assert from 'node:assert/strict';
import { areaFrom, areaRoutes } from './src/find-area.mjs';

const answer = address => ({ ok:true, json:async () => ({ address }) });
const baner = { neighbourhood:'Baner Gaon', suburb:'Baner', city:'Pune', state_district:'Pune District', postcode:'411001' };
const setup = (reply = () => answer(baner)) => {
  const asked = [], waits = [];
  let time = 0;
  const find = areaRoutes({ now:() => time, wait:async ms => { waits.push(ms); time += ms; },
    request:async (url, options) => { asked.push({ url, options }); return reply(); } })['POST /api/area/find'];
  let person = 0;
  return { asked, waits, find:(latitude, longitude) => find({ req:{ socket:{ remoteAddress:'area-' + Math.random() + person++ } }, body:{ latitude, longitude } }) };
};

test('addresses become a listed city and a locality that searches can match', () => {
  for (const [address, city, locality, label] of [
    [baner, 'Pune', 'Baner', 'Baner, Pune, 411001'],
    [{ suburb:'Sector 18', city:'Noida', county:'Dadri', postcode:'201313' }, 'Delhi NCR', 'Sector 18', 'Sector 18, Noida, 201313'],
    [{ suburb:'Sector 61', county:'Sohna', state_district:'Gurgaon', postcode:'122011' }, 'Delhi NCR', 'Sector 61', 'Sector 61, Gurgaon, 122011'],
    [{ suburb:'Zone 8 Anna Nagar', city:'Chennai', postcode:'600040' }, 'Chennai', 'Anna Nagar', 'Anna Nagar, Chennai, 600040'],
    [{ suburb:'Sector III', city:'Bidhannagar', postcode:'700106' }, 'Kolkata', 'Sector III', 'Sector III, Bidhannagar, 700106'],
    [{ city:'Bengaluru', postcode:'560034' }, 'Bengaluru', '560034', 'Bengaluru, 560034'],
    [{ city:'Jaipur Municipal Corporation', postcode:'302018' }, '', 'Jaipur', 'Jaipur, 302018'],
    [undefined, '', '', '']
  ]) assert.deepEqual(areaFrom(address), { city, locality, label });
});

test('only a rounded position leaves the site, and answers are reused', async () => {
  const { asked, find } = setup();
  const [one, two] = await Promise.all([find(18.559012, 73.786812), find(18.559049, 73.786799)]);
  assert.deepEqual([one, two], [one, one]);
  assert.equal(asked.length, 1);
  assert.deepEqual([asked[0].url.searchParams.get('lat'), asked[0].url.searchParams.get('lon')], ['18.559', '73.787']);
  assert.deepEqual(Object.keys(asked[0].options.headers), ['User-Agent']);
});

test('lookups are at least a second apart, and a crowd is turned away', async () => {
  const { asked, waits, find } = setup();
  const results = await Promise.allSettled([1, 2, 3, 4, 5].map(step => find(18 + step / 10, 73.7)));
  assert.deepEqual(results.map(result => result.status), ['fulfilled', 'fulfilled', 'fulfilled', 'fulfilled', 'rejected']);
  assert.equal(results[4].reason.status, 503);
  assert.equal(asked.length, 4);
  assert.ok(waits.length === 3 && waits.every(ms => ms >= 1000));
});

test('a failed lookup is tried again next time; nonsense and other countries are never sent', async t => {
  t.mock.method(console, 'error', () => {});
  let down = true;
  const { asked, find } = setup(() => down ? { ok:false, status:502 } : answer(baner));
  await assert.rejects(find(18.559, 73.787), { status:503 });
  down = false;
  assert.equal((await find(18.559, 73.787)).locality, 'Baner');
  assert.equal(asked.length, 2);
  for (const bad of [[undefined, 73], ['18.5', 73], [NaN, 73], [91, 73]]) await assert.rejects(find(...bad), { status:400 });
  assert.deepEqual(await find(51.5, -0.12), { city:'', locality:'', label:'' });
  assert.equal(asked.length, 2);
});
