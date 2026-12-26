// The household survey (public/survey-questions.js). Anyone with the link can answer, without an account or a name.
import { requireRole } from '../auth.mjs';
import { fail, limitSurvey } from '../http.mjs';
import { field, recordId } from '../validation.mjs';
import { csv } from './reports.mjs';
import { indiaDate } from '../../public/agreement-terms.js';
import { answerText, groupFor, groups, questions, shownQuestions } from '../../public/survey-questions.js';

const pageSize = 20;
export const mostAnswers = 5000; // Stops a flood from filling the disk.
const wrong = () => fail(400, 'One of the answers can’t be read. Go back, check it and try again.');

function read({ options, many, alone }, value) {
  const chosen = many ? value : [value];
  if (!Array.isArray(chosen) || chosen.some(id => !options.some(([known]) => known === id))) wrong();
  if (!many) return value;
  return alone && chosen.includes(alone) ? [alone] : options.map(([id]) => id).filter(id => chosen.includes(id));
}
// Keeps only what was asked: an answer to a question that a later change took away is dropped.
export function readAnswers(given, group) {
  if (!given || typeof given !== 'object' || Array.isArray(given)) wrong();
  // In order, so that each condition only looks at answers that were themselves asked for.
  const kept = {};
  for (const question of questions) {
    if (!Object.hasOwn(given, question.id) || !shownQuestions(kept, group).includes(question)) continue;
    const value = read(question, given[question.id]);
    if (value.length) kept[question.id] = value;
  }
  return kept;
}

export function surveyRoutes(deps) {
  const { get, all, run, transaction, audit, now = Date.now } = deps;
  return {
    // Shown before the survey. Only what is confirmed: nobody should answer because of something still being decided.
    'GET /api/survey/privileges': () => ({ privileges:deps.founding.published().benefits.filter(item => item.status === 'confirmed').map(({ title, description }) => ({ title, description })) }),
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
        groups:Object.fromEntries(Object.keys(groups).map(group => [group, get("SELECT count(*) AS n FROM survey_answers WHERE module=? AND coalesce(json_extract(answers,'$.need'),'cook') IN ('cook','babysitter','nanny','elder')", group).n])),
        needs:Object.fromEntries(all("SELECT json_extract(answers,'$.need') AS need,count(*) AS n FROM survey_answers WHERE need IS NOT NULL GROUP BY need").map(row => [row.need, row.n])),
        nextBefore:rows.length > pageSize ? items.at(-1).id : null };
    },
    'POST /api/admin/survey/download': ({ user }) => {
      requireRole(user, 'admin');
      const rows = all('SELECT * FROM survey_answers ORDER BY id').map(row => {
        const answers = JSON.parse(row.answers);
        return [row.id, indiaDate(row.created_at), row.visit, row.place, row.module, row.language === 'hi' ? 'Hindi' : 'English',
          ...questions.map(question => Object.hasOwn(answers, question.id) ? answerText(question, answers[question.id]) : '')];
      });
      audit(user.id, 'survey_downloaded', user.id);
      return { filename:`gharsahyogi-survey-${indiaDate(now())}.csv`, content:csv(['Number', 'Date', 'Visit ID', 'Society or sector', 'Extra questions', 'Language', ...questions.map(({ number, title }) => `${number}. ${title}`)], rows) };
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
