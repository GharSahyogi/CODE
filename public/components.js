import { rateUnits } from './services.js';
import { checks } from './checks.js';
import { cities, weekdays, dayParts, areaText, availabilityText, whenText } from './areas.js';

export const escape = value => String(value ?? '').replace(/[&<>"']/g, character => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
})[character]);

// What people typed or are called: shown as they wrote it, and never translated.
export const own = text => text ? `<span data-own>${escape(text)}</span>` : '';

// "+91 98765 43210", ready to call.
export const phoneText = phone => String(phone ?? '').replace(/^\+91(\d{5})(\d{5})$/, '+91 $1 $2');
export const phoneLink = phone => phone ? `<a class="phone" href="tel:${escape(phone)}">${escape(phoneText(phone))}</a>` : '';

export const money = value => new Intl.NumberFormat('en-IN', {
  style:'currency', currency:'INR', maximumFractionDigits:0
}).format(value);
// Plans, agreements and payments are stored in paise. Shows the paise only when there are some.
export const paise = value => new Intl.NumberFormat('en-IN', {
  style:'currency', currency:'INR', minimumFractionDigits:value % 100 ? 2 : 0, maximumFractionDigits:2
}).format(value / 100);

export const statuses = {
  submitted:'Finding a professional', requested:'Asking a professional', accepted:'Ready for approval',
  family_accepted:'Approved by family', declined:'Declined', connected:'Matched', cancelled:'Cancelled'
};

export const badge = status => `<span class="status" data-status="${escape(status)}">${escape(statuses[status] || status)}</span>`;
export const row = (content, attributes = '') => `<article class="row" ${attributes}>${content}</article>`;
export const panel = (title, content, attributes = '') => `<section class="panel" ${attributes}><h2>${title}</h2>${content}</section>`;
// A dashboard: what needs doing, and beside it the things to reach for now and then, joined on one surface.
// end: reading for later. It sits under the main column, and comes last on a phone.
export const columns = (main, side, end = '') => `<div class="columns"><div class="column-main">${main}</div><div class="column-side">${side}</div>${end ? `<div class="column-end">${end}</div>` : ''}</div>`;
export const empty = message => `<p class="muted">${escape(message)}</p>`;
// One of a few choices, side by side. They are ordinary radio buttons, so they work with a keyboard and before any script.
export const segments = (name, legend, options, chosen) => `<fieldset class="segments"><legend class="visually-hidden">${legend}</legend>${options.map(([value, label]) =>
  `<label><input type="radio" name="${name}" value="${value}" ${value === chosen ? 'checked' : ''}><span>${label}</span></label>`).join('')}</fieldset>`;
export const field = (label, name, value = '', type = 'text', extra = '') =>
  `<label>${label}<input name="${name}" type="${type}" value="${escape(value)}" ${extra}></label>`;

