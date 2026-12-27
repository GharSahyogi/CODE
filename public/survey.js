// The household survey page: one question at a time, answered by tapping, then the person's details if they
// want to leave them (public/survey-questions.js). Every part is optional.
import { createApiClient } from './api-client.js';
import { escape } from './components.js';
import { language, setupLanguage, startLanguage } from './language.js';
import { answerText, city, mostWords, shownQuestions } from './survey-questions.js';
import { surveys } from './surveys.js';

const main = document.querySelector('#survey');
const api = createApiClient();
const survey = surveys.find(item => item.path === location.pathname) ?? surveys[0];
const place = survey.id === 1 ? 'survey-15' : `survey-${survey.id}`;
const fresh = () => ({ attempt:crypto.randomUUID(), visit:'', place:'', at:null, answers:{}, notes:{} });

// The answers are kept in this tab only, so a refresh or a change of language loses nothing. Cleared once they are
// sent. Names and numbers are never kept here, because a phone or tablet may be shared.
let state = fresh();
try { state = { ...state, ...JSON.parse(sessionStorage.getItem(place)) }; } catch { /* Start again. */ }
const keep = () => { try { sessionStorage.setItem(place, JSON.stringify(state)); } catch { /* Private windows may refuse. */ } };
const forget = () => { try { sessionStorage.removeItem(place); } catch { /* Nothing was kept. */ } };

const asked = () => shownQuestions(state.answers, survey.questions);

function show(html, focus = true) {
  main.innerHTML = `<div class="survey-page">${html}</div>`;
  if (!focus) return;
  scrollTo(0, 0);
  main.querySelector('h1').focus({ preventScroll:true });
}
const problem = '<p class="error" role="alert" hidden></p>';

