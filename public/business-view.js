// Administrator screens for running the business. Each section loads its own data when it is opened,
// and reloads in place after a change (loadQueue in app.js).
import { cities, cityName } from './areas.js';
import { businessLabels } from './business-labels.js';
import { escape, facts, field, form, panel, empty, row } from './components.js';
import { fillPolicy, policyHtml, policyKinds } from './policy-text.js';
import { planPrice, planTerms } from './site-data.js';
import { services } from './services.js';

const dateTime = new Intl.DateTimeFormat('en-IN', {timeZone:'Asia/Kolkata', dateStyle:'medium', timeStyle:'short'});
export const at = time => time ? dateTime.format(time) : '';
export const hidden = values => Object.entries(values).map(([name, value]) => `<input type="hidden" name="${name}" value="${escape(value)}">`).join('');
export const area = (label, name, value, extra = '') => `<label>${label}<textarea name="${name}" ${extra}>${escape(value)}</textarea></label>`;
export const choice = (label, name, options, chosen = '', extra = '') => `<label>${label}<select name="${name}" ${extra}>${options.map(([value, text]) =>
  `<option value="${escape(value)}" ${String(value) === String(chosen) ? 'selected' : ''}>${escape(text)}</option>`).join('')}</select></label>`;
const serviceOptions = services.map(service => [service.name, service.name]);

// A single button that posts fixed values, with an optional question first: confirm in the browser's own box, ask inside the page.
export function quickForm(path, values, label, message, {variant = 'secondary', confirm = '', ask = ''} = {}) {
  return `<form class="quick-form" data-api="${path}" data-message="${escape(message)}" ${confirm ? `data-confirm="${escape(confirm)}"` : ''}${ask ? `data-ask="${escape(ask)}"` : ''}>${hidden(values)}
    <p class="error" role="alert" hidden></p><button class="btn btn-${variant}" type="submit">${label}</button></form>`;
}

function details({business, payments, booking, founding}) {
  const input = (name, extra = 'maxlength="120"', type = 'text') => field(businessLabels[name], name, business[name], type, extra);
  return panel('Business details', `<p class="muted">Shown at the bottom of every page, and used in your policies. Anything left empty stays off the site.</p>
    ${form('admin/settings/save', hidden({key:'business'}) + input('legal_name') + area(businessLabels.address, 'address', business.address, 'maxlength="300" rows="3"') +
      `<div class="rate-fields">${input('phone', 'maxlength="40"', 'tel')}${input('email', 'maxlength="254"', 'email')}</div>` + input('support_hours', 'maxlength="120" placeholder="Example: Monday to Saturday, 9 am to 7 pm"') +
      `<fieldset><legend>Complaints</legend><p class="muted">India’s consumer rules ask online businesses to name someone who handles complaints.</p>${input('complaints_name', 'maxlength="80"')}
        <div class="rate-fields">${input('complaints_phone', 'maxlength="40"', 'tel')}${input('complaints_email', 'maxlength="254"', 'email')}</div></fieldset>
      <fieldset><legend>Registration</legend><div class="rate-fields">${input('registration', 'maxlength="60"')}${input('tax_number', 'maxlength="30"')}</div></fieldset>`,
      'Save business details', 'Business details saved.')}`) +
    panel('How families pay you', `<p class="muted">Shown on an agreement once a family accepts it.</p>${form('admin/settings/save', hidden({key:'payments'}) +
      field('UPI ID (optional)', 'upi_id', payments.upi_id, 'text', 'maxlength="100" autocomplete="off" placeholder="name@bank"') +
      area('Instructions (optional)', 'instructions', payments.instructions, 'maxlength="500" rows="3" placeholder="Example: Pay by the 5th of each month. Add your name as the note."'), 'Save payment details', 'Payment details saved.')}`) +
    panel('Booking rules', form('admin/settings/save', hidden({key:'booking'}) + `<label class="check"><input type="checkbox" name="review" ${booking.review ? 'checked' : ''}> Our team reviews every request before a professional is asked</label>
      <small>Leave this on unless you’re sure. When it’s off, a family who chooses someone from the directory reaches that person at once, and they are connected as soon as the professional accepts. The professional’s checks must still be complete. Requests that don’t name anyone always come to your team.</small>
      <label class="check"><input type="checkbox" name="phone" ${booking.phone ? 'checked' : ''}> Ask every family and professional for a mobile number</label>
      <small>When this is on, nobody can send a request or a profile without one. When it’s off, the number is optional. Either way, only your team sees it unless its owner chooses otherwise.</small>`, 'Save booking rules', 'Booking rules saved.')) +
    panel('Founding 100 discount', `<p class="muted">${founding.discount ? `Members save ${founding.discount}%. It is taken off when you prepare their agreement, and they see both prices.` : 'Off. No price changes until you set a percentage.'} Agreements that already exist never change.</p>
      ${form('admin/settings/save', hidden({key:'founding'}) + field('Discount for members (%)', 'discount', founding.discount || '', 'number', 'min="0" max="50" placeholder="0"') +
        '<small>Also update the discount’s wording under Founding 100, Manage member benefits, so members read the same thing.</small>', 'Save discount', 'Founding 100 discount saved.')}`);
}

