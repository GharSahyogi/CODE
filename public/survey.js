// The household survey page: one question at a time, every one of them optional (public/survey-questions.js).
import { createApiClient } from './api-client.js';
import { escape } from './components.js';
import { language, setupLanguage, startLanguage } from './language.js';
import { groupFor, shownFields, shownQuestions } from './survey-questions.js';

const main = document.querySelector('#survey');
const api = createApiClient();
const place = 'survey';
const fresh = () => ({ attempt:crypto.randomUUID(), group:'ABC'[crypto.getRandomValues(new Uint8Array(1))[0] % 3], visit:'', place:'', at:null, answers:{} });

// Kept in this tab only, so a refresh or a change of language loses nothing. Cleared once the answers are sent.
let state = fresh();
try { state = { ...state, ...JSON.parse(sessionStorage.getItem(place)) }; } catch { /* Start again. */ }
const keep = () => { try { sessionStorage.setItem(place, JSON.stringify(state)); } catch { /* Private windows may refuse. */ } };
const forget = () => { try { sessionStorage.removeItem(place); } catch { /* Nothing was kept. */ } };

const group = () => groupFor(state.visit) ?? state.group;
const asked = () => shownQuestions(state.answers, group());

function control(item) {
  const name = `name="${item.id}"`;
  if (item.options) return `<fieldset${item.label ? '' : ' aria-labelledby="question"'}>${item.label ? `<legend>${item.label}</legend>` : ''}
    <div class="${item.days ? 'day-picks' : 'survey-choices'}">${item.options.map(([value, label]) => `<label class="pick"><input type="${item.type === 'one' ? 'radio' : 'checkbox'}" ${name} value="${value}"${[state.answers[item.id]].flat().includes(value) ? ' checked' : ''}><span>${label}</span></label>`).join('')}</div></fieldset>`;
  const hint = item.hint?.(state.answers);
  const input = item.type === 'long' ? `<textarea ${name} maxlength="${item.max}" rows="3"></textarea>`
    : item.type === 'number' ? `<input ${name} type="number" inputmode="${item.step ? 'decimal' : 'numeric'}" min="0" max="${item.max}" step="${item.step ?? 1}">`
      : `<input ${name} type="${item.type}"${item.max ? ` maxlength="${item.max}"` : ''}>`;
  return `<label${['from', 'to'].includes(item.id) ? ' class="survey-half"' : ''}><span>${item.label}</span>${hint ? `<small>${hint}</small>` : ''}${input}</label>`;
}
// Only the questions that depend on the last answer come and go, so what someone is typing in stays put.
function fields(question) {
  const holder = main.querySelector('[data-fields]');
  const wanted = shownFields(question, state.answers);
  for (const part of [...holder.children]) if (!wanted.some(item => item.id === part.dataset.field)) part.remove();
  let last = null;
  for (const item of wanted) {
    let part = holder.querySelector(`[data-field="${item.id}"]`);
    if (!part) {
      part = document.createElement('div');
      part.dataset.field = item.id;
      part.innerHTML = control(item);
      const box = part.querySelector('textarea,input:not([type=radio],[type=checkbox])');
      if (box) box.value = state.answers[item.id] ?? '';
      if (last) last.after(part); else holder.prepend(part);
    }
    last = part;
  }
}
function show(html, focus = true) {
  main.innerHTML = `<div class="survey-page">${html}</div>`;
  if (!focus) return;
  scrollTo(0, 0);
  main.querySelector('h1').focus({ preventScroll:true });
}
const problem = '<p class="error" role="alert" hidden></p>';

