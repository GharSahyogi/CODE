import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import QRCode from 'qrcode';
import { openDatabase } from './src/db.mjs';
import { mostAnswers, readAnswers, surveyRoutes } from './src/business/survey.mjs';
import { aboutText, everyQuestion, questions, shownQuestions } from './public/survey-questions.js';
import { surveyById } from './public/surveys.js';
import { earlier } from './public/survey-earlier.js';
import { migrate, migrations } from './src/migrations.mjs';
import { DatabaseSync } from 'node:sqlite';
import { translate } from './public/translate.js';
import { surveySections } from './public/survey-view.js';
import { call, join, request, signInAdmin } from './scripts/test-app.mjs';

const numbers = answers => shownQuestions(answers).map(item => item.number);
const details = { name:'Neha Kulkarni', home:'=Sector 49, Gurugram', phone:'98200 00001', email:'neha@example.test', agreed:true };
const sent = { attempt:'survey-attempt-0001', visit:'G-014', place:'Sector 49', language:'en', answers:{ city:'gurugram', age_group:'a36', useful_support:['nanny', 'cooking'], visit_budget:['b500', 'depends'], would_use:'yes' }, details };

test('the 15 questions follow the printed survey', () => {
  assert.equal(questions.length, 15);
  for (const { id, options, alone, title } of everyQuestion) {
    for (const part of [0, 1]) assert.equal(new Set(options.map(option => option[part])).size, options.length, id);
    assert.ok(!alone || options.some(([known]) => known === alone), id);
    assert.ok(!earlier.some(question => question.id === id), title);
  }
  const without = numbers({});
  assert.ok(!without.includes('8') && without.length === 14);
  assert.ok(!numbers({ ever_hired:'no' }).includes('8'));
  assert.equal(numbers({ ever_hired:'yes' }).length, 15);
  assert.deepEqual(questions.filter(item => item.many).map(item => [item.number, item.most]), [...['3', '4', '5', '6', '8', '9'].map(number => [number, undefined]), ['10', 2], ...['11', '12', '13', '14'].map(number => [number, undefined])]);
});

test('answers are checked, and those to questions that were taken away are dropped', () => {
  assert.deepEqual(readAnswers({ ever_hired:'no', hired_experience:'good', unknown:'x' }), { ever_hired:'no' });
  assert.deepEqual(readAnswers({ family_includes:['children', 'none'], useful_support:[] }), { family_includes:['none'] });
  assert.deepEqual(readAnswers({ need:'cook', paid_month:'r7000', stay_why:['price'] }, 'A'), { need:'cook', paid_month:'r7000' }, 'a page opened before the change');
  assert.deepEqual(readAnswers({ challenge:'trust', hires_now:['no', 'part_time'] }), { challenge:['trust'], hires_now:['no'] }, 'one answer from a page opened earlier');
  assert.deepEqual(readAnswers({ age_group:'a25', city:'delhi' }), { city:'delhi', age_group:'a25' }, 'everyone goes on, wherever they live');
  for (const bad of [null, [], { city:'mars' }, { city:['delhi'] }, { age_group:'old' }, { age_group:['a25'] }, { age_group:'' }, { age_group:null }, { useful_support:'x' }, { useful_support:7 }, { useful_support:['x'] }, { matters_most:['safety', 'skills', 'price'] }]) {
    assert.throws(() => readAnswers(bad), { status:400 }, JSON.stringify(bad));
  }
});

