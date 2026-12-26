// The team's view of the household survey: the QR code, a count and each home's answers (src/business/survey.mjs).
import { at, quickForm } from './business-view.js';
import { empty, facts, own, panel, phoneLink, row, escape } from './components.js';
import { earlier } from './survey-earlier.js';
import { answerText, city, everyQuestion, heading, questions } from './survey-questions.js';

const kinds = questions.find(question => question.id === 'useful_support').options;
const answered = answers => facts([...everyQuestion, ...earlier].map(question => {
  const note = answers.notes?.[question.id];
  return [heading(question), [Object.hasOwn(answers, question.id) && escape(answerText(question, answers[question.id])), note && `“${own(note)}”`].filter(Boolean).join('<br>'), 'long'];
}));

function surveySection({ items, total, cities, details, support, nextBefore }) {
  return panel('Survey QR code', `<div class="survey-code"><img src="/survey-qr.svg" width="200" height="200" alt="QR code for gharsahyogi.in/survey">
      <div><p>Scanning this opens <a href="/survey" target="_blank" rel="noopener">gharsahyogi.in/survey</a>. Every home uses the same code. It is not a Founding 100 invitation.</p>
      <div class="actions"><a class="btn btn-secondary" href="/survey-qr.png" download="GharSahyogi-survey-QR.png">Download as a picture</a><a class="btn btn-secondary" href="/survey-qr.svg" download="GharSahyogi-survey-QR.svg">Download for a printer</a></div></div></div>`) +
    panel('Survey answers', `${facts([['Homes', String(total)], ...city.options.map(([id, label]) => [label, String(cities[id] ?? '')]), ['Left their details', String(details)], ...kinds.map(([id, label]) => [label, String(support[id] ?? '')])])}
    ${total ? quickForm('admin/survey/download', {}, 'Download spreadsheet', 'Spreadsheet downloaded.') : ''}
    ${items.map(item => row(`<div class="entry-header"><h3>${item.name ? own(item.name) : item.place ? own(item.place) : `Answers ${item.id}`}</h3><span class="muted">${at(item.created_at)}</span></div>
      <p class="muted">${item.visit ? `Visit ID ${own(item.visit)}. ` : ''}${item.module ? 'Earlier survey. ' : ''}In ${item.language === 'hi' ? 'Hindi' : 'English'}.</p>
      ${item.agreed_at ? facts([['Mobile number', phoneLink(item.phone)], ['Email', own(item.email)], ['Lives in', own(item.home)], ['Agreed to be contacted', at(item.agreed_at)]]) : '<p class="muted">Did not leave details.</p>'}
      <details><summary>Read the answers</summary>${answered(item.answers)}</details>
      <div class="actions">${quickForm('admin/survey/delete', { id:item.id }, 'Delete', 'Answers deleted.', { variant:'danger', confirm:'Delete these answers? This can’t be undone.' })}</div>`)).join('') || empty('No answers yet.')}
    ${nextBefore ? `<button type="button" class="btn btn-secondary" data-business-before="${nextBefore}">Older answers</button>` : ''}`);
}
export const surveySections = { Survey:{ path:'admin/survey', render:surveySection } };
