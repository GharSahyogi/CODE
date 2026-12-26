// The team's view of the household survey: the QR code, a count and each home's answers (src/business/survey.mjs).
import { at, quickForm } from './business-view.js';
import { empty, facts, own, panel, row, escape } from './components.js';
import { answerText, groups, questions } from './survey-questions.js';

const needs = questions.flatMap(question => question.fields).find(item => item.id === 'need').options;
const answered = answers => questions.map(question => {
  const given = question.fields.filter(item => Object.hasOwn(answers, item.id));
  return given.length ? `<h4>${question.number}. ${question.title}</h4>${facts(given.map(item =>
    [item.label || 'Answer', item.options ? escape(answerText(item, answers[item.id])) : own(answerText(item, answers[item.id])), item.type === 'long' ? 'long' : '']))}` : '';
}).join('');

function surveySection({ items, total, groups:asked, needs:wanted, nextBefore }) {
  return panel('Survey QR code', `<div class="survey-code"><img src="/survey-qr.svg" width="200" height="200" alt="QR code for gharsahyogi.in/survey">
      <div><p>Scanning this opens <a href="/survey" target="_blank" rel="noopener">gharsahyogi.in/survey</a>. Every home uses the same code. It is not a Founding 100 invitation.</p>
      <div class="actions"><a class="btn btn-secondary" href="/survey-qr.png" download="GharSahyogi-survey-QR.png">Download as a picture</a><a class="btn btn-secondary" href="/survey-qr.svg" download="GharSahyogi-survey-QR.svg">Download for a printer</a></div></div></div>`) +
    panel('Survey answers', `${facts([['Homes', String(total)], ...needs.map(([id, label]) => [label, String(wanted[id] ?? '')]), ...Object.entries(groups).map(([id, label]) => [`Group ${id}: ${label}`, String(asked[id])])])}
    ${total ? quickForm('admin/survey/download', {}, 'Download spreadsheet', 'Spreadsheet downloaded.') : ''}
    ${items.map(item => row(`<div class="entry-header"><h3>${item.place ? own(item.place) : `Answers ${item.id}`}</h3><span class="muted">${at(item.created_at)}</span></div>
      <p class="muted">${item.visit ? `Visit ID ${own(item.visit)}. ` : ''}Group ${item.module}. In ${item.language === 'hi' ? 'Hindi' : 'English'}.</p>
      <details><summary>Read the answers</summary>${answered(item.answers)}</details>
      <div class="actions">${quickForm('admin/survey/delete', { id:item.id }, 'Delete', 'Answers deleted.', { variant:'danger', confirm:'Delete these answers? This can’t be undone.' })}</div>`)).join('') || empty('No answers yet.')}
    ${nextBefore ? `<button type="button" class="btn btn-secondary" data-business-before="${nextBefore}">Older answers</button>` : ''}`);
}
export const surveySections = { Survey:{ path:'admin/survey', render:surveySection } };
