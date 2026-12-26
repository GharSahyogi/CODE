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
const sent = { attempt:'survey-attempt-0001', visit:'G-014', place:'Sector 49', group:'A', language:'en', answers:{ need:'cook', need_words:'=Dinner', paid:'month', paid_amount:'6000', days:['fri', 'mon'], next:'quote', contact:'yes' } };

test('the questions follow the skip rules on the printed survey', () => {
  assert.deepEqual(numbers({}, 'B'), ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', 'B1', 'B2', '12']);
  for (const need of ['none', 'other']) assert.deepEqual(numbers({ need }), ['1', '2', '3', '4', '5', '6', '12']);
  assert.equal(numbers({ need:'nanny', next:'quote' }).at(-1), '13');
  assert.deepEqual(['G-1', '12', '4', 'x6', '7', '10', '', 'abc'].map(groupFor), ['A', 'A', 'B', 'B', 'C', 'C', null, null]);
  const ids = questions.flatMap(question => question.fields.map(item => item.id));
  assert.equal(new Set(ids).size, ids.length);
});

test('answers are checked, and those to questions that were taken away are dropped', () => {
  assert.deepEqual(readAnswers({ need:'none', duties:'Dinner', need_why:' Enough help ' }, 'A'), { need:'none', need_why:'Enough help' });
  assert.deepEqual(readAnswers({ missed:'zero', missed_what:'Late', looked_where:['app', 'never'], looked_when:'May', stay:'Trust', unknown:'x' }, 'A'), { missed:'zero', looked_where:['never'] });
  assert.deepEqual(readAnswers({ paid_hours:'1.5', missed:'some', missed_days:'0' }, 'A'), { missed:'some', missed_days:0, paid_hours:1.5 });
  for (const bad of [null, [], { need:'maid' }, { need:['cook'] }, { days:'mon' }, { days:['x'] }, { missed_days:'31' }, { missed_days:'1.5' }, { missed_days:{} }, { from:'25:00' }, { start:'soon' }, { tasks:'x'.repeat(401) }, { tasks:5 }]) {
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
  assert.deepEqual(list.items[0].answers.days, ['mon', 'fri']);
  assert.match(surveySections.Survey.render({ ...list, items:[{ ...list.items[0], place:'<b>' }] }), /&lt;b&gt;[\s\S]*Per month/);
  const file = await call('admin/survey/download', {}, admin);
  assert.match(file.filename, /^gharsahyogi-survey-\d{4}-\d\d-\d\d\.csv$/);
  assert.match(file.content, /Sector 49,B,English/);
  assert.match(file.content, /'=Dinner,Cook/);
  await call('admin/survey/delete', { id:list.items[0].id }, admin);
  await call('admin/survey/delete', { id:list.items[0].id }, admin, 404);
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
  assert.ok(written.length > 12);
  const hints = questions.find(item => item.number === '7').fields[0].hint;
  const texts = [...written, 'Next', 'Send answers', ...planText, ...['cook', 'babysitter', 'nanny', 'elder'].map(need => hints({ need })),
    ...questions.flatMap(({ title, fields }) => [title, ...fields.flatMap(item => [item.label, ...(item.options ?? []).map(([, label]) => label)])])].filter(Boolean);
  assert.deepEqual(texts.filter(text => translate(text) === null), []);
});
