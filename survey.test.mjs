import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import QRCode from 'qrcode';
import { openDatabase } from './src/db.mjs';
import { mostAnswers, readAnswers, surveyRoutes } from './src/business/survey.mjs';
import { aboutText, questions, shownQuestions } from './public/survey-questions.js';
import { earlier } from './public/survey-earlier.js';
import { migrate, migrations } from './src/migrations.mjs';
import { DatabaseSync } from 'node:sqlite';
import { translate } from './public/translate.js';
import { surveySections } from './public/survey-view.js';
import { call, join, request, signInAdmin } from './scripts/test-app.mjs';

const numbers = answers => shownQuestions(answers).map(item => item.number);
const details = { name:'Neha Kulkarni', home:'=Sector 49, Gurugram', phone:'98200 00001', email:'neha@example.test', agreed:true };
const sent = { attempt:'survey-attempt-0001', visit:'G-014', place:'Sector 49', language:'en', answers:{ age_group:'a36', useful_support:['nanny', 'cooking'], visit_budget:'b500', would_use:'yes' }, details };

test('the 15 questions follow the printed survey', () => {
  assert.equal(questions.length, 15);
  for (const { id, options, alone, title } of questions) {
    for (const part of [0, 1]) assert.equal(new Set(options.map(option => option[part])).size, options.length, id);
    assert.ok(!alone || options.some(([known]) => known === alone), id);
    assert.ok(!earlier.some(question => question.id === id), title);
  }
  const without = numbers({});
  assert.ok(!without.includes('8') && without.length === 14);
  assert.ok(!numbers({ ever_hired:'no' }).includes('8'));
  assert.equal(numbers({ ever_hired:'yes' }).length, 15);
  assert.deepEqual(questions.filter(item => item.many).map(item => [item.number, item.most]), [['3', undefined], ['10', 2], ['11', undefined]]);
});

test('answers are checked, and those to questions that were taken away are dropped', () => {
  assert.deepEqual(readAnswers({ ever_hired:'no', hired_experience:'good', unknown:'x' }), { ever_hired:'no' });
  assert.deepEqual(readAnswers({ family_includes:['children', 'none'], useful_support:[] }), { family_includes:['none'] });
  assert.deepEqual(readAnswers({ need:'cook', paid_month:'r7000', stay_why:['price'] }, 'A'), { need:'cook', paid_month:'r7000' }, 'a page opened before the change');
  for (const bad of [null, [], { age_group:'old' }, { age_group:['a25'] }, { age_group:'' }, { age_group:null }, { useful_support:'cooking' }, { useful_support:['x'] }, { matters_most:['safety', 'skills', 'price'] }]) {
    assert.throws(() => readAnswers(bad), { status:400 }, JSON.stringify(bad));
  }
});

test('anyone can answer once, with or without details, and only the team can read, download or delete', async () => {
  const admin = await signInAdmin();
  const family = await join('Survey Family', 'family');
  for (const changes of [{ attempt:'short' }, { answers:{}, details:undefined }, { answers:null }, { place:'x'.repeat(101) }, { details:null }, { details:'x' },
    ...[{ agreed:false }, { agreed:'yes' }, { name:' ' }, { home:'' }, { phone:'' }, { phone:'12345' }, { email:'neha@' }].map(change => ({ details:{ ...details, ...change } }))]) await call('survey/send', { ...sent, ...changes }, undefined, 400);
  assert.equal((await call('admin/survey', {}, admin)).total, 0);
  await call('survey/send', sent);
  await call('survey/send', sent);
  await call('survey/send', { ...sent, attempt:'survey-attempt-0002', details:undefined });
  for (const path of ['admin/survey', 'admin/survey/download', 'admin/survey/delete']) {
    await call(path, { id:1 }, undefined, 401);
    await call(path, { id:1 }, family, 403);
  }
  const list = await call('admin/survey', {}, admin);
  assert.deepEqual([list.total, list.details, list.support], [2, 1, { cooking:2, nanny:2 }]);
  const [without, neha] = list.items;
  assert.deepEqual([without.name, without.home, without.phone, without.email, without.agreed_at], ['', '', '', '', null]);
  assert.deepEqual([neha.name, neha.phone, neha.email, neha.module], ['Neha Kulkarni', '+919820000001', 'neha@example.test', null]);
  assert.ok(neha.agreed_at);
  assert.match(surveySections.Survey.render({ ...list, items:[{ ...neha, name:'<b>' }] }), /&lt;b&gt;[\s\S]*tel:\+919820000001[\s\S]*₹500–₹750/);
  const file = await call('admin/survey/download', {}, admin);
  assert.match(file.filename, /^gharsahyogi-survey-\d{4}-\d\d-\d\d\.csv$/);
  assert.match(file.content, /Neha Kulkarni,"'=Sector 49, Gurugram",'\+919820000001,neha@example\.test,Yes,G-014/);
  assert.doesNotMatch(file.content, /Earlier survey/);
  // Someone who opened the page before the questions changed.
  await call('survey/send', { attempt:'survey-attempt-0003', visit:'', place:'', group:'B', answers:{ need:'cook' } });
  assert.match((await call('admin/survey/download', {}, admin)).content, /"?Earlier survey, 2\. Which task[\s\S]*Cooking meals/);
  assert.match(surveySections.Survey.render(await call('admin/survey', {}, admin)), /Earlier survey\.[\s\S]*Cooking meals/);
  for (const { id } of (await call('admin/survey', {}, admin)).items) await call('admin/survey/delete', { id }, admin);
  await call('admin/survey/delete', { id:neha.id }, admin, 404);
});

test('answers given before the change are kept by the upgrade', () => {
  const db = new DatabaseSync(':memory:');
  migrate(db, migrations.slice(0, migrations.findIndex(item => item.name === 'survey details')));
  db.exec(`INSERT INTO survey_answers(id,attempt,visit,place,module,language,answers,created_at) VALUES (7,'old','G-7','Sector 50','C','hi','{"need":"nanny"}',5)`);
  migrate(db);
  assert.deepEqual({ ...db.prepare('SELECT * FROM survey_answers').get() }, { id:7, attempt:'old', visit:'G-7', place:'Sector 50', module:'C', language:'hi', answers:'{"need":"nanny"}', created_at:5, name:'', home:'', phone:'', email:'', agreed_at:null });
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
  assert.match((await request('/survey')).text, /<h1>Help us understand what families need/);
  assert.match((await request('/survey?lang=hi')).text, /<html lang="hi">[\s\S]*<h1>हमें समझने में मदद करें कि परिवारों को क्या चाहिए/);
  const page = readFileSync(new URL('./public/survey.js', import.meta.url), 'utf8').replace(/<span class="visually-hidden">[^<]*<\/span>/g, '');
  const written = [...page.matchAll(/>([A-Z][^<>$`{}=;]+)</g)].map(match => match[1]);
  assert.ok(written.length > 10);
  const texts = [...written, 'Choose one', 'Choose all that fit', 'Choose up to two', 'We have your details, and our team can now contact you about Founding 100.', 'They will help us plan our services.', ...aboutText, ...questions.flatMap(({ title, options }) => [title, ...options.map(([, label]) => label)])];
  assert.deepEqual(texts.filter(text => translate(text) === null), []);
});
