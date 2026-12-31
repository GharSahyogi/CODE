// The Founding 100 discount and priority (src/business/founding-discount.mjs). Nothing changes until the founder sets it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { call, care, connect, join, professional, signInAdmin } from './scripts/test-app.mjs';

const admin = await signInAdmin();
const set = (discount, status) => call('admin/settings/save', { key:'founding', discount }, admin, status);
const dashboard = person => call('dashboard', undefined, person);
const ready = async enquiry => (await call('admin/agreements', {}, admin)).ready.find(item => item.id === enquiry);
const offer = (enquiry, extra, status) => call('admin/agreements/offer', { enquiry, title:'Dinners', price:'9000.50', period:'month', starts_on:'2027-01-04', ...extra }, admin, status);
async function member(name, slot) {
  const family = await join(name, 'family');
  const { url, invite_coupon:coupon } = (await call('admin/founding/list', {}, admin)).invitations[slot - 1];
  await call('founding/claim', { token:new URL(url).hash.slice(8), coupon, mobile:'98200000' + String(slot).padStart(2, '0'), locality:'Baner' }, family);
  return family;
}

test('it is off until the founder sets it, and only for members', async () => {
  const cook = await professional(admin, 'Discount Cook');
  const family = await member('First Member', 7);
  const guest = await join('Not A Member', 'family');
  const { enquiry } = await connect(admin, family, cook);
  assert.equal((await ready(enquiry)).discount, 0);
  assert.equal((await dashboard(family)).foundingDiscount, 0);
  await offer(enquiry, { discount:true, discount_percent:20 }, 409);

  for (const wrong of ['51', '-1', '2.5', 'lots']) await set(wrong, 400);
  await call('admin/settings/save', { key:'founding', discount:'20' }, family, 403);
  await set('20');
  assert.deepEqual([(await dashboard(family)).foundingDiscount, (await dashboard(guest)).foundingDiscount], [20, 0]);
  const other = await connect(admin, guest, cook);
  await offer(other.enquiry, { discount:true, discount_percent:20 }, 409);
  await offer(other.enquiry, {});
  assert.equal((await dashboard(guest)).agreements[0].price_paise, 900050);
});

test('the family accepts, and is charged, the price after the discount', async () => {
  const family = await member('Second Member', 8);
  const { enquiry } = await connect(admin, family, await professional(admin, 'Second Cook'));
  assert.equal((await ready(enquiry)).discount, 20);
  // The setting changed while the form was open, so the team has to look again.
  await offer(enquiry, { discount:true, discount_percent:25 }, 409);
  await offer(enquiry, { discount:true, discount_percent:'20', months:3, monthly_price:'4000' });
  const [offered] = (await dashboard(family)).agreements;
  assert.deepEqual([offered.price_paise, offered.full_price_paise, offered.discount_percent], [720040, 900050, 20]);
  assert.equal(offered.monthly_price_paise, 320000, 'the monthly price for stopping early has the discount too');
  await call('agreements/answer', { id:offered.id, revision:offered.revision, answer:'accept' }, family);

  // Changing or ending the discount never touches what a family has agreed to.
  await set('0');
  const [agreed] = (await dashboard(family)).agreements;
  assert.deepEqual([agreed.price_paise, agreed.discount_percent, agreed.status], [720040, 20, 'active']);
  // The team can also leave it out.
  await set('20');
  const third = await member('Third Member', 9);
  const pair = await connect(admin, third, await professional(admin, 'Third Cook'));
  await offer(pair.enquiry, {});
  const [plain] = (await dashboard(third)).agreements;
  assert.deepEqual([plain.price_paise, plain.full_price_paise, plain.discount_percent], [900050, null, null]);
});

test('members who need a professional come first in the queue', async () => {
  const family = await member('Early Member', 11);
  await call('requirements', care, family);
  for (const name of ['Later One', 'Later Two']) await call('requirements', care, await join(name, 'family'));
  const { items } = await call('admin/queue', { queue:'requests', filter:'needs' }, admin);
  assert.deepEqual([items[0].family_name, items[0].founding_member, items[1].founding_member], ['Early Member', 'GS-011', null]);
});
