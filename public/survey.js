// The household survey page: one question at a time, answered by tapping, then the person's details if they
// want to leave them (public/survey-questions.js). Every part is optional.
import { createApiClient } from './api-client.js';
import { escape } from './components.js';
import { language, setupLanguage, startLanguage } from './language.js';
import { shownQuestions } from './survey-questions.js';

const main = document.querySelector('#survey');
const api = createApiClient();
const place = 'survey-15';
const fresh = () => ({ attempt:crypto.randomUUID(), welcomed:false, visit:'', place:'', at:null, answers:{} });

// The answers are kept in this tab only, so a refresh or a change of language loses nothing. Cleared once they are
// sent. Names and numbers are never kept here, because a phone or tablet may be shared.
let state = fresh();
try { state = { ...state, ...JSON.parse(sessionStorage.getItem(place)) }; } catch { /* Start again. */ }
const keep = () => { try { sessionStorage.setItem(place, JSON.stringify(state)); } catch { /* Private windows may refuse. */ } };
const forget = () => { try { sessionStorage.removeItem(place); } catch { /* Nothing was kept. */ } };

const asked = () => shownQuestions(state.answers);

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
    <p>First, please answer our survey and leave your details at the end. Our team then adds families to Founding 100 one by one, until all 100 places are taken.</p>
    <p>There are no right or wrong answers. Please tell us what is true for your home.</p>
    <div class="survey-continue"><button class="btn btn-primary" type="button" data-welcomed>Continue to the survey</button></div>`, focus);
}
function opening(focus) {
  show(`<h1 tabindex="-1">Help us understand what families need</h1>
    <p class="survey-lead">We are conducting a short survey to understand how families manage everyday responsibilities and find support for cooking, childcare, mother care and elderly care.</p>
    <p>It takes about 4 to 5 minutes. You can skip any question, or stop at any time. Taking part is free.</p>
    <p>One adult who helps arrange support at home should answer for the household.</p>
    <form method="post" data-start>
      <label><span>Your society or sector</span><input name="place" maxlength="100" autocomplete="off"></label>
      <label><span>Visit ID (if there is one on your card)</span><input name="visit" maxlength="20" autocomplete="off" autocapitalize="characters"></label>
      <button class="btn btn-primary" type="submit">Agree and start</button>
      <p><a href="/privacy" target="_blank" rel="noopener">Privacy notice<span class="visually-hidden"> (opens in a new tab)</span></a></p>
    </form>`, focus);
  main.querySelector('[name=place]').value = state.place;
  main.querySelector('[name=visit]').value = state.visit;
}
function details(focus) {
  show(`<progress max="1" value="1" aria-label="Progress"></progress>
    <h1 tabindex="-1">Would you like to join Founding 100?</h1>
    <p class="survey-lead">Leave your details and our team can contact you. We add families one by one, until all 100 places are taken.</p>
    <form method="post" data-details>
      <label><span>Your name</span><input name="name" required maxlength="80" autocomplete="name"></label>
      <label><span>Where do you live? (society, sector and city)</span><input name="home" required maxlength="200" autocomplete="off"></label>
      <label><span>Mobile number</span><input name="phone" type="tel" required maxlength="20" autocomplete="tel"></label>
      <label><span>Email, such as Gmail (optional)</span><input name="email" type="email" maxlength="254" autocomplete="email"></label>
      <label class="consent"><input type="checkbox" name="agreed" required><span>GharSahyogi may use these details to contact me about Founding 100 and its services.</span></label>
      <p class="survey-care">Your details are saved with your answers. Only our team can see them, and you can ask us to delete them from the Help page. We will never ask you for an OTP.</p>
      ${problem}
      <div class="survey-send"><button class="btn btn-primary" type="submit" data-send>Send with my details</button><button class="btn btn-secondary" type="submit" formnovalidate data-send="without">Send without my details</button></div>
      <button class="btn btn-ghost" type="button" data-back>Back</button>
    </form>`, focus);
  main.querySelector('[name=home]').value = state.place;
}
function draw(focus = true) {
  if (!state.welcomed && privileges.length) return welcome(focus);
  if (state.at === null) return opening(focus);
  if (state.at === 'details') return details(focus);
  const list = asked();
  const index = Math.max(0, list.findIndex(item => item.number === state.at));
  const question = list[index];
  state.at = question.number;
  const { id, title, options, many, most, intro } = question;
  const chosen = [state.answers[id]].flat();
  show(`<progress max="${list.length + 1}" value="${index + 1}" aria-label="Progress"></progress>
    <form method="post" data-question="${escape(question.number)}">
      ${intro ? `<div class="survey-plan">${intro.map(line => `<p>${line}</p>`).join('')}</div>` : ''}
      <h1 id="question" tabindex="-1">${title}</h1>
      <fieldset aria-labelledby="question"><p class="survey-care">${most ? 'Choose up to two' : many ? 'Choose all that fit' : 'Choose one'}</p>
        <div class="survey-choices">${options.map(([value, label]) => `<label class="pick"><input type="${many ? 'checkbox' : 'radio'}" name="${id}" value="${value}"${chosen.includes(value) ? ' checked' : ''}><span>${label}</span></label>`).join('')}</div></fieldset>
      <div class="survey-buttons"><button class="btn btn-secondary" type="button" data-back>Back</button><button class="btn btn-secondary" type="button" data-skip>Skip</button><button class="btn btn-primary" type="submit" data-next>Next</button></div>
    </form>`, focus);
  if (most) limit(question);
}
// With as many answers as allowed, the others can't be pressed until one is taken away.
function limit({ most }) {
  const boxes = [...main.querySelectorAll('.survey-choices input')];
  const full = boxes.filter(box => box.checked).length >= most;
  for (const box of boxes) box.disabled = full && !box.checked;
}
function finished(shared) {
  show(`<h1 tabindex="-1">Thank you. Your answers are saved.</h1>
    <p class="survey-lead">${shared ? 'We have your details, and our team can now contact you about Founding 100.' : 'They will help us plan our services.'}</p>
    <p><button class="btn btn-secondary" type="button" data-again>Answer for another household</button></p>`);
}

function complain(form, message) {
  const box = form.querySelector('.error');
  box.textContent = message;
  box.hidden = false;
}
function move(step) {
  const list = asked();
  const index = (state.at === 'details' ? list.length : list.findIndex(item => item.number === state.at)) + step;
  state.at = index < 0 ? null : list[index]?.number ?? 'details';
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
  const { id, many, most, alone } = question;
  const boxes = [...form.querySelectorAll('input')];
  // "Never" and the like clear the other answers, and the other way round.
  if (alone && event.target.checked) for (const box of boxes) if ((box.value === alone) !== (event.target.value === alone)) box.checked = false;
  const chosen = boxes.filter(box => box.checked).map(box => box.value);
  state.answers[id] = many ? chosen : chosen[0];
  keep();
  if (most) limit(question);
});
main.addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.target;
  if (form.matches('[data-start]')) {
    state.at = '1';
    keep();
    return draw();
  }
  if (!form.matches('[data-details]')) return move(1);
  const buttons = form.querySelectorAll('[data-send]');
  if (buttons[0].disabled) return;
  const shared = event.submitter?.dataset.send !== 'without';
  const { name, home, phone, email, agreed } = form.elements;
  for (const button of buttons) button.disabled = true;
  try {
    await api('survey/send', { attempt:state.attempt, visit:state.visit, place:state.place, language:language(), answers:state.answers,
      ...(shared ? { details:{ name:name.value, home:home.value, phone:phone.value, email:email.value, agreed:agreed.checked } } : {}) });
    state = fresh();
    forget();
    finished(shared);
  } catch (error) {
    complain(form, error.message);
    for (const button of buttons) button.disabled = false;
  }
});
main.addEventListener('click', event => {
  if (event.target.closest('[data-back]')) move(-1);
  // Skipping leaves the question unanswered, so it also takes back an answer someone would rather not give.
  if (event.target.closest('[data-skip]')) {
    delete state.answers[asked().find(item => item.number === state.at).id];
    move(1);
  }
  if (event.target.closest('[data-welcomed]')) { state.welcomed = true; keep(); draw(); }
  if (event.target.closest('[data-again]')) draw();
});

setupLanguage(api, () => null);
await startLanguage();
// Without them the survey still opens.
({ privileges } = await api('survey/privileges').catch(() => ({ privileges })));
draw(false);
