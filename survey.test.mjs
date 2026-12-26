import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import QRCode from 'qrcode';
import { openDatabase } from './src/db.mjs';
import { mostAnswers, readAnswers, surveyRoutes } from './src/business/survey.mjs';
import { groupFor, planText, questions, shownQuestions } from './public/survey-questions.js';
import { translate } from './public/translate.js';
import { surveySections } from './public/survey-view.js';
import { call, join, request, signInAdmin } from './scripts/test-app.mjs';

const numbers = (answers, group = 'A') => shownQuestions(answers, group).map(item => item.number);
const sent = { attempt:'survey-attempt-0001', visit:'G-014', place:'=Sector 49', group:'A', language:'en', answers:{ need:'cook', paid_month:'r7000', times:['t19', 't6'], next_step:'quote', contact_how:'whatsapp' } };

test('every question can be answered by tapping one of 8 or 9 options', () => {
  for (const { id, options, alone } of questions) {
    assert.ok([8, 9].includes(options.length), id);
    for (const part of [0, 1]) assert.equal(new Set(options.map(option => option[part])).size, options.length, id);
    assert.ok(!alone || options.some(([known]) => known === alone), id);
  }
  assert.equal(new Set(questions.map(question => question.id)).size, questions.length);
});

test('the questions follow the skip rules on the printed survey', () => {
  assert.deepEqual(numbers({ need:'cook', missed_days:'d2' }, 'B'), ['1', '2', '3', '3b', '3c', '3d', '4', '4a', '4b', '5', '5a', '6', '7 (cook)', '8', '8a', '8b', '8c', '9', '9a', '10', '10a', '11', '11a', 'B1', 'B2', 'B2a', '12']);
  assert.deepEqual(numbers({ need:'none', missed_days:'zero', looked_where:['never'], paid_month:'zero' }), ['1', '2', '2a', '3', '3a', '4', '5', '6', '12']);
  for (const need of ['cleaning', 'errands', 'garden', 'other']) assert.ok(!numbers({ need }).includes('8'), need);
  assert.equal(numbers({ need:'nanny', next_step:'area' }).at(-1), '13');
  assert.deepEqual(['G-1', '12', '4', 'x6', '7', '10', '', 'abc'].map(groupFor), ['A', 'A', 'B', 'B', 'C', 'C', null, null]);
});

test('answers are checked, and those to questions that were taken away are dropped', () => {
  assert.deepEqual(readAnswers({ need:'none', start_when:'now', no_need:'cost', stay_why:['price'], unknown:'x' }, 'A'), { need:'none', no_need:'cost' });
  assert.deepEqual(readAnswers({ looked_where:['app', 'never'], looked_last:'week', times:[] }, 'A'), { looked_where:['never'] });
  for (const bad of [null, [], { need:'maid' }, { need:['cook'] }, { need:'' }, { need:null }, { times:'t6' }, { times:['x'] }, { times:[['t6']] }, { missed_days:3 }]) {
    assert.throws(() => readAnswers(bad, 'A'), { status:400 }, JSON.stringify(bad));
  }
});

test('anyone can answer once, and only the team can read, download or delete', async () => {
  const admin = await signInAdmin();
  const family = await join('Survey Family', 'family');
  for (const changes of [{ attempt:'short' }, { answers:{} }, { visit:'', group:'D' }, { place:'x'.repeat(101) }]) await call('survey/send', { ...sent, ...changes }, undefined, 400);
  await call('survey/send', sent);
  await call('survey/send', sent);
  for (const path of ['admin/survey', 'admin/survey/download', 'admin/survey/delete']) {
    await call(path, { id:1 }, undefined, 401);
    await call(path, { id:1 }, family, 403);
  }
  const list = await call('admin/survey', {}, admin);
  assert.equal(list.total, 1);
  assert.equal(list.items[0].module, 'B', 'the visit ID decides the group');
  assert.deepEqual([list.needs, list.groups], [{ cook:1 }, { A:0, B:1, C:0 }]);
  assert.deepEqual(list.items[0].answers.times, ['t6', 't19']);
  assert.match(surveySections.Survey.render({ ...list, items:[{ ...list.items[0], place:'<b>' }] }), /&lt;b&gt;[\s\S]*₹4,001 to ₹7,000/);
  const file = await call('admin/survey/download', {}, admin);
  assert.match(file.filename, /^gharsahyogi-survey-\d{4}-\d\d-\d\d\.csv$/);
  assert.match(file.content, /'=Sector 49,B,English/);
  assert.match(file.content, /"Before 8 am, 7 pm to 10 pm"/);
  await call('admin/survey/delete', { id:list.items[0].id }, admin);
  await call('admin/survey/delete', { id:list.items[0].id }, admin, 404);
});

test('the page before the survey lists only confirmed Founding 100 benefits', async () => {
  const admin = await signInAdmin();
  const titles = async () => (await call('survey/privileges')).privileges.map(item => item.title);
  const before = await call('survey/privileges');
  assert.equal(before.privileges.length, 7);
  assert.doesNotMatch(JSON.stringify(before), /20%|status/);
  assert.deepEqual(before.privileges.flatMap(item => [item.title, item.description]).filter(text => translate(text) === null), []);
  const { benefits } = await call('admin/founding/benefits', {}, admin);
  const { benefit } = await call('admin/founding/benefits/save', { ...benefits.find(item => item.title === 'Welcome hamper'), status:'hidden' }, admin);
  assert.ok(!(await titles()).includes('Welcome hamper'));
  await call('admin/founding/benefits/save', { ...benefit, status:'confirmed' }, admin);
  assert.ok((await titles()).includes('Welcome hamper'));
});

test('a flood of answers stops at the limit', () => {
  const db = openDatabase(':memory:');
  const send = surveyRoutes(db)['POST /api/survey/send'];
  for (let count = 0; count < mostAnswers; count++) db.run("INSERT INTO survey_answers(attempt,module,answers,created_at) VALUES (?,'A','{}',0)", String(count));
  assert.throws(() => send({ req:{ headers:{}, socket:{ remoteAddress:'late' } }, body:sent }), { status:503 });
});

test('the QR code opens the survey page, which comes in both languages', async () => {
  const svg = readFileSync(new URL('./public/survey-qr.svg', import.meta.url), 'utf8');
  assert.equal(svg, await QRCode.toString('https://gharsahyogi.in/survey', { errorCorrectionLevel:'Q', margin:4, type:'svg', width:300 }));
  assert.match((await request('/')).text, /src="\/survey-qr\.svg"[\s\S]*href="\/survey"/);
  assert.match((await request('/survey')).text, /<h1>How does your household manage today\?/);
  assert.match((await request('/survey?lang=hi')).text, /<html lang="hi">[\s\S]*<h1>आज आपके घर का काम कैसे चलता है\?/);
  const page = readFileSync(new URL('./public/survey.js', import.meta.url), 'utf8').replace(/<span class="visually-hidden">[^<]*<\/span>/g, '');
  const written = [...page.matchAll(/>([A-Z][^<>$`{}=;]+)</g)].map(match => match[1]);
  assert.ok(written.length > 10);
  const texts = [...written, 'Next', 'Send answers', 'Choose one', 'Choose all that fit', ...planText, ...questions.flatMap(({ title, options }) => [title, ...options.map(([, label]) => label)])];
  assert.deepEqual(texts.filter(text => translate(text) === null), []);
});