function opening(focus) {
  show(`<h1 tabindex="-1">How does your household manage today?</h1>
    <p class="survey-lead">We are learning how families here manage help at home, so we can plan our services.</p>
    <p>It takes 6 to 8 minutes. You can skip any question, or stop at any time. This does not register you for anything.</p>
    <p>One adult who helps arrange support at home should answer for the household.</p>
    <form method="post" data-start>
      <label><span>Your society or sector</span><input name="place" maxlength="100" autocomplete="off"></label>
      <label><span>Visit ID (if our team gave you one)</span><input name="visit" maxlength="20" autocomplete="off" autocapitalize="characters"></label>
      <p class="survey-care">Please leave out names, phone numbers, flat numbers, details about children and medical information.</p>
      <button class="btn btn-primary" type="submit">Agree and start</button>
      <p><a href="/privacy" target="_blank" rel="noopener">Privacy notice<span class="visually-hidden"> (opens in a new tab)</span></a></p>
    </form>`, focus);
  main.querySelector('[name=place]').value = state.place;
  main.querySelector('[name=visit]').value = state.visit;
}
function draw(focus = true) {
  if (state.at === null) return opening(focus);
  const list = asked();
  const index = Math.max(0, list.findIndex(item => item.number === state.at));
  const question = list[index];
  state.at = question.number;
  show(`<progress max="${list.length}" value="${index + 1}" aria-label="Progress"></progress>
    <form method="post" data-question="${escape(question.number)}" novalidate>
      ${question.intro ? `<div class="survey-plan">${question.intro.map(line => `<p>${line}</p>`).join('')}</div>` : ''}
      <h1 id="question" tabindex="-1">${question.title}</h1>
      <div class="survey-fields" data-fields></div>
      ${problem}
      <div class="survey-buttons"><button class="btn btn-secondary" type="button" data-back>Back</button><button class="btn btn-primary" type="submit" data-next>${index === list.length - 1 ? 'Send answers' : 'Next'}</button></div>
    </form>`, focus);
  fields(question);
}
function finished(answers) {
  const next = answers.next === 'read' ? '<p><a class="btn btn-primary" href="/services">Read about our services</a></p>'
    : answers.next === 'invitation' ? '<p>Scan the QR code on your own printed invitation. Benefits are not final yet. We will never ask you for an OTP.</p>'
      : answers.contact === 'yes' ? '<p>Your answers do not include your number. Leave it on our Help page and we will contact you once.</p><p><a class="btn btn-primary" href="/help">Leave your number</a></p>' : '';
  show(`<h1 tabindex="-1">Thank you. Your answers are saved.</h1><p class="survey-lead">They will help us plan our services.</p>${next}
    <p><button class="btn btn-secondary" type="button" data-again>Answer for another household</button></p>`);
}

// Reads what is on the page into the answers.
function collect(form) {
  for (const part of form.querySelectorAll('[data-field]')) {
    const inputs = [...part.querySelectorAll('input,textarea')];
    const chosen = inputs.filter(input => input.checked).map(input => input.value);
    state.answers[part.dataset.field] = inputs[0].type === 'checkbox' ? chosen : inputs[0].type === 'radio' ? chosen[0] ?? '' : inputs[0].value;
  }
}
function complain(form, message) {
  const box = form.querySelector('.error');
  box.textContent = message;
  box.hidden = false;
}
function move(step) {
  const list = asked();
  const index = list.findIndex(item => item.number === state.at) + step;
  state.at = index < 0 ? null : list[index].number;
  keep();
  draw();
}

main.addEventListener('input', event => {
  const form = event.target.form;
  if (form?.matches('[data-start]')) {
    state[event.target.name] = event.target.value;
    return keep();
  }
  const question = asked().find(item => item.number === form?.dataset.question);
  if (!question) return;
  const item = question.fields.find(field => field.id === event.target.name);
  if (item?.alone && event.target.checked) {
    for (const box of form.querySelectorAll(`[name="${item.id}"]`)) if ((box.value === item.alone) !== (event.target.value === item.alone)) box.checked = false;
  }
  collect(form);
  keep();
  if (item?.options) {
    fields(question);
    if (question.number === '12') form.querySelector('[data-next]').textContent = state.answers.next === 'quote' ? 'Next' : 'Send answers';
  }
});
main.addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.target;
  if (form.matches('[data-start]')) {
    state.at = '1';
    keep();
    return draw();
  }
  // A number that is too large, or half a date, is caught here in the browser's own words.
  if (!form.reportValidity()) return;
  collect(form);
  keep();
  const list = asked();
  if (list.at(-1).number !== state.at) return move(1);
  const button = form.querySelector('[data-next]');
  if (button.disabled) return;
  button.disabled = true;
  try {
    await api('survey/send', { attempt:state.attempt, group:group(), visit:state.visit, place:state.place, language:language(), answers:state.answers });
    const { answers } = state;
    state = fresh();
    forget();
    finished(answers);
  } catch (error) {
    complain(form, error.message);
    button.disabled = false;
  }
});
main.addEventListener('click', event => {
  if (event.target.closest('[data-back]')) { collect(event.target.form); move(-1); }
  if (event.target.closest('[data-again]')) draw();
});

setupLanguage(api, () => null);
await startLanguage();
draw(false);
