// The household survey (public/survey-questions.js). Anyone with the link can answer, without an account or a name.
import { requireRole } from '../auth.mjs';
import { fail, limitSurvey } from '../http.mjs';
import { dateOf, field, recordId } from '../validation.mjs';
import { csv } from './reports.mjs';
import { indiaDate } from '../../public/agreement-terms.js';
import { answerText, groupFor, groups, questions, shownFields, shownQuestions } from '../../public/survey-questions.js';

const pageSize = 20;
export const mostAnswers = 5000; // Stops a flood from filling the disk.
const wrong = () => fail(400, 'One of the answers can’t be read. Go back, check it and try again.');

function read(item, value) {
  if (item.type === 'text' || item.type === 'long') {
    if (typeof value !== 'string' || value.trim().length > item.max) wrong();
    return value.trim();
  }
  if (item.type === 'number') {
    if (value === '') return '';
    const amount = typeof value === 'string' || typeof value === 'number' ? Number(value) : NaN;
    if (!Number.isFinite(amount) || amount < 0 || amount > item.max || (!item.step && !Number.isInteger(amount))) wrong();
    return amount;
  }
  if (item.type === 'date') return value === '' ? '' : dateOf({ value }, 'value', 'Start date');
  if (item.type === 'time') {
    if (typeof value !== 'string' || !/^(([01]\d|2[0-3]):[0-5]\d)?$/.test(value)) wrong();
    return value;
  }
  const chosen = item.type === 'many' ? value : value === '' ? [] : [value];
  if (!Array.isArray(chosen) || chosen.some(id => !item.options.some(([known]) => known === id))) wrong();
  if (item.type === 'one') return chosen[0] ?? '';
  return item.alone && chosen.includes(item.alone) ? [item.alone] : item.options.map(([id]) => id).filter(id => chosen.includes(id));
}
// Keeps only what was asked: an answer to a question that a later change took away is dropped.
export function readAnswers(given, group) {
  if (!given || typeof given !== 'object' || Array.isArray(given)) wrong();
  const all = {};
  for (const item of questions.flatMap(question => question.fields)) {
    if (!Object.hasOwn(given, item.id)) continue;
    const value = read(item, given[item.id]);
    if (value !== '' && !(Array.isArray(value) && !value.length)) all[item.id] = value;
  }
  // In order, so that each condition only looks at answers that were themselves asked for.
  const kept = {};
  for (const question of questions) {
    if (!shownQuestions(kept, group).includes(question)) continue;
    for (const item of question.fields) if (Object.hasOwn(all, item.id) && shownFields(question, kept).includes(item)) kept[item.id] = all[item.id];
  }
  return kept;
}

export function surveyRoutes(deps) {
  const { get, all, run, transaction, audit, now = Date.now } = deps;
  return {
    'POST /api/survey/send': ({ req, body }) => {
      limitSurvey(req);
      if (typeof body.attempt !== 'string' || !/^[a-zA-Z0-9-]{16,64}$/.test(body.attempt)) fail(400, 'Refresh the page and try again.');
      const visit = field(body, 'visit', 20, true);
      const place = field(body, 'place', 100, true);
      const group = groupFor(visit) ?? body.group;
      if (!Object.hasOwn(groups, group)) wrong();
      const answers = readAnswers(body.answers, group);
      if (!Object.keys(answers).length) fail(400, 'Answer at least one question before you send.');
      transaction(() => {
        // Sent again after a dropped connection: it is already here.
        if (get('SELECT 1 FROM survey_answers WHERE attempt=?', body.attempt)) return;
        if (get('SELECT count(*) AS n FROM survey_answers').n >= mostAnswers) fail(503, 'We can’t take more answers right now. Please tell our team.');
        run('INSERT INTO survey_answers(attempt,visit,place,module,language,answers,created_at) VALUES (?,?,?,?,?,?,?)', body.attempt, visit, place, group, body.language === 'hi' ? 'hi' : 'en', JSON.stringify(answers), now());
      });
    },
    'POST /api/admin/survey': ({ body, user }) => {
      requireRole(user, 'admin');
      const before = body.before === undefined ? Number.MAX_SAFE_INTEGER : recordId(body, 'before');
      const rows = all('SELECT id,visit,place,module,language,answers,created_at FROM survey_answers WHERE id<? ORDER BY id DESC LIMIT ?', before, pageSize + 1);
      const items = rows.slice(0, pageSize).map(row => ({ ...row, answers:JSON.parse(row.answers) }));
      return { items, total:get('SELECT count(*) AS n FROM survey_answers').n,
        groups:Object.fromEntries(Object.keys(groups).map(group => [group, get("SELECT count(*) AS n FROM survey_answers WHERE module=? AND coalesce(json_extract(answers,'$.need'),'') NOT IN ('none','other')", group).n])),
        needs:Object.fromEntries(all("SELECT json_extract(answers,'$.need') AS need,count(*) AS n FROM survey_answers WHERE need IS NOT NULL GROUP BY need").map(row => [row.need, row.n])),
        nextBefore:rows.length > pageSize ? items.at(-1).id : null };
    },
    'POST /api/admin/survey/download': ({ user }) => {
      requireRole(user, 'admin');
      const columns = questions.flatMap(question => question.fields.map(item => ({ item, head:`${question.number}. ${question.title}${item.label ? ` ${item.label}` : ''}` })));
      const rows = all('SELECT * FROM survey_answers ORDER BY id').map(row => {
        const answers = JSON.parse(row.answers);
        return [row.id, indiaDate(row.created_at), row.visit, row.place, row.module, row.language === 'hi' ? 'Hindi' : 'English',
          ...columns.map(({ item }) => !Object.hasOwn(answers, item.id) ? '' : item.type === 'number' ? answers[item.id] : answerText(item, answers[item.id]))];
      });
      audit(user.id, 'survey_downloaded', user.id);
      return { filename:`gharsahyogi-survey-${indiaDate(now())}.csv`, content:csv(['Number', 'Date', 'Visit ID', 'Society or sector', 'Extra questions', 'Language', ...columns.map(({ head }) => head)], rows) };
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
