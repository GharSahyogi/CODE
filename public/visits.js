import { escape, own, rate, action, form, field, panel, empty, phoneLink } from './components.js';

const date = new Intl.DateTimeFormat('en-IN', {timeZone:'Asia/Kolkata', weekday:'short', day:'numeric', month:'short', year:'numeric'});
const clock = new Intl.DateTimeFormat('en-IN', {timeZone:'Asia/Kolkata', hour:'numeric', minute:'2-digit'});
const part = options => new Intl.DateTimeFormat('en-IN', {timeZone:'Asia/Kolkata', ...options});
const [weekday, dayNumber, month] = [part({weekday:'short'}), part({day:'numeric'}), part({month:'short'})];
// A calendar leaf for scanning a list. The full date and time is always in the text beside it.
const dateLeaf = visit => `<span class="date-leaf" aria-hidden="true"><small>${weekday.format(visit.starts_at)}</small><b>${dayNumber.format(visit.starts_at)}</b><small>${month.format(visit.starts_at)}</small></span>`;
const when = visit => {
  const start = date.format(visit.starts_at);
  const end = date.format(visit.ends_at);
  return `${start}, ${clock.format(visit.starts_at)} – ${start === end ? '' : end + ', '}${clock.format(visit.ends_at)} IST`;
};

// "Mon, 28 Dec, 2026, 6:00 pm – 7:30 pm IST"
export const visitTime = (start, minutes) => when({starts_at:start, ends_at:start + (minutes || 60) * 60_000});

export function offerVisit(item) {
  const minimum = new Date(Date.now() + 330 * 60000).toISOString().slice(0,16);
  return `<details class="visit-offer"><summary>Offer a visit time</summary>
    <p>All dates are held until the family decides, you withdraw the offer or the first visit starts.</p>
    ${form('visits/offer', `<input type="hidden" name="enquiry" value="${item.id}">` +
      field('Start in India (IST)', 'start', '', 'datetime-local', `required min="${minimum}"`) +
      field('Visit length in minutes','duration_minutes',item.duration_minutes ?? '', 'number',
        'required min="1" max="1440"' + (item.duration_minutes ? ' readonly' : '')) +
      `<label>Repeat<select name="weeks"><option value="1">Once</option>
        ${Array.from({length:11},(_,i) => `<option value="${i+2}">Weekly for ${i+2} weeks</option>`).join('')}
      </select></label>`,
    'Offer time','Visit time offered.')}
  </details>`;
}