function policies({policies:list, business}) {
  return `<p class="pilot-note">These drafts describe how the site works today. They are a starting point, not legal advice: ask a lawyer to review them before you publish, including for India’s data protection and consumer rules.</p>` +
    list.map(item => {
      const {title} = policyKinds[item.kind];
      const [live] = item.versions;
      return panel(title, `<p><span class="status" data-status="${live ? 'active' : 'pending'}">${live ? `Published ${at(live.published_at)}` : 'Not published'}</span></p>
        <details><summary>${item.saved ? 'Edit the draft' : live ? 'Write a new version' : 'Open the starting draft'}</summary>
          ${form('admin/policies/save', hidden({kind:item.kind, revision:item.revision}) + area('Text', 'body', item.body, 'required maxlength="12000" rows="18"') +
            '<small>Start a heading with ## and a list item with a dash. Leave an empty line between paragraphs.</small>', 'Save draft', 'Draft saved.')}</details>
        ${item.saved ? `<details><summary>${item.body_hi ? 'Edit the Hindi' : 'Add Hindi (optional)'}</summary>
          ${form('admin/policies/save', hidden({kind:item.kind, revision:item.revision, language:'hi'}) + area('Text in Hindi', 'body', item.body_hi, 'maxlength="12000" rows="18" lang="hi"') +
            '<small>People who use the site in Hindi read this. Leave it empty and they read the English. Check with your lawyer which version counts if they differ, and say so in both.</small>', 'Save Hindi', 'Hindi saved.')}
          ${item.body_hi ? `<div class="editorial-prose policy-preview" lang="hi">${policyHtml(fillPolicy(item.body_hi, business))}</div>` : ''}</details>` : ''}
        ${[...item.gaps_hi.filter(gap => !item.gaps.includes(gap)), ...item.gaps].length ? `<div class="pilot-note"><p><strong>Before you can publish</strong></p><ul>${[...item.gaps, ...item.gaps_hi.filter(gap => !item.gaps.includes(gap))].map(gap => `<li>${escape(gap.startsWith('{') ? `Add “${gap.slice(1, -1)}” in Business details` : gap.slice(1, -1))}</li>`).join('')}</ul></div>` : ''}
        ${item.saved && !item.gaps.length && !item.gaps_hi.length ? `<details><summary>Read it as it will appear</summary><div class="editorial-prose policy-preview">${policyHtml(fillPolicy(item.body, business))}</div></details>
          ${form('admin/policies/publish', hidden({kind:item.kind, revision:item.revision}) + '<label class="check"><input type="checkbox" name="approved" required> I have read this and approve it for the public site.</label>', 'Publish', title + ' published.')}` : ''}
        ${item.versions.length ? `<details><summary>Published versions</summary><ul class="plain-list">${item.versions.map(version =>
          `<li>${at(version.published_at)}, by ${escape(version.published_by)}. Accepted by ${version.accepted}.</li>`).join('')}</ul></details>` : ''}`);
    }).join('');
}