test('anyone can answer once, with or without details, and only the team can read, download or delete', async () => {
  const admin = await signInAdmin();
  const family = await join('Survey Family', 'family');
  for (const changes of [{ attempt:'short' }, { answers:{}, details:undefined }, { answers:null }, { place:'x'.repeat(101) }, { details:null }, { details:'x' },
    ...[{ agreed:false }, { agreed:'yes' }, { name:' ' }, { home:'' }, { phone:'12345' }, { email:'neha@' }].map(change => ({ details:{ ...details, ...change } }))]) await call('survey/send', { ...sent, ...changes }, undefined, 400);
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
  // Words under a question count as an answer. They are kept only for questions that were asked.
  for (const notes of [null, 'x', { age_group:5 }, { age_group:'x'.repeat(301) }]) await call('survey/send', { ...sent, attempt:'survey-attempt-0005', notes }, undefined, 400);
  await call('survey/send', { attempt:'survey-attempt-0005', answers:{}, notes:{ challenge:' =My <b>cook</b> left ', hired_experience:'not asked', other:'x', age_group:' ' } });
  const [wrote] = (await call('admin/survey', {}, admin)).items;
  assert.deepEqual(wrote.answers, { notes:{ challenge:'=My <b>cook</b> left' } });
  assert.match(surveySections.Survey.render(await call('admin/survey', {}, admin)), /9\. What are the biggest[\s\S]*=My &lt;b&gt;cook/);
  const words = (await call('admin/survey/download', {}, admin)).content;
  assert.match(words, /,9\. In their own words\r\n/);
  assert.match(words, /,'=My <b>cook<\/b> left\r\n/);
  // Homes are counted by city. Answers from before the question was added have none.
  await call('survey/send', { attempt:'survey-attempt-0006', answers:{ city:'noida', age_group:'a25' } });
  const far = await call('admin/survey', {}, admin);
  assert.deepEqual([far.items[0].answers, far.cities, far.total], [{ city:'noida', age_group:'a25' }, { gurugram:2, noida:1 }, 5]);
  assert.match(surveySections.Survey.render(far), /Homes<\/dt><dd>5<[\s\S]*Gurugram<\/dt><dd>2<[\s\S]*Noida or Greater Noida<\/dt><dd>1</);
  // A number and an email are both a choice.
  await call('survey/send', { ...sent, attempt:'survey-attempt-0004', details:{ name:'Ila', home:'Sector 50', phone:'', email:'', agreed:true } });
  const [ila] = (await call('admin/survey', {}, admin)).items;
  assert.deepEqual([ila.name, ila.phone, ila.email, Boolean(ila.agreed_at)], ['Ila', '', '', true]);
  for (const { id } of (await call('admin/survey', {}, admin)).items) await call('admin/survey/delete', { id }, admin);
  await call('admin/survey/delete', { id:neha.id }, admin, 404);
});

test('answers given before the change are kept by the upgrade', () => {
  const db = new DatabaseSync(':memory:');
  migrate(db, migrations.slice(0, migrations.findIndex(item => item.name === 'survey details')));
  db.exec(`INSERT INTO survey_answers(id,attempt,visit,place,module,language,answers,created_at) VALUES (7,'old','G-7','Sector 50','C','hi','{"need":"nanny"}',5)`);
  migrate(db);
  assert.deepEqual({ ...db.prepare('SELECT * FROM survey_answers').get() }, { id:7, attempt:'old', visit:'G-7', place:'Sector 50', module:'C', language:'hi', answers:'{"need":"nanny"}', created_at:5, name:'', home:'', phone:'', email:'', agreed_at:null, survey:1 });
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
  assert.doesNotMatch(readFileSync(new URL('./public/survey.js', import.meta.url), 'utf8'), /Founding/);
  assert.match((await request('/survey')).text, /<h1>Tell us about a normal day at home/);
  assert.match((await request('/survey?lang=hi')).text, /<html lang="hi">[\s\S]*<h1>अपने घर के एक आम दिन के बारे में बताएँ/);
  const page = readFileSync(new URL('./public/survey.js', import.meta.url), 'utf8').replace(/<span class="visually-hidden">[^<]*<\/span>/g, '');
  const written = [...page.matchAll(/>([A-Z][^<>$`{}=;]+)</g)].map(match => match[1]);
  assert.ok(written.length > 10);
  const texts = [...written, 'Anything else you want to say? (optional)', 'Choose one', 'Choose all that fit', 'Choose up to two', 'We have your details too. Thank you for trusting us with them.', 'They will help us plan our services.', ...aboutText, ...everyQuestion.flatMap(({ title, options }) => [title, ...options.map(([, label]) => label)])];
  assert.deepEqual(texts.filter(text => translate(text) === null), []);
});

test('the second survey has one path for homes that have hired before and another for those that never have', () => {
  const second = surveyById(2);
  const path = answers => shownQuestions(answers, second.questions).map(item => item.number);
  const everyone = ['11', '12', '13', '14', '15', 'interest', '16', '17', '18'];
  assert.deepEqual(path({ ever_hired:'yes' }), ['2', '3', '4', '5', '6A', '7A', '8A', '9A', '10A', ...everyone]);
  assert.deepEqual(path({ ever_hired:'no' }), ['2', '3', '4', '5', '6B', '7B', '8B', '9B', ...everyone]);
  assert.deepEqual(path({}), ['2', '3', '4', '5', ...everyone]);
  assert.equal(new Set(second.questions.map(item => item.id)).size, second.questions.length);
  for (const { id, options, alone, open } of second.questions) {
    for (const part of [0, 1]) assert.equal(new Set(options.map(option => option[part])).size, options.length, id);
    assert.ok(open ? !options.length : options.length > 1, id);
    assert.ok(!alone || options.some(([known]) => known === alone), id);
  }
  assert.deepEqual(readAnswers({ ever_hired:'no', experience:'good', never_why:'trust', biggest_problem:'x' }, null, second), { ever_hired:'no', never_why:'trust' });
  assert.throws(() => readAnswers({ matters_most:['trust', 'price', 'reviews'] }, null, second), { status:400 });
  const texts = ['Household and family support survey', 'Your answer, in your own words', ...second.questions.flatMap(({ title, options, intro = [] }) => [title, ...intro, ...options.map(([, label]) => label)])];
  assert.deepEqual(texts.filter(text => translate(text) === null), []);
});

test('each survey keeps its own answers, counts and spreadsheet', async () => {
  const admin = await signInAdmin();
  const second = { survey:2, attempt:'second-attempt-0001', place:'Sector 57, Gurugram', language:'en',
    answers:{ ever_hired:'yes', hired_services:['cook'], paid:'p5000', manages_by:'family', useful_support:['cooking'] },
    notes:{ biggest_problem:'=Trust. ' + 'x'.repeat(500), interest:'Call me', never_why:'not asked' } };
  for (const changes of [{ survey:3 }, { survey:null }, { notes:{ biggest_problem:'x'.repeat(1001) } }, { notes:{ paid:'x'.repeat(301) } }]) await call('survey/send', { ...second, ...changes }, undefined, 400);
  await call('survey/send', second);
  await call('survey/send', second);
  await call('survey/send', { ...sent, attempt:'first-attempt-0001' });
  const list = await call('admin/survey', { filter:'2' }, admin);
  assert.deepEqual([list.survey, list.total, list.details, list.support, list.cities], [2, 1, 0, { cooking:1 }, {}]);
  assert.deepEqual(list.items[0].answers, { ever_hired:'yes', hired_services:['cook'], paid:'p5000', useful_support:['cooking'], notes:{ interest:'Call me', biggest_problem:second.notes.biggest_problem } });
  assert.match(surveySections.Survey.render(list), /survey-2-qr\.svg[\s\S]*Sector 57[\s\S]*10A\. Approximately[\s\S]*16\. In your opinion[\s\S]*=Trust/);
  const first = await call('admin/survey', {}, admin);
  assert.deepEqual([first.survey, first.total, first.cities], [1, 1, { gurugram:1 }]);
  await call('admin/survey', { filter:'9' }, admin, 400);
  const file = await call('admin/survey/download', { filter:2 }, admin);
  assert.match(file.filename, /^gharsahyogi-survey-2-/);
  assert.match(file.content, /10A\. Approximately[\s\S]*16\. In your opinion[\s\S]*Sector 57[\s\S]*'=Trust/);
  assert.doesNotMatch(file.content, /Neha|Where do you live/);
  assert.doesNotMatch((await call('admin/survey/download', {}, admin)).content, /Sector 57|10A/);
  for (const { id } of [...list.items, ...first.items]) await call('admin/survey/delete', { id }, admin);
});

test('the second survey has its own page and QR code', async () => {
  const svg = readFileSync(new URL('./public/survey-2-qr.svg', import.meta.url), 'utf8');
  assert.equal(svg, await QRCode.toString('https://gharsahyogi.in/survey-2', { errorCorrectionLevel:'Q', margin:4, type:'svg', width:300 }));
  assert.match((await request('/survey-2')).text, /<h1>Household and family support survey/);
  assert.match((await request('/survey-2?lang=hi')).text, /<html lang="hi">[\s\S]*<h1>घर और परिवार की मदद पर सर्वे/);
});
