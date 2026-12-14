import { escape, action, form, field, panel, empty } from './components.js';

const date = new Intl.DateTimeFormat('en-IN', {timeZone:'Asia/Kolkata', weekday:'short', day:'numeric', month:'short', year:'numeric'});
const clock = new Intl.DateTimeFormat('en-IN', {timeZone:'Asia/Kolkata', hour:'numeric', minute:'2-digit'});
const when = visit => {
  const start = date.format(visit.starts_at);
  const end = date.format(visit.ends_at);
  return `${start} · ${clock.format(visit.starts_at)} – ${start === end ? '' : end + ' · '}${clock.format(visit.ends_at)} IST`;
};

export function offerVisit(item) {
  const minimum = new Date(Date.now() + 330 * 60000).toISOString().slice(0,16);
  return `<details class="visit-offer"><summary>Offer a visit time</summary>
    <p>Choose a time for this family in India. The time is held until they decide, you withdraw it or it passes.</p>
    ${form('visits/offer', `<input type="hidden" name="enquiry" value="${item.id}">` +
      field('Start in India (IST)', 'start', '', 'datetime-local', `required min="${minimum}"`) +
      field('Visit length in minutes','duration_minutes',item.duration_minutes ?? '', 'number',
        'required min="1" max="1440"' + (item.duration_minutes ? ' readonly' : '')),
    'Offer time','Visit time offered.')}
  </details>`;
}

export function visitPanel(visits = [], role, history = true) {
  const admin = role === 'admin';
  const family = role === 'family';
  const now = Date.now();
  const confirmed = visits.filter(v => v.status === 'confirmed');
  const offers = visits.filter(v => v.status === 'offered');
  const past = visits.filter(v => ['completed','moved','cancelled'].includes(v.status));
  if (!admin && !confirmed.length && !offers.length && !(history && past.length)) return '';
  function card(v) {
    const proposed = v.status === 'offered';
    const active = proposed || v.status === 'confirmed';
    const future = v.starts_at > now;
    const previous = confirmed.find(c => c.enquiry_id === v.enquiry_id && c.ends_at > now);
    const buttons = [];
    if (family && proposed && future && (!previous || previous.starts_at > now)) {
      const replace = previous ? `data-replace="${previous.id}"` : '';
      const question = previous ? `Move the visit from ${when(previous)} to ${when(v)}?` : `Confirm this visit for ${when(v)}?`;
      buttons.push(action(previous ? 'Move visit here' : 'Confirm visit','visits/confirm',v.id,
        `${replace} data-confirm="${escape(question)}"`, 'primary'));
    }
    if (!admin && active && future) {
      const label = proposed ? (family ? 'Decline time' : 'Withdraw time') : 'Cancel visit';
      buttons.push(action(label,'visits/cancel',v.id,`data-status="${v.status}" data-confirm="${label} for ${escape(when(v))}?"`));
    }
    if (role === 'professional' && v.status === 'confirmed' && v.ends_at <= now)
      buttons.push(action('Mark complete','visits/complete',v.id,'data-confirm="Confirm that you completed this visit?"','primary'));
    const labels = {offered:'Proposed',confirmed:'Confirmed',completed:'Completed',cancelled:'Cancelled',moved:'Rescheduled'};
    const status = v.status === 'confirmed' && v.ends_at <= now ? 'Awaiting completion' : labels[v.status];
    return `<article class="visit-card">
      <div><span class="status" data-status="${v.status === 'confirmed' ? 'connected' : 'requested'}">${status}</span>
      <h3>${escape(v.category)} · ${escape(v.locality)}</h3>
      <p>${escape(when(v))}</p>
      <small>${role === 'professional' ? '' : escape(v.professional_name) + ' · '}Request #${v.request_id} · Visit #${v.id}</small></div>
      ${buttons.length ? `<div class="actions">${buttons.join('')}</div>` : ''}
    </article>`;
  }
  const body = confirmed.map(card).join('') + offers.map(card).join('') +
    (history && past.length ? `<details class="visit-history"><summary>Recent visit history</summary>${past.map(card).join('')}</details>` : '');
  return panel('Visits', body ? '<p class="muted">Pilot schedule · All times in India. No payment is taken here.</p>' + body :
    empty('No visits scheduled yet.'), admin ? 'data-operations-panel="Visits"' : '');
}