// Labelled facts about a request or profile. Empty values are left out. Values must already be escaped.
// Mark free text as 'long' to give it the full width.
export const facts = pairs => `<dl class="facts">${pairs.filter(([, value]) => value).map(([label, value, size]) =>
  `<div${size ? ` class="is-${size}"` : ''}><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>`;

export function category(value, categories) {
  return `<label>Service<select name="category" required>
    <option value="">Choose a service</option>
    ${categories.map(item => `<option ${item === value ? 'selected' : ''}>${escape(item)}</option>`).join('')}
  </select></label>`;
}

// Links to read beside a consent box. They sit outside its label, so a tap either ticks the box or opens the page,
// and they open in a new tab, so nothing already typed is lost.
export const readingLinks = pages => `<p class="consent-links">${pages.map(({path, title}) =>
  `<a href="${escape(path)}" target="_blank" rel="noopener">${escape(title)}<span class="visually-hidden"> (opens in a new tab)</span></a>`).join('')}</p>`;
export const privacyLink = readingLinks([{path:'/privacy', title:'Privacy notice'}]);

export function form(path, fields, label, message) {
  const consent = ({
    register:'I consent to GharSahyogi using my details to create and manage my account.',
    'people/join':'I consent to GharSahyogi using my details to create and manage my account.',
    'sign-in/finish':'I consent to GharSahyogi using my details to create and manage my account.',
    requirements:'I consent to GharSahyogi using these details to set up my subscription and find a professional.'
  })[path];
  // method: if a form is ever sent before the script is ready, what was typed stays out of the address.
  return `<form data-api="${path}" data-message="${message}" method="post">
    ${fields}${consent ? `<label class="consent"><input type="checkbox" name="consent" required><span>${consent}</span></label>${privacyLink}` : ''}
    <p class="error" role="alert" hidden></p><button class="btn btn-primary" type="submit">${label}</button>
  </form>`;
}

export function action(label, path, id, extras = '', variant = 'secondary') {
  return `<button type="button" class="btn btn-${variant}" data-api="${path}" data-id="${id}" ${extras}>${label}</button>`;
}

export function rateFields(amountName, amount = '', unit = '') {
  const family = amountName === 'budget';
  return `<div class="rate-fields">
    ${field(family ? 'Your budget (₹)' : 'Pay you’d like (₹)', amountName, amount, 'number', 'required min="0" max="1000000"')}
    <label>${family ? 'Budget period' : 'Pay period'}<select name="${amountName}_unit" required>
      <option value="">Choose a period</option>
      ${rateUnits.map(value => `<option value="${value}" ${unit === value ? 'selected' : ''}>Per ${value}</option>`).join('')}
    </select></label>
  </div>`;
}

export function rate(amount, unit) {
  return money(amount) + (rateUnits.includes(unit) ? ' per ' + unit : ' (period unspecified)');
}

// What a family's request costs: the plan's exact price, or the budget they typed.
export const requestPrice = item => item.plan_price_paise ? paise(item.plan_price_paise) + (item.plan_months ? ` for ${item.plan_months} months` : ` per ${escape(item.budget_unit)}`) : rate(item.budget, item.budget_unit);

export function visitLength(minutes) {
  return [minutes >= 60 && Math.floor(minutes / 60) + ' hr', minutes % 60 && minutes % 60 + ' min'].filter(Boolean).join(' ');
}

export const area = item => escape(areaText(item));
// "Mon, Tue · evening" reads as "Mon, Tue (evening)" on screen.
export const availability = item => escape(availabilityText(item)).replace(/ · (.*)$/, ' ($1)');

// The days and times someone is usually free, as a row of bowls. Left out when they haven't said.
export function usualWeek(item) {
  const when = whenText(item);
  if (!when) return '';
  return `<div class="usual-week"><p aria-hidden="true">${weekdays.map(([id, label]) => `<span${item.days.includes(id) ? ' data-free' : ''}>${label}</span>`).join('')}</p>
    <p>Usually free ${when}.</p></div>`;
}

const checkDate = new Intl.DateTimeFormat('en-IN', {day:'numeric', month:'short', year:'numeric', timeZone:'Asia/Kolkata'});
export const dateText = time => checkDate.format(time);

// Completed checks as families see them.
export function checksDone(records) {
  if (!records?.length) return '';
  return `<ul class="checks-done" aria-label="Checks by our team">${records.map(record =>
    `<li>${escape(checks.find(check => check.id === record.kind)?.done ?? record.kind)} <span>${dateText(record.checked_at)}</span></li>`).join('')}</ul>`;
}

let listCount = 0;
export function areaFields({city = '', locality = ''} = {}, {multiple = false, required = true} = {}) {
  const list = 'locality-options-' + ++listCount;
  return `<div class="area-fields">
    <label>City<select name="city" data-city-select ${required ? 'required' : ''}>
      <option value="">${required ? 'Choose a city' : 'All cities'}</option>
      ${cities.map(item => `<option value="${item.id}" ${item.id === city ? 'selected' : ''}>${escape(item.name)}</option>`).join('')}
    </select></label>
    ${multiple
      ? field('Localities or PIN codes you serve', 'localities', locality, 'text',
        `${required ? 'required' : ''} maxlength="1100" data-suggest="${list}" placeholder="Example: Baner, Aundh, 411045"`) +
        '<small>Separate up to 10 localities with commas. Families are matched to the localities you list.</small>'
      : field('Locality or PIN code', 'locality', locality, multiple ? 'text' : 'search',
        `${required ? 'required' : ''} maxlength="100" data-suggest="${list}" autocomplete="address-level3"`)}
    <datalist id="${list}" data-locality-options></datalist>
  </div>`;
}

export function availabilityFields({days = [], periods = []} = {}, legend = 'When is help needed?',
  hint = 'We match you with someone who is free then.') {
  const boxes = (name, choices, chosen) => choices.map(([value, label]) => {
    const [title, hours] = label.split(' (');
    return `<label class="pick"><input type="checkbox" name="${name}" value="${value}" data-multi ${chosen.includes(value) ? 'checked' : ''}><span>${escape(title)}${hours ? `<small>${escape(hours.slice(0, -1))}</small>` : ''}</span></label>`;
  }).join('');
  return `<fieldset class="availability-fields"><legend>${legend}</legend>
    <div class="day-picks" role="group" aria-label="Days">${boxes('days', weekdays, days)}</div>
    <div class="time-picks" role="group" aria-label="Times of day">${boxes('periods', dayParts, periods)}</div>
    <small>Choose at least one day and one time of day. ${hint}</small>
  </fieldset>`;
}

// FormData with checkbox groups (data-multi) as arrays and single checkboxes as booleans.
export function formBody(element) {
  const data = new FormData(element);
  const body = Object.fromEntries(data);
  for (const input of element.querySelectorAll('input[type="checkbox"][name]')) {
    body[input.name] = input.hasAttribute('data-multi') ? data.getAll(input.name) : input.checked;
  }
  return body;
}

// "the Terms of service and Privacy notice", linked.
export const policyLinks = policies => 'the ' + policies.map(item => `<a href="${escape(item.path)}" target="_blank" rel="noopener">${escape(item.title)}</a>`).join(' and ');
// Added to sign-up once the founder has published terms.
export const policyConsent = policies => policies.length ? `<input type="hidden" name="policies" value="${policies.map(item => item.id).join(',')}">
  <label class="consent"><input type="checkbox" required><span>I have read and accept the ${policies.map(item => `<span>${escape(item.title)}</span>`).join(' and ')}.</span></label>${readingLinks(policies)}` : '';
