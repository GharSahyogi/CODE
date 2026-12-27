// The household surveys (public/surveys.js). Anyone with the link can answer, without an account. Leaving a name
// and number is a choice, made on the last page.
import { requireRole } from '../auth.mjs';
import { fail, limitSurvey } from '../http.mjs';
import { field, phoneNumber, recordId, validEmail } from '../validation.mjs';
import { csv } from './reports.mjs';
import { indiaDate } from '../../public/agreement-terms.js';
import { answerText, heading, mostWords, shownQuestions } from '../../public/survey-questions.js';
import { allQuestions, surveyById, surveys } from '../../public/surveys.js';
import { earlier, groupFor, groups, shownEarlier } from '../../public/survey-earlier.js';

const pageSize = 20;
export const mostAnswers = 5000; // Stops a flood from filling the disk.
const wrong = () => fail(400, 'One of the answers can’t be read. Go back, check it and try again.');

// The one the team is looking at. The first, unless they choose another.
const chosenSurvey = ({ filter = 1 }) => surveyById(filter) ?? fail(400, 'Choose a survey.');
const isEarlier = answers => earlier.some(question => Object.hasOwn(answers, question.id));

function read({ options, many, most, alone }, value) {
  // A page opened before a question took several answers sends one on its own.
  const chosen = many && typeof value !== 'string' ? value : [value];
  if (!Array.isArray(chosen) || chosen.some(id => !options.some(([known]) => known === id)) || new Set(chosen).size > (most ?? options.length)) wrong();
  if (!many) return value;
  return alone && chosen.includes(alone) ? [alone] : options.map(([id]) => id).filter(id => chosen.includes(id));
}
// Keeps only what was asked: an answer to a question that a later change took away is dropped.
export function readAnswers(given, group, survey = surveys[0]) {
  if (!given || typeof given !== 'object' || Array.isArray(given)) wrong();
  // In order, so that each condition only looks at answers that were themselves asked for.
  const kept = {};
  const [list, shown] = survey.id === 1 && isEarlier(given) ? [earlier, shownEarlier] : [allQuestions(survey), answers => [...survey.before, ...shownQuestions(answers, survey.questions)]];
  for (const question of list) {
    if (question.open || !Object.hasOwn(given, question.id) || !shown(kept, group).includes(question)) continue;
    const value = read(question, given[question.id]);
    if (value.length) kept[question.id] = value;
  }
  return kept;
}

// What people wrote under a question, for the questions they were asked.
function readNotes(given, answers, survey) {
  if (given === undefined) return {};
  if (!given || typeof given !== 'object' || Array.isArray(given)) wrong();
  const notes = {};
  for (const question of shownQuestions(answers, survey.questions)) {
    const { id } = question;
    if (!Object.hasOwn(given, id)) continue;
    if (typeof given[id] !== 'string' || given[id].length > mostWords(question)) wrong();
    if (given[id].trim()) notes[id] = given[id].trim();
  }
  return notes;
}

// Kept only when the person has agreed. A number and an email are both their choice.
function readDetails(given) {
  if (given === undefined) return { name:'', home:'', phone:'', email:'', agreed:false };
  if (!given || typeof given !== 'object') wrong();
  if (given.agreed !== true) fail(400, 'Tick the box so that we can keep your details.');
  const home = field(given, 'home', 200, true);
  if (!home) fail(400, 'Tell us where you live.');
  const email = field(given, 'email', 254, true);
  if (email && !validEmail(email)) fail(400, 'Enter a valid email.');
  return { name:field(given, 'name', 80), home, phone:phoneNumber(given.phone), email, agreed:true };
}