function openAreas({areas, waiting, limited}) {
  const place = item => `${item.locality ? escape(item.locality) + ', ' : 'All of '}${escape(cityName(item.city) || 'an unlisted city')}`;
  return panel('Open areas', `<p class="muted">${!limited ? 'Open everywhere: families in any area can subscribe. Once you open an area below, only the areas you list are open.'
      : areas.length ? 'Only these areas are open. Families elsewhere are offered the waiting list.' : '<strong>Closed everywhere.</strong> Nobody can start a subscription until you open an area. Families are offered the waiting list.'}</p>
    ${areas.map(item => row(`<div class="entry-header"><p><strong>${place(item)}</strong> for ${escape(item.category ? item.category.toLowerCase() : 'every service')}</p>
      ${quickForm('admin/areas/close', {id:item.id}, 'Close', 'Area closed.', {confirm:areas.length === 1 && limited
        ? 'This is your only open area. Closing it stops new subscriptions everywhere until you open another. Current subscriptions and visits carry on. Close it?' : 'Close this area? Current requests and visits carry on.'})}</div>`)).join('')}
    ${limited ? quickForm('admin/areas/limit', {limited:false}, 'Open everywhere', 'Open everywhere.', {confirm:'Let families in any area subscribe, not only the ones you list?'})
      : quickForm('admin/areas/limit', {limited:true}, 'Open only listed areas', 'Only listed areas are open.', {confirm:areas.length ? 'Open only the areas you list?' : 'No areas are listed, so this stops new subscriptions everywhere until you open one. Continue?'})}`) +
    panel('Open an area', form('admin/areas/open', choice('Service', 'category', [['', 'Every service'], ...serviceOptions]) +
      choice('City', 'city', [['', 'Choose a city'], ...cities.map(city => [city.id, city.name])], '', 'required') +
      field('Localities or PIN codes', 'localities', '', 'text', 'maxlength="1100" placeholder="Example: Baner, Aundh, 411045"') +
      '<small>Separate them with commas. Leave empty to open the whole city. Families waiting there are told at once.</small>', 'Open area', 'Area opened.')) +
    panel('Waiting list', waiting.length ? waiting.map(item => row(`<div class="entry-header"><p><strong>${escape(item.category)}</strong> in ${escape(item.locality)}${item.city ? ', ' + escape(cityName(item.city)) : ''}</p>
      <p>${item.families} ${item.families === 1 ? 'family' : 'families'}</p></div>`)).join('') : empty('Nobody is waiting. When you limit your areas, demand from elsewhere appears here.'));
}

export function termsFields(plan = {}) {
  return `<div class="rate-fields">${field('Price (₹)', 'price', plan.price_paise ? plan.price_paise / 100 : '', 'text', 'required inputmode="decimal" maxlength="12"')}
      ${choice('For each', 'period', [['month', 'Month'], ['week', 'Week'], ['visit', 'Visit']], plan.period ?? 'month')}
      ${field('Months covered (optional)', 'months', plan.months ?? '', 'number', 'min="2" max="12" placeholder="Example: 3"')}</div>
    <small>For a package, such as one price for 3 months. It is charged once and doesn’t renew.</small>
    <div class="rate-fields">${field('Visits in that time (optional)', 'visits', plan.visits ?? '', 'number', 'min="1" max="60"')}
      ${field('Minutes per visit (optional)', 'visit_minutes', plan.visit_minutes ?? '', 'number', 'min="1" max="1440"')}
      ${field('Days of notice to stop (optional)', 'notice_days', plan.notice_days ?? '', 'number', 'min="1" max="90"')}</div>
    ${area('What’s included, one per line (optional)', 'includes', plan.includes ?? '', 'maxlength="1200" rows="4"')}`;
}

