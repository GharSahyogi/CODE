import { languageLink } from './language.js';
import { serviceUrl } from './catalogue-view.js';
import { setupPlanner } from './planner.js';
import { siteData } from './site-data.js';
import { soundButton } from './sound.js';

const links = [['/services', 'Services'], ['/plans', 'Plans'], ['/how-it-works', 'How it works'], ['/help', 'Help']];
const here = path => location.pathname === path || path === '/services' && location.pathname.startsWith('/services/');
export const homeNavigation = () => `${links.map(([path, name]) => `<a href="${path}"${here(path) ? ' aria-current="page"' : ''}>${name}</a>`).join('')}<a class="nav-extra" href="/join">Work with us</a>
  ${languageLink('btn btn-ghost language-link')}${soundButton()}
  <button type="button" class="btn btn-ghost" data-action="login">Sign in</button>
  <a class="btn btn-primary" href="/plans">Choose a plan</a>`;

// The search on the homepage: choosing a service shows its drawing and price, and sending it opens its plans. Without
// this script it searches the services instead.
const chosenIn = form => form.elements.q.selectedOptions[0].dataset.id;
function setupSearch(main) {
  main.addEventListener('change', event => {
    const form = event.target.form;
    if (!form?.matches('[data-home-search]')) return;
    const id = chosenIn(form);
    for (const art of main.querySelectorAll('[data-art]')) art.toggleAttribute('data-current', art.dataset.art === id);
    for (const price of form.querySelectorAll('[data-from]')) price.hidden = price.dataset.from !== id;
  });
  main.addEventListener('submit', event => {
    if (!event.target.matches('[data-home-search]')) return;
    event.preventDefault();
    location.href = serviceUrl(chosenIn(event.target)) + '#care-plans';
  });
}

// The sample dashboard: two questions with answers, and a date that shows the last day.
const longDate = new Intl.DateTimeFormat('en-IN', { weekday:'short', day:'numeric', month:'short', year:'numeric', timeZone:'UTC' });
function setupSample(main) {
  main.addEventListener('click', event => {
    const sample = event.target.closest('[data-sample]');
    const button = event.target.closest('[data-sample-answer], [data-sample-again]');
    if (!sample || !button) return;
    const said = button.dataset.sampleAnswer;
    sample.querySelector('[data-sample-ask]').hidden = Boolean(said);
    for (const reply of sample.querySelectorAll('[data-sample-said]')) reply.hidden = reply.dataset.sampleSaid !== said;
    sample.querySelector(said ? `[data-sample-said="${said}"] button` : '[data-sample-answer]').focus();
  });
  main.addEventListener('change', event => {
    if (!event.target.matches('[data-cancel-on]')) return;
    const plan = siteData().plans?.find(item => item.id === Number(main.querySelector('[data-planner] [name=plan]')?.value));
    const day = event.target.valueAsNumber;
    main.querySelector('[data-last-day]').textContent = Number.isNaN(day) ? 'You’ll see your last day before you confirm.'
      : `Your last day would be ${longDate.format(day + (plan?.notice_days ?? 0) * 86_400_000)}.`;
  });
}

export function setupHomepage(main, nav) {
  setupPlanner(main, siteData);
  setupSearch(main);
  setupSample(main);
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !nav.hasAttribute('data-open')) return;
    const toggle = document.querySelector('#toggle-menu');
    toggle.click();
    toggle.focus();
  });
}