export function surveyRoutes(deps) {
  const { get, all, run, transaction, audit, now = Date.now } = deps;
  return {
    'POST /api/survey/send': ({ req, body }) => {
      limitSurvey(req);
      if (typeof body.attempt !== 'string' || !/^[a-zA-Z0-9-]{16,64}$/.test(body.attempt)) fail(400, 'Refresh the page and try again.');
      const visit = field(body, 'visit', 20, true);
      const place = field(body, 'place', 100, true);
      if (!body.answers || typeof body.answers !== 'object') wrong();
      // A page opened before there was a second survey doesn't say which it is.
      const survey = body.survey === undefined ? surveys[0] : surveyById(body.survey) ?? wrong();
      // Only a page that was open before the survey changed sends a group.
      const group = survey.id === 1 && isEarlier(body.answers) ? groupFor(visit) ?? body.group : null;
      if (group !== null && !Object.hasOwn(groups, group)) wrong();
      const answers = readAnswers(body.answers, group, survey);
      const notes = group === null ? readNotes(body.notes, answers, survey) : {};
      if (Object.keys(notes).length) answers.notes = notes;
      const { name, home, phone, email, agreed } = readDetails(body.details);
      if (!Object.keys(answers).length && !agreed) fail(400, 'Answer at least one question before you send.');
      transaction(() => {
        // Sent again after a dropped connection: it is already here.
        if (get('SELECT 1 FROM survey_answers WHERE attempt=?', body.attempt)) return;
        if (get('SELECT count(*) AS n FROM survey_answers').n >= mostAnswers) fail(503, 'We can’t take more answers right now. Please tell our team.');
        run('INSERT INTO survey_answers(attempt,visit,place,module,language,answers,created_at,name,home,phone,email,agreed_at,survey) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
          body.attempt, visit, place, group, body.language === 'hi' ? 'hi' : 'en', JSON.stringify(answers), now(), name, home, phone, email, agreed ? now() : null, survey.id);
      });
    },
    'POST /api/admin/survey': ({ body, user }) => {
      requireRole(user, 'admin');
      const { id } = chosenSurvey(body);
      const before = body.before === undefined ? Number.MAX_SAFE_INTEGER : recordId(body, 'before');
      const rows = all('SELECT id,visit,place,module,language,answers,created_at,name,home,phone,email,agreed_at FROM survey_answers WHERE survey=? AND id<? ORDER BY id DESC LIMIT ?', id, before, pageSize + 1);
      const items = rows.slice(0, pageSize).map(row => ({ ...row, answers:JSON.parse(row.answers) }));
      return { survey:id, items, total:get('SELECT count(*) AS n FROM survey_answers WHERE survey=?', id).n,
        details:get('SELECT count(*) AS n FROM survey_answers WHERE survey=? AND agreed_at IS NOT NULL', id).n,
        cities:Object.fromEntries(all("SELECT json_extract(answers,'$.city') AS city,count(*) AS n FROM survey_answers WHERE survey=? AND city IS NOT NULL GROUP BY city", id).map(row => [row.city, row.n])),
        support:Object.fromEntries(all("SELECT j.value AS support,count(*) AS n FROM survey_answers s,json_each(s.answers,'$.useful_support') j WHERE s.survey=? GROUP BY j.value", id).map(row => [row.support, row.n])),
        nextBefore:rows.length > pageSize ? items.at(-1).id : null };
    },
    'POST /api/admin/survey/download': ({ body, user }) => {
      requireRole(user, 'admin');
      const survey = chosenSurvey(body);
      const everyQuestion = allQuestions(survey).filter(question => !question.open);
      const saved = all('SELECT * FROM survey_answers WHERE survey=? ORDER BY id', survey.id).map(row => ({ ...row, answers:JSON.parse(row.answers) }));
      // The questions asked before take up columns only while there are answers to them.
      const asked = survey.id === 1 && saved.some(row => isEarlier(row.answers)) ? [...everyQuestion, ...earlier] : everyQuestion;
      const noted = survey.questions.filter(question => question.open || saved.some(row => row.answers.notes?.[question.id]));
      const rows = saved.map(row => [row.id, indiaDate(row.created_at), row.name, row.home, row.phone, row.email, row.agreed_at ? 'Yes' : 'No', row.visit, row.place, row.language === 'hi' ? 'Hindi' : 'English',
        ...asked.map(question => Object.hasOwn(row.answers, question.id) ? answerText(question, row.answers[question.id]) : ''),
        ...noted.map(question => row.answers.notes?.[question.id] ?? '')]);
      audit(user.id, 'survey_downloaded', user.id);
      return { filename:`gharsahyogi-${survey.id === 1 ? 'survey' : `survey-${survey.id}`}-${indiaDate(now())}.csv`, content:csv(['Number', 'Date', 'Name', 'Lives in', 'Mobile number', 'Email', 'Agreed to be contacted', 'Visit ID', 'Society or sector', 'Language',
        ...asked.map(question => `${earlier.includes(question) ? 'Earlier survey, ' : ''}${heading(question)}`), ...noted.map(question => question.open ? heading(question) : question.unnumbered ? `${question.title} In their own words` : `${question.number}. In their own words`)], rows) };
    },
    'POST /api/admin/survey/delete': ({ body, user }) => {
      requireRole(user, 'admin');
      const id = recordId(body);
      transaction(() => {
        if (!run('DELETE FROM survey_answers WHERE id=?', id).changes) fail(404, 'These answers were already deleted.');
        audit(user.id, 'survey_deleted', id);
      });
    }
  };
}
