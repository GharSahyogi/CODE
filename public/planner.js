import { services } from './services.js';
import { weekdays, dayParts } from './areas.js';
import { escape } from './components.js';

// The homepage week planner, drawn as a masala dabba with one bowl for each day. Days and times of day use the same ids as a care request,
// so the choice carries straight into the request form.
const start = {category:'Cooking', days:['mon','tue','wed','thu','fri'], periods:['evening']};
const partLabel = label => label.match(/^(.*?) \((.*)\)$/).slice(1);
const pick = (choices, chosen) => choices.filter(([id]) => chosen.includes(id)).map(([id]) => id);

const list = words => words.length < 2 ? words.join('') : words.slice(0, -1).join(', ') + ' and ' + words.at(-1);
const fullDays = {mon:'Mondays', tue:'Tuesdays', wed:'Wednesdays', thu:'Thursdays', fri:'Fridays', sat:'Saturdays', sun:'Sundays'};

export function describePlan({category, days, periods}) {
  const chosen = pick(weekdays, days);
  const parts = pick(dayParts, periods);
  if (!chosen.length) return 'Choose at least one day.';
  if (!parts.length) return 'Choose at least one time of day.';
  const key = chosen.join();
  const when = chosen.length === 7 ? 'every day' : key === 'mon,tue,wed,thu,fri' ? 'on weekdays'
    : key === 'sat,sun' ? 'at weekends' : 'on ' + list(chosen.map(id => fullDays[id]));
  const time = parts.length === dayParts.length ? 'at any time' : list(parts.map(id => id === 'night' ? 'at night' : 'in the ' + id));
  return `${category} ${when}, ${time}.`;
}

export const planComplete = plan => Boolean(plan.days.length && plan.periods.length);

export function readPlan(form) {
  const data = new FormData(form);
  return {category:data.get('category'), days:data.getAll('days'), periods:data.getAll('periods')};
}

export function planner() {
  return `<form class="planner" data-planner aria-labelledby="planner-title">
    <h2 id="planner-title">When do you need help?</h2>
    <fieldset class="planner-services"><legend class="visually-hidden">Service</legend>
      ${services.map(({name}) => `<label><input type="radio" name="category" value="${escape(name)}" ${name === start.category ? 'checked' : ''}><span>${escape(name)}</span></label>`).join('')}
    </fieldset>
    <fieldset class="planner-days"><legend class="visually-hidden">Days</legend>
      <div class="tin">
        ${weekdays.map(([id, label]) => `<label data-day="${id}"><input type="checkbox" name="days" value="${id}" ${start.days.includes(id) ? 'checked' : ''}><i class="spice"></i><span>${label}</span></label>`).join('')}
      </div>
    </fieldset>
    <fieldset class="planner-times"><legend class="visually-hidden">Times of day</legend>
      ${dayParts.map(([id, label]) => {
        const [name, hours] = partLabel(label);
        return `<label><input type="checkbox" name="periods" value="${id}" ${start.periods.includes(id) ? 'checked' : ''}><span>${name}<small>${hours}</small></span></label>`;
      }).join('')}
    </fieldset>
    <div class="planner-result">
      <p role="status" data-plan-summary>${escape(describePlan(start))}</p>
      <button class="btn btn-primary" type="submit">Request ${escape(start.category.toLowerCase())}</button>
      <small>Free to send. You add your area and budget next.</small>
    </div>
  </form>`;
}

export function setupPlanner(root) {
  root.addEventListener('change', event => {
    const form = event.target.closest('[data-planner]');
    if (!form) return;
    form.dataset.touched = ''; // Ends the opening animation, so bowls answer taps at once.
    const plan = readPlan(form);
    form.querySelector('[data-plan-summary]').textContent = describePlan(plan);
    form.querySelector('[type=submit]').textContent = 'Request ' + plan.category.toLowerCase();
  });
}
