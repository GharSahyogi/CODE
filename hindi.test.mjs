import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { call, care, connect, delivery, join, password, professional, request, signInAdmin } from './scripts/test-app.mjs';
import { translate, inHindi } from './public/translate.js';
import { lines, patterns } from './public/hindi.js';
import { services } from './public/services.js';
import { checks } from './public/checks.js';
import { statuses } from './public/components.js';
import { concerns } from './public/care-view.js';
import { notificationKinds, notificationMessage } from './src/notifications.mjs';
import { pushText } from './src/push.mjs';

const source = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const files = folder => readdirSync(new URL(folder, import.meta.url)).filter(name => name.endsWith('.mjs')).map(name => folder + name);

test('composed sentences read correctly in Hindi', () => {
  for (const [english, hindi] of Object.entries({
    'Mon, 28 Dec, 2026, 6:00 pm – 7:30 pm IST':'सोम, 28 दिसंबर, 2026, शाम 6:00 – शाम 7:30 IST',
    '3 weekly visits through Mon, 18 Jan, 2027':'सोम, 18 जनवरी, 2027 तक 3 साप्ताहिक विज़िट',
    // Safari leaves out the comma before the year, and may use a narrow space before am and pm.
    '3 weekly visits through Mon, 18 Jan 2027':'सोम, 18 जनवरी 2027 तक 3 साप्ताहिक विज़िट',
    'Mon, 4 Jan 2027, 6:00\u202fpm – 7:30\u202fPM IST':'सोम, 4 जनवरी 2027, शाम 6:00 – शाम 7:30 IST',
    'Move only the visit from Sun, 27 Dec, 2026, 9:00 am – 10:00 am IST to Mon, 28 Dec, 2026, 12:00 pm – 1:00 pm IST?':'सिर्फ़ रवि, 27 दिसंबर, 2026, सुबह 9:00 – सुबह 10:00 IST वाली विज़िट को सोम, 28 दिसंबर, 2026, दोपहर 12:00 – दोपहर 1:00 IST पर करें?',
    'With Asha Pillai, Request #1, Visit #2, Weekly series #2':'Asha Pillai के साथ, रिक्वेस्ट #1, विज़िट #2, साप्ताहिक #2',
    '20 visits a month, 1 hr 30 min each visit, 7 days’ notice to stop':'20 विज़िट प्रति महीना, हर विज़िट 1 घंटा 30 मिनट, बंद करने के लिए 7 दिन पहले बताना होगा',
    'Accept “Dinners, weekdays” at ₹9,000 per month, starting 25 Dec 2026?':'“Dinners, weekdays” मंज़ूर करें? कीमत: ₹9,000 प्रति महीना, शुरू: 25 दिसंबर 2026',
    'This takes over from your visits on Every day, 6:00 pm – 7:30 pm.':'यह इन विज़िट की जगह लेगा: हर दिन, शाम 6:00 – शाम 7:30।',
    'Mon, 11 Jan; Tue, 12 Jan':'सोम, 11 जनवरी; मंगल, 12 जनवरी',
    '18 more booked visits until Fri, 29 Jan, 2027':'शुक्र, 29 जनवरी, 2027 तक 18 और पक्की विज़िट',
    '₹60,000 for 3 months':'3 महीने के ₹60,000', 'Accept “Dinners, weekdays” at ₹60,000 for 3 months, starting 25 Dec 2026?':'“Dinners, weekdays” मंज़ूर करें? कीमत: 3 महीने के ₹60,000, शुरू: 25 दिसंबर 2026',
    'Pay ₹9,000 by UPI':'UPI से ₹9,000 दें', '₹2,000, Bank transfer, 25 Dec 2026, reference 512':'₹2,000, बैंक ट्रांसफ़र, 25 दिसंबर 2026, नंबर 512',
    '4 years of experience, ₹100 per visit':'4 साल का अनुभव, ₹100 प्रति विज़िट',
    'Cooking on Mondays and Wednesdays, in the morning and at night.':'खाना बनाना: सोमवार और बुधवार, सुबह और रात।',
    'Open in Baner and Aundh in Pune; all of Mumbai.':'यहाँ उपलब्ध: Baner और Aundh, पुणे; पूरा मुंबई।',
    '12–5 pm':'दोपहर 12–शाम 5', '9 pm–6 am':'रात 9–सुबह 6', 'Mon, Tue (evening)':'सोम, मंगल (शाम)', 'Updates (99+)':'अपडेट (99+)',
    'UPI, 25 Dec 2026, reference UPI-0001':'UPI, 25 दिसंबर 2026, नंबर UPI-0001'
  })) assert.equal(translate(english), hindi, english);
  assert.equal(inHindi(' in Baner, Pune'), ' (Baner, पुणे)', 'the space beside other text stays');
});

