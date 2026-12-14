import {escape,field,form,panel,action,empty} from './components.js';

const time = new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'});
const range = item => `${time.format(item.starts_at)} – ${time.format(item.ends_at)} IST`;
const fields = () => field('Unavailable from (IST)','start','','datetime-local','required') +
  field('Available again (IST)','end','','datetime-local','required');

export function timeOffPanel(items=[],admin=false) {
  return panel(admin ? 'Professional time off' : 'Time off',
    (admin ? '<p>Open Visits to review confirmed appointments that need attention.</p>' :
      `<div data-time-off-editor><p>Block dates when you cannot take visits. Review the affected visits before saving.</p>
        ${form('time-off/preview',fields(),'Review affected visits','')}</div>`) +
    `<div class="time-off-list">${items.map(item=>`<article class="visit-card">
      <div>${admin ? `<h3>${escape(item.professional_name)}</h3>` : ''}<p>${escape(range(item))}</p></div>
      ${admin ? '' : action('Withdraw time off','time-off/withdraw',item.id,
        'data-confirm="Make these dates available again? Withdrawn visit offers will stay withdrawn."')}
    </article>`).join('') || empty('No current or upcoming time off.')}</div>`,
    admin ? 'data-operations-panel="Time off"' : 'data-time-off-panel');
}

export function timeOffPreview(data,body) {
  const list = (title,items) => items.length ? `<h3>${title}</h3><ul class="time-off-impact">${items.map(item=>
    `<li><strong>${escape(item.category)} · Request #${item.request_id}</strong><br>${escape(range(item))}</li>`).join('')}</ul>` : '';
  return `<h3>Review time off</h3><p>${escape(body.start.replace('T',' '))} – ${escape(body.end.replace('T',' '))} IST</p>
    ${data.confirmed.length ? '<p class="time-off-warning">Confirmed visits need attention. The family and admin will be notified. Arrange another time or cancel the affected visit.</p>' : ''}
    ${list('Confirmed visits needing attention',data.confirmed)}
    ${data.offered.length ? '<p>These proposed times will be withdrawn. If a weekly offer overlaps, all dates in that unanswered offer are withdrawn together.</p>' : ''}
    ${list('Proposed visits to withdraw',data.offered)}
    ${!data.confirmed.length && !data.offered.length ? '<p>No visits are affected.</p>' : ''}
    ${form('time-off/save', `<input type="hidden" name="start" value="${escape(body.start)}">
      <input type="hidden" name="end" value="${escape(body.end)}">
      <input type="hidden" name="confirmed" value="${escape(JSON.stringify(data.confirmed.map(v=>v.id)))}">
      <input type="hidden" name="offered" value="${escape(JSON.stringify(data.offered.map(v=>v.id)))}">`,
      'Save time off','Time off saved.')}
    <button class="btn btn-ghost" type="button" data-action="time-off-reset">Change dates or review again</button>`;
}
