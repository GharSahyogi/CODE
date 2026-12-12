import { rateUnits } from './services.js';

export const escape = value => String(value ?? '').replace(/[&<>"']/g, character => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
})[character]);

export const money = value => new Intl.NumberFormat('en-IN', {
  style:'currency', currency:'INR', maximumFractionDigits:0
}).format(value);

export const statuses = {
  submitted:'Submitted', requested:'Introduction requested', accepted:'Professional accepted',
  family_accepted:'Family agreed to connect', declined:'Declined', connected:'Connected', cancelled:'Cancelled'
};

export const badge = status => `<span class="status" data-status="${escape(status)}">${escape(statuses[status] || status)}</span>`;
export const row = (content, attributes = '') => `<article class="row" ${attributes}>${content}</article>`;
export const panel = (title, content, attributes = '') => `<section class="panel" ${attributes}><h2>${title}</h2>${content}</section>`;
export const empty = message => `<p class="muted">${escape(message)}</p>`;
export const field = (label, name, value = '', type = 'text', extra = '') =>
  `<label>${label}<input name="${name}" type="${type}" value="${escape(value)}" ${extra}></label>`;

export function category(value, categories) {
  return `<label>Service<select name="category" required>
    <option value="">Choose a service</option>
    ${categories.map(item => `<option ${item === value ? 'selected' : ''}>${escape(item)}</option>`).join('')}
  </select></label>`;
}

export function form(path, fields, label, message) {
  const consent = ({
    register:'I consent to GharSahyogi using my details to create and manage my account.',
    requirements:'I consent to GharSahyogi using these details to review my request and coordinate an introduction.'
  })[path];
  return `<form data-api="${path}" data-message="${message}">
    ${fields}${consent ? `<label class="consent"><input type="checkbox" required> ${consent} <a href="/privacy">Privacy notice</a></label>` : ''}
    <p class="error" role="alert" hidden></p><button class="btn btn-primary" type="submit">${label}</button>
  </form>`;
}

export function action(label, path, id, extras = '', variant = 'secondary') {
  return `<button type="button" class="btn btn-${variant}" data-api="${path}" data-id="${id}" ${extras}>${label}</button>`;
}

export function rateFields(amountName, amount = '', unit = '') {
  const family = amountName === 'budget';
  return `<div class="rate-fields">
    ${field(family ? 'Your budget (₹)' : 'Your rate (₹)', amountName, amount, 'number', 'required min="0" max="1000000"')}
    <label>${family ? 'Budget period' : 'Rate period'}<select name="${amountName}_unit" required>
      <option value="">Choose a period</option>
      ${rateUnits.map(value => `<option value="${value}" ${unit === value ? 'selected' : ''}>Per ${value}</option>`).join('')}
    </select></label>
  </div>`;
}

export function rate(amount, unit) {
  return money(amount) + (rateUnits.includes(unit) ? ' per ' + unit : ' (period unspecified)');
}

export function scheduleText(request) {
  const minutes = request.duration_minutes;
  if (!minutes) return escape(request.schedule);
  const duration = [minutes >= 60 && Math.floor(minutes / 60) + ' hr', minutes % 60 && minutes % 60 + ' min'];
  return escape(request.schedule) + ' · ' + duration.filter(Boolean).join(' ') + ' per visit';
}