// Where to go and whom to call, while the visit is booked (src/places.mjs decides who sees what).
// Weekly visits share one address, so only the next one repeats it in full.
function place(v, role, next) {
  if (!('place' in v)) return '';
  if (!next) return role === 'professional' && v.place ? '<p class="muted">Same address as your next visit.</p>' : '';
  if (role === 'family') return v.professional_phone ? `<p>Call ${escape(v.professional_name)}: ${phoneLink(v.professional_phone)}</p>` : '';
  const address = v.place ? `<p>${own(v.place.address)}</p>${v.place.directions ? `<p>${own(v.place.directions)}</p>` : ''}` : '';
  if (role === 'professional') return v.place ? `<div class="visit-place"><p><strong>Where to go</strong></p>${address}
      <p>Ask for ${escape(v.place.family_name)}.${v.place.family_phone ? ` ${phoneLink(v.place.family_phone)}` : ''}</p></div>` : '<p class="muted">The family hasn’t added the address yet.</p>';
  return `<div class="visit-place"><p>Family: ${escape(v.family_name)}${v.family_phone ? ', ' + phoneLink(v.family_phone) : ', no number'}</p>
    <p>Professional: ${escape(v.professional_name)}${v.professional_phone ? ', ' + phoneLink(v.professional_phone) : ', no number'}</p>${address || '<p class="muted">No address yet.</p>'}</div>`;
}
const corrected = v => v.correction ? `<p>Corrected by our team: ${escape(v.correction)}</p>` : '';
export function visitPanel(visits = [], role, history = true) {
  const admin = role === 'admin';
  const family = role === 'family';
  const now = Date.now();
  const confirmed = visits.filter(v => v.status === 'confirmed').sort((a,b) => Number(b.time_off_conflict)-Number(a.time_off_conflict) || a.starts_at-b.starts_at);
  const attention = confirmed.filter(v => v.time_off_conflict).length;
  const proposedTimes = visits.filter(v => v.status === 'offered');
  const offers = proposedTimes.filter(v => !v.series_id || v.series_id === v.id);
  const needsConfirmation = family ? visits.filter(v=>v.status==='completed' && !v.family_confirmed_at) : [];
  const past = visits.filter(v => ['completed','moved','cancelled'].includes(v.status) && !needsConfirmation.includes(v));
  if (!admin && !confirmed.length && !offers.length && !needsConfirmation.length && !(history && past.length)) return '';
  function card(v) {
    const proposed = v.status === 'offered';
    const active = proposed || v.status === 'confirmed';
    const future = v.starts_at > now;
    const series = proposed && v.series_id ? proposedTimes.filter(c => c.series_id === v.id) : [];
    const current = confirmed.filter(c => c.enquiry_id === v.enquiry_id && c.ends_at > now);
    const remaining = !proposed && v.series_id ? current.filter(c => c.series_id === v.series_id && c.starts_at >= v.starts_at).sort((a,b)=>a.starts_at-b.starts_at) : [];
    const buttons = [];
    if(family && v.status==='confirmed' && future) buttons.push(action('Request replacement','replacements/request',v.id,'data-confirm="Ask the team for another professional for this visit? The current booking stays in place until a replacement is confirmed."'));

    if (family && v.status === 'confirmed' && future && !v.reschedule_requested)
      buttons.push(action('Request a new time','visits/request-reschedule',v.id,
        'data-confirm="Ask the professional for another time? Your current visit stays booked until you accept a new time or cancel."'));

    if (family && proposed && future) {
      if (series.length) {
        buttons.push(action(`Confirm ${series.length} visits`,'visits/confirm',v.id,
          `data-weeks="${series.length}" data-confirm="Confirm all ${series.length} weekly visits starting ${escape(when(v))}?"`, 'primary'));
      } else if (!current.length) {
        buttons.push(action('Confirm visit','visits/confirm',v.id,`data-confirm="Confirm this visit for ${escape(when(v))}?"`, 'primary'));
      } else {
        // A visit the family asked to move comes first. Otherwise the next few, not every day for a month.
        const upcoming = current.filter(c => c.starts_at > now);
        const asked = upcoming.filter(c => c.reschedule_requested);
        const choices = (asked.length ? asked : upcoming.slice(0,10)).map(c =>
          action(current.length === 1 ? 'Move visit here' : escape(when(c)), 'visits/confirm', v.id,
            `data-replace="${c.id}" data-confirm="Move only the visit from ${escape(when(c))} to ${escape(when(v))}?"`));
        if (choices.length) buttons.push(current.length === 1 ? choices[0] :
          `<details class="visit-move"><summary>Choose a visit to move here</summary>${choices.join('')}</details>`);
        buttons.push(action('Add as an extra visit','visits/confirm',v.id,`data-extra="true" data-confirm="Add an extra visit for ${escape(when(v))}?"`));
      }
    }
    if (!admin && active && future) {
      if (series.length) {
        const label = family ? 'Decline series' : 'Withdraw series';
        buttons.push(action(label,'visits/cancel',v.id,`data-status="offered" data-ids="${series.map(c => c.id).join(',')}" data-confirm="${label} of ${series.length} weekly visits?"`, 'ghost'));
      } else {
        const label = proposed ? (family ? 'Decline time' : 'Withdraw time') : v.series_id ? 'Cancel this visit' : 'Cancel visit';
        buttons.push(action(label,'visits/cancel',v.id,`data-status="${v.status}" data-confirm="${label} for ${escape(when(v))}?"`, 'ghost'));
      }
      if (remaining.length > 1) {
        buttons.push(action('Cancel this and later visits','visits/cancel',v.id,
          `data-status="confirmed" data-ids="${remaining.map(c => c.id).join(',')}" data-confirm="Cancel ${remaining.length} visits in this series from ${escape(when(v))} onwards?"`, 'ghost'));
      }
    }
    if(role === 'professional' && v.status === 'confirmed' && v.starts_at <= now && v.ends_at > now && !v.checked_in_at && !v.time_off_conflict)
      buttons.push(action('Record visit start','visits/check-in',v.id,'data-confirm="Confirm that you have started this visit? The current time will be recorded."','primary'));
    if(family && v.status === 'completed' && !v.family_confirmed_at)
      buttons.push(action('Confirm visit happened','visits/confirm-attendance',v.id,'data-confirm="Confirm that this visit took place?"'));
    if (role === 'professional' && v.status === 'confirmed' && v.ends_at <= now)
      buttons.push(action('Mark complete','visits/complete',v.id,'data-confirm="Confirm that you completed this visit?"','primary'));
    if(!admin) buttons.push(`<button class="btn btn-ghost" data-action="visit-support" data-id="${v.id}">Report an issue</button>`);
    if(!admin) buttons.push(`<button class="btn btn-ghost" data-action="visit-safety" data-id="${v.id}">Report a safety concern</button>`);
    const labels = {offered:'Proposed',confirmed:'Confirmed',completed:'Completed',cancelled:'Cancelled',moved:'Rescheduled'};
    const status = v.time_off_conflict ? 'Needs attention' : v.status === 'confirmed' && v.ends_at <= now ? 'Awaiting completion' : labels[v.status];
    return `<article class="visit-card">
      ${dateLeaf(v)}
      <div class="visit-about"><span class="status" data-status="${v.time_off_conflict ? 'requested' : v.status === 'confirmed' ? 'connected' : 'requested'}">${status}</span>
      ${v.time_off_conflict ? '<p class="time-off-warning">The professional is unavailable for this visit. A new time or cancellation needs to be agreed.</p>' : ''}
      ${v.status === 'confirmed' && v.reschedule_requested ? `<p class="time-off-warning">New time requested. ${family ? 'Your professional has been notified. Accept a new offer to move this visit; the current booking stays in place until then.' : 'The family is waiting for another time. Offer an alternative through the connected introduction.'}</p>` : ''}
      <h3>${escape(v.category)}, ${escape(v.locality)}</h3>
      <p>${escape(when(v))}</p>
      ${place(v, role, confirmed.filter(c => c.request_id === v.request_id && 'place' in c).sort((a,b) => a.starts_at-b.starts_at)[0] === v)}
      ${series.length ? `<details class="visit-dates"><summary>${series.length} weekly visits through ${date.format(series.at(-1).starts_at)}</summary>
        <ol>${series.map(c => `<li>${escape(when(c))}</li>`).join('')}</ol></details>` : ''}
      ${v.checked_in_at ? `<p>Start recorded by professional: ${escape(date.format(v.checked_in_at)+', '+clock.format(v.checked_in_at)+' IST')}</p>` : v.status==='completed' ? '<p>No visit start was recorded.</p>' : ''}
      ${v.completed_at ? `<p>Completion recorded by professional: ${escape(date.format(v.completed_at)+', '+clock.format(v.completed_at)+' IST')}</p>` : ''}
      ${v.status==='completed' ? `<p>${v.family_confirmed_at ? 'Family confirmed the visit took place.' : 'Awaiting family confirmation.'}</p>` : ''}
      ${corrected(v)}
      <small>${[role !== 'professional' && 'With ' + escape(v.professional_name), `Request #${v.request_id}`, `Visit #${v.id}`,
        v.series_id && !proposed && `Weekly series #${v.series_id}`, v.routine_id && 'Regular visit'].filter(Boolean).join(', ')}</small></div>
      ${buttons.length ? `<div class="actions">${buttons.join('')}</div>` : ''}
    </article>`;
  }
  // Regular visits fill the month, so the next two of each are shown and the rest fold away. Anything that needs attention stays out.
  const soon = new Map();
  const folded = new Map();
  const shown = confirmed.filter(v => {
    if (!v.routine_id || v.time_off_conflict || v.reschedule_requested || v.starts_at <= now) return true;
    const count = (soon.get(v.routine_id) ?? 0) + 1;
    soon.set(v.routine_id,count);
    if (count > 2) folded.set(v.routine_id,[...(folded.get(v.routine_id) ?? []),v]);
    return count <= 2;
  });
  const later = [...folded.values()].map(items => `<details class="visit-more"><summary>${items.length} more booked visits until ${date.format(items.at(-1).starts_at)}</summary>${items.map(card).join('')}</details>`).join('');
  // Several finished visits are settled with one press.
  const together = (items,title,path,label,question) => items.length < 2 ? '' : `<div class="visit-together"><h3>${title}</h3><ul>${items.map(v => `<li>${escape(v.category)}, ${escape(when(v))}</li>`).join('')}</ul>
    <button type="button" class="btn btn-primary" data-api="${path}" data-ids="${items.map(v => v.id).join(',')}" data-confirm="${question}">${label}</button></div>`;
  const finished = role === 'professional' ? confirmed.filter(v => v.ends_at <= now && !v.time_off_conflict) : [];
  const settle = together(finished,'Finished visits','visits/complete',`Mark all ${finished.length} complete`,`Confirm that you completed these ${finished.length} visits?`) +
    together(needsConfirmation,'Did these visits happen?','visits/confirm-attendance',`Yes, all ${needsConfirmation.length} happened`,`Confirm that these ${needsConfirmation.length} visits took place?`);
  const single = needsConfirmation.length < 2 ? needsConfirmation.map(card).join('') : `<details class="visit-more"><summary>Look at each one</summary>${needsConfirmation.map(card).join('')}</details>`;
  const body = settle + shown.map(card).join('') + later + offers.map(card).join('') + single +
    (history && past.length ? `<details class="visit-history"><summary>Recent visit history</summary>${past.map(card).join('')}</details>` : '');
  return panel('Visits', body ? (attention ? `<p class="time-off-warning">${attention} ${attention === 1 ? 'visit needs' : 'visits need'} attention due to professional availability.</p>` : '') + `<p class="muted">All times are in India.${admin && confirmed.some(v => v.routine_id) ? ' The next 60 regular visits are shown, with every other booking.' : ''}</p>` + body :
    empty('No visits scheduled yet.'), admin ? 'data-operations-panel="Visits"' : '');
}

export function replacementPanel(items=[],role) {
 if(!items.length && role!=='admin')return '';
 return panel('Replacement visits',`<p>One visit at a time. The original booking stays in place until the professional accepts and the family confirms. Availability is checked again at confirmation.</p>`+
 (items.map(x=>`<article class="visit-card">${dateLeaf(x)}<div class="visit-about"><h3>${escape(x.category)}, ${escape(x.locality)}</h3><p>${escape(when(x))}</p>
 <small>Original visit #${x.visit_id}, replacement #${x.id}</small>
 ${x.founding_member?`<p class="asked-for">Founding 100 member ${escape(x.founding_member)}. Find them someone first.</p>`:''}<p>${x.status==='requested'?'Waiting for the team to find a professional':x.status==='proposed'?'Waiting for professional acceptance':'Ready for family confirmation'}</p>
 ${x.details?`<p>Duties or preferences: ${own(x.details)}</p>`:''}
 ${x.professional_name?`<p>Proposed professional: <strong>${own(x.professional_name)}</strong></p><p>${escape(x.experience)} years of experience, ${rate(x.charges,x.charges_unit)}</p><p>${own(x.skills)}</p><p>Confirm duties and charges together before the visit. No payment is taken here.</p>`:''}</div>
 <div class="actions" data-replacement="${x.id}">
 ${role==='admin'&&x.status==='requested'?action('Find available professionals','replacements/candidates',x.id):''}
 ${role==='professional'&&x.status==='proposed'?action('Accept replacement visit','replacements/respond',x.id,'data-decision="accept" data-confirm="Accept this visit? The family still needs to confirm; the time is not reserved yet."')+action('Decline replacement','replacements/respond',x.id,'data-decision="decline"'):''}
 ${role==='family'&&x.status==='accepted'?action('Confirm replacement','replacements/confirm',x.id,'data-confirm="Transfer this visit to the proposed professional? Other visits stay unchanged."','primary'):''}
 ${role!=='professional'?action('Withdraw replacement request','replacements/withdraw',x.id,'data-confirm="Withdraw the replacement request? The original visit stays booked."'):''}
 </div></article>`).join('')||empty('No active replacement requests.')),role==='admin'?'data-operations-panel="Replacements"':'');
}

export function replacementCandidates(id,items) {
 return items.length?form('replacements/propose',`<input type="hidden" name="id" value="${id}"><label>Available professionals<select name="professional">${items.map(p=>`<option value="${p.id}">${escape(p.name)} (#${p.id})</option>`).join('')}</select></label><p>Availability is checked again before transfer. This proposal does not reserve the time.</p>`,'Propose replacement','Replacement proposed.'):
 empty('No suitable professional is available for this time. You can check again later or arrange another visit time.');
}