function opening(focus) {
  if (survey.id === 2) return openingSecond(focus);
  show(`<h1 tabindex="-1">Tell us about a normal day at home</h1>
    <p class="survey-lead">Meals, children, parents, work. Every home finds its own way to manage, and we would like to learn from yours.</p>
    <p>We are GharSahyogi, a small team building help for families with cooking, childcare and elderly care. Before we build more, we want to listen.</p>
    <p>First tell us where you live. Then there are 15 short questions, and they take about 4 to 5 minutes. Skip any you like. There are no right or wrong answers, and “we don’t need help” is a useful answer too.</p>
    <p>One adult who helps arrange support at home should answer for the household.</p>
    <form method="post" data-start>
      <fieldset><legend>${city.title}</legend>
        <div class="survey-choices">${city.options.map(([value, label]) => `<label class="pick"><input type="radio" name="city" value="${value}" required${state.answers.city === value ? ' checked' : ''}><span>${label}</span></label>`).join('')}</div></fieldset>
      <label><span>Your society or sector</span><input name="place" maxlength="100" autocomplete="off"></label>
      <label><span>Visit ID (if there is one on your card)</span><input name="visit" maxlength="20" autocomplete="off" autocapitalize="characters"></label>
      <button class="btn btn-primary" type="submit">Agree and start</button>
      <p><a href="/privacy" target="_blank" rel="noopener">Privacy notice<span class="visually-hidden"> (opens in a new tab)</span></a></p>
    </form>`, focus);
  main.querySelector('[name=place]').value = state.place;
  main.querySelector('[name=visit]').value = state.visit;
}
function openingSecond(focus) {
  show(`<h1 tabindex="-1">Household and family support survey</h1>
    <p class="survey-lead">We are young entrepreneurs working on a startup. We would like to understand how families manage household responsibilities and find reliable professionals for their daily needs.</p>
    <p>It takes around 4 to 5 minutes. Skip any question you like.</p>
    <form method="post" data-start>
      <label><span>Where are you from? (locality or sector, and city)</span><input name="place" maxlength="100" autocomplete="off"></label>
      <button class="btn btn-primary" type="submit">Agree and start</button>
      <p><a href="/privacy" target="_blank" rel="noopener">Privacy notice<span class="visually-hidden"> (opens in a new tab)</span></a></p>
    </form>`, focus);
  main.querySelector('[name=place]').value = state.place;
}
function details(focus) {
  show(`<progress max="1" value="1" aria-label="Progress"></progress>
    <h1 tabindex="-1">Would you like to hear from us?</h1>
    <p class="survey-lead">This part is up to you. Your answers help us just as much without your name.</p>
    <form method="post" data-details>
      <label><span>Your name</span><input name="name" required maxlength="80" autocomplete="name"></label>
      <label><span>Where do you live? (society, sector and city)</span><input name="home" required maxlength="200" autocomplete="off"></label>
      <label><span>Mobile number (optional)</span><input name="phone" type="tel" maxlength="20" autocomplete="tel"></label>
      <label><span>Email, such as Gmail (optional)</span><input name="email" type="email" maxlength="254" autocomplete="email"></label>
      <label class="consent"><input type="checkbox" name="agreed" required><span>GharSahyogi may keep these details and use them to contact me about its services.</span></label>
      <p class="survey-care">Your details are saved with your answers. Only our team can see them, and you can ask us to delete them from the Help page. We will never ask you for an OTP.</p>
      ${problem}
      <div class="survey-send"><button class="btn btn-primary" type="submit" data-send>Send with my details</button><button class="btn btn-secondary" type="submit" formnovalidate data-send="without">Send without my details</button></div>
      <button class="btn btn-ghost" type="button" data-back>Back</button>
    </form>`, focus);
  const lives = state.answers.city;
  main.querySelector('[name=home]').value = [state.place, lives && lives !== 'other' && lives !== 'noida' && answerText(city, lives)].filter(Boolean).join(', ');
}
function draw(focus = true) {
  if (state.at === null) return opening(focus);
  if (state.at === 'details') return details(focus);
  const list = asked();
  const index = Math.max(0, list.findIndex(item => item.number === state.at));
  const question = list[index];
  state.at = question.number;
  const { id, title, options, many, most, intro, open } = question;
  const chosen = [state.answers[id]].flat();
  show(`<progress max="${list.length + 1}" value="${index + 1}" aria-label="Progress"></progress>
    <form method="post" data-question="${escape(question.number)}">
      ${intro ? `<div class="survey-plan">${intro.map(line => `<p>${line}</p>`).join('')}</div>` : ''}
      <h1 id="question" tabindex="-1">${title}</h1>
      ${open ? '' : `<fieldset aria-labelledby="question"><p class="survey-care">${most ? 'Choose up to two' : many ? 'Choose all that fit' : 'Choose one'}</p>
        <div class="survey-choices">${options.map(([value, label]) => `<label class="pick"><input type="${many ? 'checkbox' : 'radio'}" name="${id}" value="${value}"${chosen.includes(value) ? ' checked' : ''}><span>${label}</span></label>`).join('')}</div></fieldset>`}
      <label><span>${open ? 'Your answer, in your own words' : 'Anything else you want to say? (optional)'}</span><textarea name="note" maxlength="${mostWords(question)}" rows="${open ? 5 : 2}"></textarea></label>
      <div class="survey-buttons"><button class="btn btn-secondary" type="button" data-back>Back</button><button class="btn btn-secondary" type="button" data-skip>Skip</button><button class="btn btn-primary" type="submit" data-next>Next</button></div>
    </form>`, focus);
  main.querySelector('[name=note]').value = state.notes[id] ?? '';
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
    <p class="survey-lead">${shared ? 'We have your details too. Thank you for trusting us with them.' : 'They will help us plan our services.'}</p>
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
    if (event.target.name === 'city') state.answers.city = event.target.value;
    else state[event.target.name] = event.target.value;
    return keep();
  }
  const question = asked().find(item => item.number === form?.dataset.question);
  if (!question) return;
  const { id, many, most, alone } = question;
  if (event.target.name === 'note') {
    state.notes[id] = event.target.value;
    return keep();
  }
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
    state.at = survey.questions[0].number;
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
    await api('survey/send', { survey:survey.id, attempt:state.attempt, visit:state.visit, place:state.place, language:language(), answers:state.answers, notes:state.notes,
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
    const { id } = asked().find(item => item.number === state.at);
    delete state.answers[id];
    delete state.notes[id];
    move(1);
  }
  if (event.target.closest('[data-again]')) draw();
});

setupLanguage(api, () => null);
await startLanguage();
draw(false);