function plans({plans:list}) {
  const editor = (plan = {}) => form('admin/plans/save', hidden({id:plan.id ?? '', revision:plan.revision ?? 0}) + choice('Service', 'category', [['', 'Choose a service'], ...serviceOptions], plan.category, 'required') +
    field('Name', 'name', plan.name, 'text', 'required maxlength="80" placeholder="Example: Weekday dinners"') + field('One-line summary (optional)', 'summary', plan.summary, 'text', 'maxlength="200"') +
    field('Kind of help (optional)', 'kind', plan.kind, 'text', 'maxlength="60" placeholder="Example: Everyday help"') + '<small>When a service has plans of different kinds, families choose the kind first. Use the same words on every plan of that kind.</small>' + termsFields(plan) +
    '<small>A plan priced for each visit has no notice period, so any days of notice are left out.</small>' +
    `<details ${plan.name_hi || plan.summary_hi || plan.includes_hi || plan.kind_hi ? 'open' : ''}><summary>In Hindi (optional)</summary>${field('Name in Hindi', 'name_hi', plan.name_hi, 'text', 'maxlength="80" lang="hi"')}${field('Summary in Hindi', 'summary_hi', plan.summary_hi, 'text', 'maxlength="200" lang="hi"')}${field('Kind of help in Hindi', 'kind_hi', plan.kind_hi, 'text', 'maxlength="60" lang="hi"')}
      ${area('What’s included in Hindi, one per line', 'includes_hi', plan.includes_hi ?? '', 'maxlength="1200" rows="4" lang="hi"')}<small>Families who use the site in Hindi see these. Anything left empty shows in English.</small></details>`,
    plan.id ? 'Save changes' : 'Save as draft', 'Plan saved.');
  const labels = {draft:['pending', 'Draft'], published:['active', 'On the site'], retired:['used', 'Retired']};
  return panel('Plans and prices', `<p class="muted">Families see a plan only when you publish it. Changing a plan never changes an agreement that already exists.</p>
    ${list.map(plan => row(`<div class="entry-header"><h3>${escape(plan.name)} <small>${escape(plan.category)}</small></h3><span class="status" data-status="${labels[plan.status][0]}">${labels[plan.status][1]}</span></div>
      <p><strong>${planPrice(plan)}</strong>${planTerms(plan) ? `. ${escape(planTerms(plan))}.` : ''}</p>${plan.agreements ? `<p class="muted">${plan.agreements} active ${plan.agreements === 1 ? 'agreement' : 'agreements'}.</p>` : ''}
      <details><summary>Edit</summary>${editor(plan)}</details>
      <div class="actions">${plan.status === 'published' ? quickForm('admin/plans/status', {id:plan.id, status:'draft'}, 'Take off the site', 'Plan hidden.')
        : quickForm('admin/plans/status', {id:plan.id, status:'published', revision:plan.revision}, 'Publish', 'Plan published.', {variant:'primary', ask:`Publish “${plan.name}” at ${planPrice(plan)}? Families will see it on the ${plan.category} page.`})}
        ${plan.status === 'draft' ? quickForm('admin/plans/status', {id:plan.id, status:'retired'}, 'Retire', 'Plan retired.') : ''}</div>`)).join('')}`) +
    panel('Add a plan', editor());
}

function team({members, invitations}) {
  return panel('Team', `<p class="muted">Administrators can see and change everything. Give each person their own account, so the activity history shows who did what.</p>
    ${members.map(item => row(`<div class="entry-header"><h3>${escape(item.name)}${item.you ? ' <small>You</small>' : ''}</h3></div>
      ${facts([['Email', escape(item.email)], ['Last active', at(item.last_seen_at) || 'Not yet'], ['Sign-in code', item.sign_in_code ? 'On' : 'Off']])}
      ${item.you ? '<p class="muted">Turn on a sign-in code for yourself in Account.</p>' : `<div class="actions">
        ${item.sign_in_code ? quickForm('admin/team/reset-code', {id:item.id}, 'Turn off sign-in code', 'Sign-in code turned off.', {confirm:`Turn off the sign-in code for ${item.name}? Do this only if they can no longer get in.`}) : ''}
        ${quickForm('admin/team/remove', {id:item.id}, 'Remove', 'Administrator removed.', {variant:'danger', confirm:`Remove ${item.name}? They are signed out at once.`})}</div>`}`)).join('')}`) +
    panel('Invite someone', `${form('admin/team/invite', field('Their email', 'email', '', 'email', 'required maxlength="254"') +
      '<small>You get a link to send them yourself. It works once and expires after 48 hours.</small>', 'Create invitation link', 'Invitation created.')}
    ${invitations.map(item => row(`<p><strong>${escape(item.email)}</strong></p><p class="muted">Invited by ${escape(item.invited_by)}. Expires ${at(item.expires)}.</p>
      ${quickForm('admin/team/revoke', {id:item.id}, 'Cancel invitation', 'Invitation cancelled.')}`)).join('')}`);
}

// Agreements register themselves in business-sections.js, which also sets the order in the sidebar.
export const settingsSections = {
  'Plans and prices': {path:'admin/plans', render:plans},
  'Open areas': {path:'admin/areas', render:openAreas},
  Policies: {path:'admin/policies', render:policies},
  'Business details': {path:'admin/settings', render:details},
  Team: {path:'admin/team', render:team}
};
