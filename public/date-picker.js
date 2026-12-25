// The calendar that opens from a date, month, or date-and-time field, in place of the browser's own. The field can
// still be typed into. Pressing the month's name goes up to months, then years, so a birthday is a few presses away.
import { indiaDate } from './agreement-terms.js';
import { weekdays } from './areas.js';
import { fieldName, halfHours, offScreen, ownPickers, panelHome, placeBeside, setField, timeName } from './picker.js';

const kinds = ['date', 'month', 'datetime-local'];
// Some browsers treat a month field as plain text, so ask for the type it was written with.
const kindOf = field => field?.localName === 'input' && kinds.includes(field.getAttribute('type')) ? field.getAttribute('type') : null;
const format = options => { const text = new Intl.DateTimeFormat('en-IN', {timeZone:'UTC', ...options}); return date => text.format(Date.parse(date + 'T00:00Z')); };
const dayName = format({weekday:'short', day:'numeric', month:'short', year:'numeric'});
const monthName = format({month:'long', year:'numeric'}), shortMonth = format({month:'short'});
const two = number => String(number).padStart(2, '0');
const add = (date, days) => new Date(Date.parse(date + 'T00:00Z') + days * 86_400_000).toISOString().slice(0, 10);
// Moves by whole months and stays inside the shorter ones: 31 January and one month is 28 February.
function addMonths(date, count) {
  const [year, month, day] = date.split('-').map(Number);
  const first = new Date(Date.UTC(year, month - 1 + count, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return `${first.getUTCFullYear()}-${two(first.getUTCMonth() + 1)}-${two(Math.min(day, last))}`;
}

let open = null; // {field, kind, panel, view, at, date, time}
const range = ({field}, length) => [field.min?.slice(0, length) || '0001', field.max?.slice(0, length) || '9999'];
const allowed = (state, value) => { const [from, to] = range(state, value.length); return value >= from && value <= to; };
const arrow = path => `<svg viewBox="0 0 12 12" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;
const button = (value, text, state, {chosen = false, now = false, label = ''} = {}) => `<button type="button" data-value="${value}" ${allowed(state, value) ? '' : 'disabled'} tabindex="${state.at.startsWith(value) ? 0 : -1}"
  ${label ? `aria-label="${label}"` : ''} aria-pressed="${chosen}" ${now ? 'aria-current="date"' : ''}>${text}</button>`;

function body(state) {
  const {view, at, date} = state;
  const year = Number(at.slice(0, 4)), today = indiaDate();
  if (view === 'years') {
    const first = year - year % 12;
    return `<div class="date-grid is-wide">${Array.from({length:12}, (_, index) => button(String(first + index), first + index, state, {chosen:date?.startsWith(String(first + index))})).join('')}</div>`;
  }
  if (view === 'months') return `<div class="date-grid is-wide">${Array.from({length:12}, (_, index) => {
    const month = `${year}-${two(index + 1)}`;
    return button(month, shortMonth(month + '-01'), state, {chosen:date?.startsWith(month), now:today.startsWith(month), label:`${shortMonth(month + '-01')} ${year}`});
  }).join('')}</div>`;
  const first = at.slice(0, 8) + '01';
  const gap = (new Date(first + 'T00:00Z').getUTCDay() + 6) % 7;
  const length = Number(add(addMonths(first, 1), -1).slice(8));
  return `<div class="date-grid"><div class="date-week" aria-hidden="true">${weekdays.map(([, label]) => `<span>${label}</span>`).join('')}</div>${'<span></span>'.repeat(gap)}${Array.from({length}, (_, index) => {
    const day = add(first, index);
    return button(day, index + 1, state, {chosen:day === date, now:day === today, label:dayName(day)});
  }).join('')}</div>`;
}
function draw(keepFocus = false) {
  const {panel, view, at, kind, field, time, date} = open;
  const year = Number(at.slice(0, 4)), first = year - year % 12;
  const title = {days:monthName(at), months:String(year), years:`${first}–${first + 11}`}[view];
  const what = {days:'month', months:'year', years:'years'}[view];
  const today = indiaDate().slice(0, kind === 'month' ? 7 : 10);
  panel.innerHTML = `<div class="date-side"><div class="date-head">
      <button type="button" data-turn="-1" aria-label="Previous ${what}">${arrow('M7.5 2.5 4 6l3.5 3.5')}</button>
      ${view === 'years' ? `<strong>${title}</strong>` : `<button type="button" data-up>${title}</button>`}
      <button type="button" data-turn="1" aria-label="Next ${what}">${arrow('M4.5 2.5 8 6 4.5 9.5')}</button></div>
    ${body(open)}
    <div class="date-foot">${kind === 'datetime-local' ? '' : `<button type="button" data-today ${allowed(open, today) ? '' : 'disabled'}>${kind === 'month' ? 'This month' : 'Today'}</button>`}
      ${field.required || !field.value ? '' : '<button type="button" data-clear>Clear</button>'}</div></div>
    ${kind === 'datetime-local' ? `<div class="date-times" role="group" aria-label="Time" tabindex="0">${halfHours.map(item =>
      `<button type="button" data-time="${item}" tabindex="-1" aria-pressed="${item === time}" ${date && !allowed(open, `${date}T${item}`) ? 'disabled' : ''}>${timeName(item)}</button>`).join('')}</div>` : ''}`;
  if (kind === 'datetime-local') {
    const list = panel.querySelector('.date-times');
    const near = list.querySelector(`[data-time="${halfHours.findLast(item => item <= (time ?? '09:00'))}"]`);
    list.scrollTop = near.offsetTop - list.offsetTop - 40;
  }
  placeBeside(field, panel, {tallest:440});
  if (keepFocus) panel.querySelector('.date-grid [tabindex="0"]')?.focus({preventScroll:true});
}
function close(focus = false) {
  if (!open) return;
  const {field, panel} = open;
  open = null;
  panel.remove();
  field.removeAttribute('data-open');
  if (focus) field.focus({preventScroll:true});
}
function show(field, keyboard = false) {
  close();
  const kind = kindOf(field);
  const [value, time = null] = field.value.split('T');
  const good = /^\d{4}-\d{2}(-\d{2})?$/.test(value) ? value : null;
  let at = good ? (kind === 'month' ? good.slice(0, 7) + '-01' : good) : indiaDate();
  const [from, to] = range({field}, 10);
  if (at < from) at = (from + '-01').slice(0, 10);
  if (at > to) at = (to + '-01').slice(0, 10);
  const panel = document.createElement('div');
  panel.className = 'picker date-picker';
  panel.popover = 'manual';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', fieldName(field));
  panelHome(field).append(panel);
  open = {field, kind, panel, view:kind === 'month' ? 'months' : 'days', at, date:good, time:time?.slice(0, 5) ?? null};
  field.setAttribute('data-open', '');
  panel.showPopover();
  draw(keyboard);
  panel.addEventListener('mousedown', event => event.preventDefault()); // Typing carries on in the field.
  panel.addEventListener('click', press);
}
function commit() {
  const {field, date, time, kind} = open;
  if (kind !== 'datetime-local') { close(true); setField(field, date); return; }
  if (date && time) setField(field, `${date}T${time}`);
}
function press(event) {
  const pressed = event.target.closest('button');
  if (!pressed || !open) return;
  const inside = open.panel.contains(document.activeElement);
  const {value, turn, time} = pressed.dataset;
  const {view, kind, at} = open;
  if (turn) {
    open.at = addMonths(at, turn * {days:1, months:12, years:144}[view]);
    draw();
    if (inside) open.panel.querySelector(`[data-turn="${turn}"]`).focus({preventScroll:true});
  } else if ('up' in pressed.dataset) { open.view = view === 'days' ? 'months' : 'years'; draw(inside); }
  else if ('today' in pressed.dataset) { open.date = indiaDate().slice(0, kind === 'month' ? 7 : 10); commit(); }
  else if ('clear' in pressed.dataset) { const {field} = open; close(true); setField(field, ''); }
  else if (time) {
    open.time = time;
    if (open.date) { commit(); close(true); } else draw();
  } else if (view === 'years') { open.at = value + at.slice(4); open.view = 'months'; draw(inside); }
  else if (view === 'months' && kind !== 'month') { open.at = addMonths(value + '-01', 0); open.view = 'days'; draw(inside); }
  else {
    open.date = value;
    if (kind !== 'month') open.at = value;
    if (kind === 'datetime-local') { if (open.time && !allowed(open, `${value}T${open.time}`)) open.time = null; commit(); draw(inside); }
    else commit();
  }
}
// Arrows move by a day, a week, or a month's row.
function move(key) {
  const {view, at} = open;
  const by = {ArrowLeft:-1, ArrowRight:1, ArrowUp:view === 'days' ? -7 : -3, ArrowDown:view === 'days' ? 7 : 3}[key];
  if (view === 'days') return by ? add(at, by) : key === 'PageUp' ? addMonths(at, -1) : key === 'PageDown' ? addMonths(at, 1) : null;
  return by ? addMonths(at, by * (view === 'years' ? 12 : 1)) : null;
}
function keydown(event) {
  const stop = () => { event.preventDefault(); event.stopPropagation(); };
  if (!open) {
    if (kindOf(event.target) && event.key === 'ArrowDown' && event.altKey && ownPickers()) { stop(); show(event.target, true); }
    return;
  }
  const {panel} = open;
  if (event.key === 'Escape') { stop(); return close(true); }
  if (!panel.contains(event.target)) {
    if (event.key === 'ArrowDown' && event.altKey) { stop(); draw(true); }
    else if (!['Shift', 'Alt', 'Control', 'Meta'].includes(event.key)) close(); // Typing or tabbing on in the field.
    return;
  }
  const times = event.target.closest('.date-times');
  if (times && ['ArrowDown', 'ArrowUp'].includes(event.key)) {
    stop();
    const list = [...times.querySelectorAll('button:not(:disabled)')];
    const from = list.indexOf(document.activeElement);
    const chosen = list.findIndex(item => item.getAttribute('aria-pressed') === 'true');
    const next = from < 0 ? Math.max(0, chosen < 0 ? list.findIndex(item => item.dataset.time === '09:00') : chosen) : from + (event.key === 'ArrowDown' ? 1 : -1);
    list[Math.max(0, Math.min(list.length - 1, next))]?.focus();
  } else if (event.target.closest('.date-grid')) {
    const to = move(event.key);
    if (!to) return;
    stop();
    if (allowed(open, to.slice(0, {days:10, months:7, years:4}[open.view]))) { open.at = to; draw(true); }
  }
}
export function setupDatePickers() {
  document.addEventListener('click', event => {
    const field = event.target;
    if (!kindOf(field) || field.disabled || field.readOnly || !ownPickers()) return;
    event.preventDefault(); // Stops the browser's own calendar.
    if (open?.field !== field) show(field);
  }, true);
  document.addEventListener('mousedown', event => { if (open && !open.panel.contains(event.target) && event.target !== open.field) close(); });
  document.addEventListener('keydown', keydown, true);
  document.addEventListener('focusout', () => setTimeout(() => {
    if (open && document.activeElement !== open.field && !open.panel.contains(document.activeElement)) close();
  }));
  const follow = event => { if (open && !(event?.target instanceof Node && open.panel.contains(event.target))) offScreen(open.field) ? close() : placeBeside(open.field, open.panel, {tallest:440}); };
  addEventListener('scroll', follow, {capture:true, passive:true});
  addEventListener('resize', follow);
  addEventListener('blur', () => close());
}