test('names and unknown sentences are never half translated', () => {
  assert.equal(translate('Welcome, May'), 'नमस्ते, May');
  assert.equal(translate('Request Asha Pillai'), 'Asha Pillai से मदद माँगें');
  for (const text of ['Please come to the house on Monday', 'She was kind, and on time', 'Visit us in the morning', 'x'.repeat(5000), 'With '.repeat(500)]) assert.equal(inHindi(text), text);
});

test('changed plans, start dates and early cancelling read correctly in Hindi', () => {
  for (const text of ['About ₹6,500 a month', 'No open times from your start date in the next two weeks. Continue without one, and agree a time together.', 'Cancelled before it started',
    'No open times of this length in the next two weeks. Continue without one, and agree a time together.', 'It hasn’t started yet, so it stops at once and you owe nothing. Any visits already booked are cancelled.',
    'Cancel this subscription before it starts? You owe nothing.']) assert.doesNotMatch(inHindi(text), /[A-Za-z]{2}/, text);
});

test('translations keep every gap and are stable', () => {
  const gaps = text => [...text.matchAll(/\{[=~#]?(\d)\}/g)].map(match => match[1]).sort().join();
  for (const [english, hindi] of Object.entries(patterns)) assert.equal(gaps(hindi), gaps(english), english);
  for (const [english, hindi] of Object.entries(lines)) {
    assert.ok(hindi.trim(), english);
    assert.equal(inHindi(hindi), hindi, 'a translated line must not change again: ' + english);
  }
});

test('everything on the service list, checks and statuses has a translation', () => {
  const texts = [
    ...services.flatMap(({ name, summary, description, chooseFor, includes, excludes, prepare, compare }) => [name, summary, description, chooseFor, prepare, compare?.text, ...includes, ...excludes]),
    ...checks.flatMap(({ name, done, bring }) => [name, done, bring]), ...Object.values(statuses), ...Object.values(concerns)
  ].filter(Boolean);
  assert.deepEqual(texts.filter(text => translate(text) === null), []);
});

test('every update that families and professionals receive has a translation', () => {
  const code = [...files('./src/'), ...files('./src/business/'), ...files('./src/routes/')].map(source).join('\n');
  // Sent with admins(), or by the reminders meant for the team.
  const team = new Set([...[...code.matchAll(/admins\(([^;]*)/g)].flatMap(match => [...match[1].matchAll(/'([a-z_]+)'/g)].map(kind => kind[1])),
    ...notificationKinds.filter(kind => kind.startsWith('team_'))]);
  const others = notificationKinds.filter(kind => !team.has(kind));
  assert.ok(others.length > 35);
  assert.deepEqual(others.filter(kind => translate(notificationMessage(kind)) === null), []);
  assert.equal(pushText('safety_progress', 'hi'), 'आपके लिए एक नया अपडेट है।');
});

// Said only to administrators, to people registering a Founding 100 card, or to programs. Administrators work in English.
const englishOnly = new Set(`Administrator accounts cannot be deleted here.|Administrator accounts have no personal records to download.|Send a JSON request.|Action unavailable.|Invalid JSON request.|Invalid request.|Invalid session token.|Page unavailable.
Choose a connected family and professional.|Choose a listed policy.|Choose a listed setting.|Choose a payment or a refund.|Choose a plan for this service.|Choose a status.|Choose yes or no.|Enter a number of months from 1 to 120, or leave it empty.|Choose someone on the team.|Choose publish, hide or retire.|Choose who can see the note.
Choose whether the price is per visit, week or month.|Choose whether the professional is paid per visit, hour or month.|Choose whether to use sign-in codes.|Confirm that you have read this and approve it.|Confirm that you want to clear these records.|Cancel the refund for this agreement first.
Enter a UPI ID such as name@bank, or leave it empty.|Enter a price of at least ₹1.|Finish these first: |Only an active agreement can be ended.|Only an offer that is waiting for an answer can be withdrawn.|Payment unavailable.|Plan unavailable.|Area unavailable.|Add up to 50 localities at a time.
Record payments once the family has accepted the agreement.|Save the draft first.|Someone else changed this draft. Refresh before saving, and copy your text first.|Someone else changed this plan. Refresh before saving.|Someone else updated this report. Refresh and read the latest notes.
The end cannot be before the start.|The last day cannot be before the start.|The numbers changed. Look at the preview again before clearing.|There is already an agreement here. End or withdraw it first.|This draft changed. Read it again before publishing.|This plan changed. Read it again before publishing.|This entry is already cancelled.
This payment has already been dealt with.|Write what was decided before closing this.|The extra part cannot be more than the refund.|That is more than this family has paid. If part of it is extra from us, enter that part under “Extra”.|Choose what this refund is for.|Enter the monthly price for the same care. The family pays by it if they stop the package early.|The monthly price can’t be less than a month of the package costs.|Take an amount off once the family has accepted the agreement.|That is more than we have charged them.|Entry unavailable.|They haven’t paid that much ahead, so this would leave them owing it. If they don’t have to pay for some visits, choose that instead.|That is more than we have charged them. Record what they paid ahead as its own refund.|Only the team can resolve a request.|Choose open or resolved.|Withdraw the current proposal before choosing again.|This professional is no longer available.|Profile unavailable.|Professional unavailable.
These answers were already deleted.|This message was already deleted.|Choose an approved, available profile in the same service and locality, with overlapping availability.|This request cannot receive a new introduction.|Administrator unavailable.|An account already uses this email. Invite a different address for team work.|An account already uses this email.|Ask another administrator to remove you.
Change your own sign-in code in Account settings.|Sign-in codes are already off for this person.|This account uses sign-in codes. Sign in on the website.|This invitation has expired or was already used. Ask for a new one.|This invitation is no longer open.|Verify your email first, so the codes reach you.|That code is incorrect or has expired. Sign in again to get a new one.
Online payment isn’t available yet.|Signature does not match.|The amount does not match the order.|Unknown order.|Finish these checks first: |Choose a listed report.|This person signs in with their own email and password.|This link is no longer open.|Agree these days with the professional first.|This family has nothing left to pay.|You already reminded this family today.|Choose a month that has started.|This has already been dealt with.
Enter what they are paid for each visit or hour, or leave it empty.|Finish this professional’s checks before asking them.|The Founding 100 discount for this family changed. Refresh and check the price.|Save the English draft first.|Enter a discount from 0 to 50 percent.|One price can cover 2 to 12 months. Choose Month, or leave the number of months empty.`.split(/[|\n]/));
test('every message families and professionals can get when something goes wrong has a translation', () => {
  const skipped = ['./src/business/team.mjs', './src/business/copies.mjs', './src/business/reports.mjs', './src/business/attendance.mjs', './src/business/policy-drafts.mjs', './src/routes/operations.mjs', './src/checks.mjs'];
  const messages = [...files('./src/'), ...files('./src/business/'), ...files('./src/routes/')].filter(path => !skipped.includes(path))
    .flatMap(path => [...source(path).matchAll(/fail\((?:\d+, *)?'((?:[^'\\]|\\.)*)'/g)].map(match => match[1]))
    .filter(text => !['Check the ', 'Enter a number for '].includes(text));
  assert.ok(messages.length > 150);
  const missing = [...new Set(messages)].filter(text => translate(text) === null && !englishOnly.has(text));
  assert.deepEqual(missing, [], 'add these to public/hindi.js, or to englishOnly if only administrators see them');
  for (const name of ['name', 'locality', 'schedule', 'details', 'skills', 'availability', 'message', 'reference', 'budget', 'charges', 'experience', 'language', 'address', 'directions']) {
    assert.ok(translate(`Check the ${name} field.`), name);
  }
});

test('pages come in the language chosen on the device', async () => {
  const english = await request('/services/cooking');
  assert.match(english.text, /<html lang="en">/);
  assert.match(english.headers.vary, /Cookie/);
  const chosen = await request('/services/cooking?lang=hi');
  assert.match(chosen.headers['set-cookie'], /^lang=hi; Path=\/; Max-Age=31536000; SameSite=Lax$/);
  assert.match(chosen.text, /<html lang="hi">[\s\S]*<h1>खाना बनाना<\/h1>/);
  assert.notEqual(chosen.headers.etag, english.headers.etag);
  const hindi = await request('/', {cookie:'gs_other=1; lang=hi'});
  assert.match(hindi.text, /घर पर नियमित मदद, <span[^>]*>एक मासिक कीमत पर।/);
  assert.match(hindi.text, /data-city="Pune">पुणे/);
  assert.match(hindi.text, /href="\?lang=en"[^>]*>English</);
  assert.equal((await request('/', {cookie:'lang=hi'})).headers['set-cookie'], undefined);
  assert.match((await request('/', {cookie:'lang=fr'})).text, /<html lang="en">/);
  assert.match((await request('/?lang=<script>')).text, /<html lang="en">/);
  // Legal wording stays in English, and says so.
  const terms = await request('/terms', {cookie:'lang=hi'});
  assert.match(terms.text, /यह जानकारी अभी सिर्फ़ अंग्रेज़ी में है।[\s\S]*<article class="editorial-prose" data-own lang="en"><h2>Subscriptions and introductions/);
  const missing = await request('/nothing-here', {cookie:'lang=hi', headers:{accept:'text/html'}});
  assert.deepEqual([missing.status, /यह पेज नहीं मिला/.test(missing.text)], [404, true]);
});

test('an account keeps its language for emails and codes, and administrators work in English', async () => {
  const admin = await signInAdmin();
  const family = await join('Hindi Family', 'family');
  assert.equal((await call('session', undefined, family)).user.language, null);
  await call('account/language', {language:'fr'}, family, 400);
  await call('account/language', {language:'hi'}, undefined, 401);
  await call('account/language', {language:'hi'}, admin, 403);
  await call('account/language', {language:'hi'}, family);
  assert.equal((await call('session', undefined, family)).user.language, 'hi');
  assert.equal((await call('account/export', undefined, family)).account.language, 'hi');

  await call('account/email/send-code', {}, family);
  const {code, text} = delivery.outbox.at(-1);
  assert.equal(text, `GharSahyogi ईमेल की पुष्टि का आपका कोड ${code} है। यह 15 मिनट तक चलेगा। अगर आपने नहीं मँगाया, तो इसे अनदेखा करें।`);
  await call('account/email/verify', {code}, family);

  const {sendNotificationEmails} = await import('./server.mjs');
  await connect(admin, family, await professional(admin, 'Hindi Helper'), care);
  await sendNotificationEmails();
  const [notice] = delivery.outbox.filter(item => item.kind === 'notice' && item.to === 'hindi.family@example.test');
  assert.equal(notice.subject, 'GharSahyogi से अपडेट');
  assert.equal(notice.text, 'आपके लिए एक प्रोफ़ेशनल तैयार हैं। उनकी जाँच देखें और तय करें।\n\nअपने अपडेट देखें: https://gharsahyogi.in/#updates\n\nये ईमेल अकाउंट सेटिंग में बंद कर सकते हैं।');

  // Forgetting a password sends the code in the same language.
  await call('password/forgot', {email:'hindi.family@example.test'});
  await new Promise(resolve => setImmediate(resolve));
  assert.match(delivery.outbox.at(-1).text, /^GharSahyogi पासवर्ड बदलने का आपका कोड \d{6} है।/);
  await call('account/delete', {password, confirm:'DELETE'}, family);
});

test('the Founding 100 invitation is in Hindi, from the page to its problems', async () => {
  const hindi = await request('/founding-100?lang=hi');
  assert.match(hindi.text, /<html lang="hi">[\s\S]*आपका Founding 100 निमंत्रण खुल रहा है…/);
  assert.match(hindi.text, /href="\?lang=en"/);
  assert.match((await request('/founding-100')).text, /<html lang="en">[\s\S]*Opening your Founding 100 invitation/);
  // Everything a family can be told while claiming a place. The team's own actions come after these.
  const [claiming] = source('./founding.mjs').split("if (path === '/api/admin/founding/benefits')");
  const problems = [...claiming.matchAll(/fail\(\d+, '([^']+)'\)/g)].map(match => match[1]).filter(text => !['Sign in to manage invitations.', 'This action is unavailable for your account.'].includes(text));
  assert.ok(problems.length > 12);
  // What the page itself says: titles, leads, labels, headings and buttons that are written as whole lines.
  const page = source('./public/founding.js');
  const said = [...page.matchAll(/(?:title|lead|note): '([^']+)'/g), ...page.matchAll(/<(?:h2|p|button[^>]*|span|a [^>]*)>([A-Z][^<>$`]+)</g), ...page.matchAll(/placeholder="([^"$]+)"/g)].map(match => match[1].trim());
  assert.ok(said.length > 35);
  const {benefits} = await call('founding/visit', {token:new URL((await call('admin/founding/list', {}, await signInAdmin())).invitations[0].url).hash.slice(8)});
  const wanted = [...problems, ...said, ...benefits.flatMap(({title, description}) => [title, description])];
  assert.deepEqual([...new Set(wanted)].filter(text => translate(text) === null), []);
});

test('plans show the team’s Hindi where there is some, and English where there is not', async () => {
  const admin = await signInAdmin();
  const plan = {category:'Cooking', name:'Weekday dinners', summary:'Dinner at home', includes:'Cooking\nTidying', price:'9000', period:'month', name_hi:'रोज़ का खाना', summary_hi:'', includes_hi:'- खाना बनाना\n- सफ़ाई'};
  await call('admin/plans/save', plan, admin);
  const {id, revision, name_hi} = (await call('admin/plans', {}, admin)).plans.at(-1);
  assert.equal(name_hi, 'रोज़ का खाना');
  await call('admin/plans/status', {id, status:'published', revision}, admin);
  const hindi = (await request('/plans', {cookie:'lang=hi'})).text;
  assert.match(hindi, /<span data-own>रोज़ का खाना<\/span>/);
  assert.match(hindi, /<li>सफ़ाई<\/li>/);
  assert.match(hindi, /<span data-own>Dinner at home<\/span>/, 'the part without Hindi');
  assert.doesNotMatch((await request('/plans')).text, /रोज़ का खाना/);
  const catalog = async cookie => JSON.parse((await request('/api/catalog', {cookie})).text).plans.find(item => item.id === id);
  assert.deepEqual([(await catalog()).name, (await catalog('lang=hi')).name, 'name_hi' in await catalog('lang=hi')], ['Weekday dinners', 'रोज़ का खाना', false]);
});

test('a policy published with Hindi is read in Hindi, and one without says it is in English', async () => {
  const admin = await signInAdmin();
  const text = '## Stopping\n\nYou can stop at any time from your dashboard, by {business}.';
  const hindiText = '## बंद करना\n\nआप कभी भी अपने डैशबोर्ड से बंद कर सकते हैं। {business}\n\n' + 'यह नियम सबके लिए है। '.repeat(400);
  const draft = async () => (await call('admin/policies', {}, admin)).policies.find(item => item.kind === 'cancellation');
  await call('admin/policies/save', {kind:'cancellation', revision:0, language:'hi', body:hindiText}, admin, 409);
  await call('admin/policies/save', {kind:'cancellation', revision:0, body:text}, admin);
  assert.ok(Buffer.byteLength(hindiText) > 16_384);
  await call('admin/policies/save', {kind:'cancellation', revision:1, language:'hi', body:hindiText + '[Decide: दिन]'}, admin);
  await call('admin/settings/save', {key:'business', legal_name:'Test Services'}, admin);
  assert.deepEqual((await draft()).gaps_hi, ['[Decide: दिन]']);
  await call('admin/policies/publish', {kind:'cancellation', revision:2, approved:true}, admin, 409);
  await call('admin/policies/save', {kind:'cancellation', revision:2, language:'hi', body:hindiText}, admin);
  await call('admin/policies/publish', {kind:'cancellation', revision:3, approved:true}, admin);
  const hindi = (await request('/cancellation', {cookie:'lang=hi'})).text;
  assert.match(hindi, /data-own="hindi" lang="hi"><p class="muted">लागू: [^<]+<\/p><h2>बंद करना<\/h2><p>[^<]*Test Services/);
  assert.doesNotMatch(hindi, /अभी सिर्फ़ अंग्रेज़ी में है/);
  assert.match((await request('/cancellation')).text, /<h2>Stopping<\/h2>/);
  // A new version without Hindi is never shown with the old translation.
  await call('admin/policies/save', {kind:'cancellation', revision:0, body:text + ' New rule.'}, admin);
  await call('admin/policies/publish', {kind:'cancellation', revision:1, approved:true}, admin);
  const newer = (await request('/cancellation', {cookie:'lang=hi'})).text;
  assert.match(newer, /अभी सिर्फ़ अंग्रेज़ी में है[\s\S]*New rule/);
  // Only an administrator may send that much.
  assert.equal((await request('/api/admin/policies/save', {method:'POST', body:{kind:'terms', body:'x'.repeat(20_000)}})).status, 413);
});
