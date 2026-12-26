// The household survey page: one question at a time, answered by tapping, every one of them optional (public/survey-questions.js).
import { createApiClient } from './api-client.js';
import { escape } from './components.js';
import { language, setupLanguage, startLanguage } from './language.js';
import { groupFor, shownQuestions } from './survey-questions.js';

const main = document.querySelector('#survey');
const api = createApiClient();
const place = 'survey';
const fresh = () => ({ attempt:crypto.randomUUID(), group:'ABC'[crypto.getRandomValues(new Uint8Array(1))[0] % 3], welcomed:false, visit:'', place:'', at:null, answers:{} });

// Kept in this tab only, so a refresh or a change of language loses nothing. Cleared once the answers are sent.
let state = fresh();
try { state = { ...state, ...JSON.parse(sessionStorage.getItem(place)) }; } catch { /* Start again. */ }
const keep = () => { try { sessionStorage.setItem(place, JSON.stringify(state)); } catch { /* Private windows may refuse. */ } };
const forget = () => { try { sessionStorage.removeItem(place); } catch { /* Nothing was kept. */ } };

const group = () => groupFor(state.visit) ?? state.group;
const asked = () => shownQuestions(state.answers, group());

function show(html, focus = true) {
  main.innerHTML = `<div class="survey-page">${html}</div>`;
  if (!focus) return;
  scrollTo(0, 0);
  main.querySelector('h1').focus({ preventScroll:true });
}
const problem = '<p class="error" role="alert" hidden></p>';

// What Founding 100 families get, as the team has published it (founding-benefits.mjs).
let privileges = [];
function welcome(focus) {
  show(`<img class="survey-hamper" src="/founding-hamper.webp" alt="">
    <h1 tabindex="-1">Your Founding 100 privileges</h1>
    <p class="survey-lead">Founding 100 is for the first 100 families of GharSahyogi. This is what members get.</p>
    <ul class="survey-privileges">${privileges.map(item => `<li><h2>${escape(item.title)}</h2><p>${escape(item.description)}</p></li>`).join('')}</ul>
    <p>First, please answer our survey. Our team then adds families to Founding 100 one by one, until all 100 places are taken.</p>
    <p>There are no right or wrong answers. Please tell us what is true for your home.</p>
    <div class="survey-continue"><button class="btn btn-primary" type="button" data-welcomed>Continue to the survey</button></div>`, focus);
}
function opening(focus) {
  show(`<h1 tabindex="-1">How does your household manage today?</h1>
    <p class="survey-lead">We are learning how families here manage help at home, so we can plan our services.</p>
    <p>It takes 6 to 8 minutes. You can skip any question, or stop at any time. Taking part is free.</p>
    <p>One adult who helps arrange support at home should answer for the household.</p>
    <form method="post" data-start>
      <label><span>Your society or sector</span><input name="place" maxlength="100" autocomplete="off"></label>
      <label><span>Visit ID (written on your card)</span><input name="visit" maxlength="20" autocomplete="off" autocapitalize="characters"></label>
      <p class="survey-care">Please leave out your name, phone number and flat number.</p>
      <button class="btn btn-primary" type="submit">Agree and start</button>
      <p><a href="/privacy" target="_blank" rel="noopener">Privacy notice<span class="visually-hidden"> (opens in a new tab)</span></a></p>
    </form>`, focus);
  main.querySelector('[name=place]').value = state.place;
  main.querySelector('[name=visit]').value = state.visit;
}
function draw(focus = true) {
  if (!state.welcomed && privileges.length) return welcome(focus);
  if (state.at === null) return opening(focus);
  const list = asked();
  const index = Math.max(0, list.findIndex(item => item.number === state.at));
  const question = list[index];
  state.at = question.number;
  const { id, title, options, many, intro } = question;
  const chosen = [state.answers[id]].flat();
  show(`<progress max="${list.length}" value="${index + 1}" aria-label="Progress"></progress>
    <form method="post" data-question="${escape(question.number)}">
      ${intro ? `<div class="survey-plan">${intro.map(line => `<p>${line}</p>`).join('')}</div>` : ''}
      <h1 id="question" tabindex="-1">${title}</h1>
      <fieldset aria-labelledby="question"><p class="survey-care">${many ? 'Choose all that fit' : 'Choose one'}</p>
        <div class="survey-choices">${options.map(([value, label]) => `<label class="pick"><input type="${many ? 'checkbox' : 'radio'}" name="${id}" value="${value}"${chosen.includes(value) ? ' checked' : ''}><span>${label}</span></label>`).join('')}</div></fieldset>
      ${problem}
      <div class="survey-buttons"><button class="btn btn-secondary" type="button" data-back>Back</button><button class="btn btn-primary" type="submit" data-next>${index === list.length - 1 ? 'Send answers' : 'Next'}</button></div>
    </form>`, focus);
}
function finished(answers) {
  const next = answers.next_step === 'read' ? '<p><a class="btn btn-primary" href="/services">Read about our services</a></p>'
    : answers.next_step === 'invitation' ? '<p>Scan the QR code on your own printed invitation. Benefits are not final yet. We will never ask you for an OTP.</p>'
      : answers.contact_how && answers.contact_how !== 'no' ? '<p>Your answers do not include your number. Leave it on our Help page and we will contact you once.</p><p><a class="btn btn-primary" href="/help">Leave your number</a></p>' : '';
  show(`<h1 tabindex="-1">Thank you. Your answers are saved.</h1><p class="survey-lead">They will help us plan our services.</p>${next}
    <p><button class="btn btn-secondary" type="button" data-again>Answer for another household</button></p>`);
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
  const { id, many, alone } = question;
  const boxes = [...form.querySelectorAll('input')];
  // "Never" and the like clear the other answers, and the other way round.
  if (alone && event.target.checked) for (const box of boxes) if ((box.value === alone) !== (event.target.value === alone)) box.checked = false;
  const chosen = boxes.filter(box => box.checked).map(box => box.value);
  state.answers[id] = many ? chosen : chosen[0];
  keep();
  // An answer can add or take away the questions after it.
  form.querySelector('[data-next]').textContent = asked().at(-1).number === state.at ? 'Send answers' : 'Next';
});
main.addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.target;
  if (form.matches('[data-start]')) {
    state.at = '1';
    keep();
    return draw();
  }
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
  if (event.target.closest('[data-back]')) move(-1);
  if (event.target.closest('[data-welcomed]')) { state.welcomed = true; keep(); draw(); }
  if (event.target.closest('[data-again]')) draw();
});

setupLanguage(api, () => null);
await startLanguage();
// Without them the survey still opens.
({ privileges } = await api('survey/privileges').catch(() => ({ privileges })));
draw(false);
