// Where the team is short of people (src/business/cover.mjs).
import { cityName, dayParts, weekdays } from './areas.js';
import { empty, escape, facts, panel, row } from './components.js';

const parts = dayParts.map(([, label]) => label.split(' (')[0]);
const names = cell => `${weekdays[Math.floor(cell / parts.length)][1]} ${parts[cell % parts.length].toLowerCase()}`;
const where = item => [item.locality, cityName(item.city)].filter(Boolean).join(', ');
function advice(item) {
  if (!item.people.length) return `Nobody works here yet. Recruit ${item.families || item.open ? 'at least two people' : 'someone'} before you promise this service.`;
  if (item.alone.length) return `Nobody can step in on ${item.alone.slice(0, 6).map(names).join(', ')}${item.alone.length > 6 ? ` and ${item.alone.length - 6} other times` : ''}, when families have regular visits.`;
  return item.open ? 'A request here is waiting for an introduction.' : '';
}
const grid = item => `<div class="table-scroll" tabindex="0" role="region" aria-label="People free in ${escape(where(item))}"><table class="cover"><thead><tr><th>Free</th>${weekdays.map(([, label]) => `<th>${label}</th>`).join('')}</tr></thead>
  <tbody>${parts.map((part, p) => `<tr><th>${part}</th>${weekdays.map((_, d) => { const cell = d * parts.length + p; const alone = item.alone.includes(cell); return `<td ${alone ? 'data-alone' : item.free[cell] ? 'data-free' : ''}>${item.free[cell]}${alone ? '<span class="visually-hidden">, but a family has visits</span>' : ''}</td>`; }).join('')}</tr>`).join('')}</tbody></table></div>`;

function coverSection({places, more}) {
  const short = places.filter(item => item.short).length;
  return panel('Cover', places.length ? `<p>${short ? `${short} of ${places.length} need attention.` : 'Every place has someone who could step in.'}</p>
    <p class="muted">For each service and place, how many checked people are free at each time of the week. Regular visits are taken off. Red means a family has visits then and nobody is free to step in. Time off and single visits are not counted.</p>
    ${places.map(item => row(`<div class="entry-header"><h3>${escape(item.category)} <small>${escape(where(item))}</small></h3><span class="status" data-status="${item.short ? 'requested' : 'connected'}">${item.short ? 'Needs attention' : 'Covered'}</span></div>
      ${advice(item) ? `<p><strong>${advice(item)}</strong></p>` : ''}
      ${facts([['People', item.people.length ? item.people.slice(0, 12).map(person => escape(person.name)).join(', ') + (item.people.length > 12 ? ` and ${item.people.length - 12} more` : '') : 'None'], ['Regular timetables', item.families ? String(item.families) : ''], ['Requests without anyone', item.open ? String(item.open) : ''], ['On the waiting list', item.waiting ? String(item.waiting) : '']])}
      ${item.people.length ? `<details><summary>When they are free</summary>${grid(item)}</details>` : ''}`)).join('')}${more ? `<p class="muted">${more} more places are not shown.</p>` : ''}` : empty('Nothing to show yet. Open an area, or approve a professional and take a first request.'));
}
export const coverSections = {Cover: {path:'admin/cover', render:coverSection}};
