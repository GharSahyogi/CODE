// How things are going, from the family to the team (src/business/feedback.mjs).
import { at, hidden } from './business-view.js';
import { empty, escape, facts, form, own, panel, phoneLink, row } from './components.js';

const answers = [['good', 'Going well'], ['mixed', 'Could be better'], ['bad', 'Not working']];
export const feedbackPanel = (due = []) => due.map(item => panel('How is it going?', `<p><strong>${escape(item.category)}</strong> with ${escape(item.professional_name)}</p>
  ${form('feedback/give', hidden({enquiry:item.enquiry}) + `<fieldset class="feedback-choice"><legend>Choose one</legend>${answers.map(([value, label]) => `<label class="pick"><input type="radio" name="score" value="${value}" required><span>${label}</span></label>`).join('')}</fieldset>
    <label>Anything we should know? (optional)<textarea name="comment" maxlength="1000" rows="3"></textarea></label>
    <small>Only our team reads this. The professional doesn’t see it. If you’re worried about someone’s safety, use Safety instead.</small>`, 'Send', 'Thank you for telling us.')}`, 'data-feedback')).join('');

const tone = {good:'connected', mixed:'requested', bad:'declined'};
function feedbackSection({items, filter, counts, nextBefore}) {
  return panel('How families feel', `<p>${counts.total ? `In the last 90 days: ${counts.good} going well, ${counts.mixed} could be better, ${counts.bad} not working.` : 'No answers yet. Families are asked after their first finished visit, then about once a month.'}</p>
    <div class="filter-chips" role="group" aria-label="Feedback">${[['open', 'Needs a call'], ['all', 'All']].map(([value, label]) => `<button type="button" class="btn btn-secondary" data-business-filter="${value}" aria-pressed="${value === filter}">${label}</button>`).join('')}</div>
    ${items.map(item => row(`<div class="entry-header"><h3>${escape(item.family_name)} <small>${escape(item.category)}, request #${item.request_id}</small></h3><span class="status" data-status="${tone[item.score]}">${answers.find(([value]) => value === item.score)[1]}</span></div>
      ${item.comment ? `<p class="note-text">${own(item.comment)}</p>` : ''}
      ${facts([['Professional', escape(item.professional_name)], ['Mobile', phoneLink(item.family_phone)], ['Sent', at(item.created_at)], ['What was done', escape(item.outcome), 'long'], ['Done by', item.handled_by ? `${escape(item.handled_by)}, ${at(item.handled_at)}` : '']])}
      ${item.score !== 'good' && !item.handled_at ? `<details><summary>Mark as dealt with</summary>${form('admin/feedback/done', hidden({id:item.id}) + '<label>What was done<textarea name="outcome" required maxlength="600" rows="2"></textarea></label><small>Only your team sees this.</small>', 'Save', 'Saved.')}</details>` : ''}`)).join('') || empty(filter === 'open' ? 'Nobody is waiting for a call.' : 'No answers yet.')}
    ${nextBefore ? `<button type="button" class="btn btn-secondary" data-business-before="${nextBefore}">Older answers</button>` : ''}`);
}
export const feedbackSections = {Feedback: {path:'admin/feedback', render:feedbackSection}};
