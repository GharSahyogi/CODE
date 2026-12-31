import { businessSections } from './business-sections.js';
import {supportPanel} from './support.js';
import { timeOffPanel } from './time-off.js';
import { checks, checkState, checksLeft } from './checks.js';
import { phoneChoice, phoneField } from './people-view.js';
import { reliefPanel, routineForm, teamRoutines } from './routines-view.js';
import { siteData } from './site-data.js';
import { offerVisit, visitPanel, visitTime, replacementPanel } from './visits.js';
import { escape, own, facts, paise, rate, rateFields, visitLength, badge, row, panel, empty, field, category, form, action, area, availability, areaFields, availabilityFields, dateText, phoneLink, requestPrice } from './components.js';

const requestFacts = item => [['Area', area(item)], ['Hours', escape(item.schedule)],
  ['Each visit', visitLength(item.duration_minutes)], ['Requested times', availability(item)]];

function enquiry(item, more = []) {
  return `<div class="entry-header"><h3>${escape(item.category)} <small>Request #${item.requirement_id}</small></h3>${badge(item.status)}</div>
    ${facts([...requestFacts(item), ...more])}`;
}
const sharing = item => item.relief_for ? `<p class="asked-for">You would share this family’s regular visits with another professional, and choose the days between you.${item.relief_pay_paise ? ` You’re paid ${paise(item.relief_pay_paise)} per ${item.relief_pay_unit}.` : ''}</p>` : '';
const askedForYou = item => item.asked_for ? `<p class="asked-for">This family asked for you${item.requested_start && item.status === 'requested' ? `, with a first visit on ${visitTime(item.requested_start, item.duration_minutes)}. ${item.direct ? 'Accepting books it.' : 'It is booked if you both go ahead.'}` : '.'}</p>` : '';
// Sharing open times is its own choice, so it can change without sending the profile back for review.
const openTimesChoice = p => p.directory_consent_at ? form('profile/openings', `<input type="hidden" name="enabled" value="${p.openings_consent_at ? 'false' : 'true'}">
  <p>${p.openings_consent_at ? 'Signed-in families can see your open times for the next two weeks, and ask for one.' : 'You can let signed-in families see your open times for the next two weeks and ask for one. They see only the times you’re free, never why a time is taken.'}</p>`,
  p.openings_consent_at ? 'Stop sharing open times' : 'Share my open times', p.openings_consent_at ? 'Your open times are hidden.' : 'Families can now see your open times.') : '';

const checkLabels = {passed:'Done', problem:'Problem found', expired:'Expired', needed:'Needed'};
const recordOf = (records, check) => records?.find(item => item.kind === check.id);

// What the professional sees: progress, and what to have ready.
function ownChecks(records) {
  return `<ul class="check-list">${checks.map(check => {
    const record = recordOf(records, check);
    const state = checkState(record);
    const note = state === 'passed' ? `Checked ${dateText(record.checked_at)}${record.expires_at ? `, renew by ${dateText(record.expires_at)}` : ''}`
      : state === 'problem' ? 'Write to us in Support so we can sort this out.' : check.bring;
    return `<li><div class="entry-header"><strong>${check.name}</strong><span class="status" data-check="${state}">${checkLabels[state]}</span></div><p>${escape(note)}</p></li>`;
  }).join('')}</ul>
  ${checksLeft(records).length ? '<p class="pilot-note">Our team will contact you to arrange these. Show the originals; we don’t keep copies or ID numbers. Never send documents through Support messages.</p>' : ''}`;
}

// What the administrator sees and records.
function reviewChecks(p) {
  return `<ul class="check-list">${checks.map(check => {
    const record = recordOf(p.checks, check);
    const state = checkState(record);
    const note = record ? `${record.method ? escape(record.method) + '. ' : ''}Recorded by ${escape(record.checked_by)}, ${dateText(record.checked_at)}.${record.expires_at ? ` Valid until ${dateText(record.expires_at)}.` : ''}` : '';
    const fields = `<input type="hidden" name="id" value="${p.user_id}"><input type="hidden" name="kind" value="${check.id}"><input type="hidden" name="outcome" value="passed">
      <p>${check.guide}</p>
      <label>How you checked<select name="method" required><option value="">Choose one</option>${check.methods.map(item => `<option>${item}</option>`).join('')}</select></label>
      ${check.days ? field('Issue date on the document','issued','','date','required') : ''}`;
    return `<li><div class="entry-header"><strong>${check.name}</strong><span class="status" data-check="${state}">${checkLabels[state]}</span></div>
      ${note ? `<p>${note}</p>` : ''}
      <details><summary>${state === 'needed' ? 'Record' : 'Update'} ${check.name.replace(/^[A-Z](?=[a-z])/, letter => letter.toLowerCase())} check</summary>
        ${form('admin/check', fields, 'Mark as checked', check.name + ' recorded.')}
        ${action('Report a problem', 'admin/check', p.user_id, `data-kind="${check.id}" data-confirm="Record a problem with this check? This removes approval, withdraws open introductions and cancels upcoming visits."`, 'danger')}
      </details></li>`;
  }).join('')}</ul>`;
}

// urgent and later are ready-made panels (visits, then time off and support) placed around the introductions.
export function professionalView(data, categories, {urgent = '', later = '', help = '', user = {}} = {}) {
  const p = data.profile ?? {};
  const fields = category(p.category, categories) +
    areaFields({city:p.city, locality:p.localities?.length ? p.localities.join(', ') : p.locality ?? ''}, {multiple:true}) +
    field('Years of experience', 'experience', p.experience, 'number', 'required min="0" max="80"') +
    field('Skills, duties and languages offered', 'skills', p.skills, 'text', 'required maxlength="450"') +
    availabilityFields(p, 'When are you available?', 'Families are only introduced when their requested times overlap.') +
    field('Availability notes', 'availability', p.availability, 'text', 'required maxlength="180" placeholder="Example: Weekdays from 5 pm, alternate Saturdays"') +
    rateFields('charges', p.charges, p.charges_unit) +
    (user.phone ? '' : phoneField('', siteData().phone) + '<small>For our team to call you about your checks and visits. Nobody else sees it unless you choose to show it.</small>') +
    `<fieldset><legend>Visibility and consent</legend>
      <label class="check"><input type="checkbox" name="visible" ${p.visible || !data.profile ? 'checked' : ''}> Consider my profile for introductions</label>
      <label class="check"><input type="checkbox" name="directoryConsent" ${p.directory_consent_at ? 'checked' : ''}> Share my reviewed profile with signed-in families in the staff directory.</label>
      <label class="check"><input type="checkbox" name="consent" required> I consent to GharSahyogi using these details to review my profile, carry out identity and background checks, and facilitate introductions.</label>
      <a href="/privacy">Privacy notice</a>
    </fieldset>`;
  const incoming = [...data.enquiries].sort((a, b) => Number(b.status === 'requested') - Number(a.status === 'requested'));
  const checkPanel = data.profile ? panel('Your checks', ownChecks(p.checks)) : '';
  const waiting = checksLeft(p.checks).length > 0;
  const editor = `<details class="panel profile-editor" ${data.profile ? '' : 'open'}><summary>${data.profile ? 'Edit profile' : 'Create profile'}</summary>
      <p class="pilot-note">Saving profile details withdraws open time offers and returns your profile to Pending internal review. Confirmed visits stay on your schedule. Completed checks stay recorded, but changing your account name means showing your ID and police document again.</p>
      ${form('profile', fields, 'Save profile', 'Profile saved for internal review.')}
    </details>`;
  const introductions = panel('Families who need you', incoming.map(item => row(
      enquiry(item, [['Family budget', item.budget === null ? '' : rate(item.budget, item.budget_unit)], ['Duties or preferences', own(item.details), 'long']]) +
      (item.details_private ? '<p class="muted">The family wrote about duties. Ask our team about them before you start.</p>' : '') + sharing(item) + askedForYou(item) +
      (item.status === 'connected' && p.approved && p.visible && p.category === item.category ? routineForm(item, data.routines) + offerVisit(item) : '') +
      (item.status === 'requested' ? `<div class="actions">${action('Accept', 'enquiries/respond', item.id, 'data-status="accepted"', 'primary')}
        ${action('Decline', 'enquiries/respond', item.id, 'data-status="declined" data-confirm="Decline this introduction?"', 'danger')}</div>` : '')
    )).join('') || empty(p.approved ? 'No families yet. New ones appear here, and in Updates.' : 'Families will appear here once your profile is approved.'));
  const answerFirst = incoming[0]?.status === 'requested';
  return `<div class="columns professional-workspace">
    <div class="column-main pro-main">
      ${data.profile ? '' : editor}${waiting ? checkPanel : ''}
      ${answerFirst ? introductions + urgent : urgent + introductions}
      ${later}${data.profile && p.directory_consent_at ? panel('Your open times', openTimesChoice(p)) : ''}${data.profile ? editor : ''}
    </div>
    <div class="column-side pro-side">${panel('Profile status', data.profile ? `<dl class="profile-summary">
      <div><dt>Review</dt><dd>${p.approved ? 'Approved' : checksLeft(p.checks).length ? 'Waiting for checks' : 'Pending team review'}</dd></div>
      <div><dt>Introductions</dt><dd>${p.visible ? 'Open to introductions' : 'Paused'}</dd></div>
      <div><dt>Staff directory</dt><dd>${p.visible && p.approved && p.directory_consent_at ? 'Listed in directory' : 'Hidden'}</dd></div>
    </dl>` : empty('Create a profile so the team can review your experience and availability.'))}
    ${data.profile ? phoneChoice(p, user) : ''}${waiting ? '' : checkPanel}${help}</div>
  </div>`;
}

const sections = ['Requests', 'Professionals', 'Introductions', 'Visits', 'Replacements', 'Support', 'Time off', 'Founding 100', 'Activity'];
// The sidebar in the order of a working day. A section that is not named here joins the last group.
const sectionGroups = {
  Matching:['Requests', 'Professionals', 'Introductions'],
  'On the calendar':['Visits', 'Cover', 'Replacements', 'Time off', 'Visit records'],
  'Looking after people':['Support', 'Help messages', 'Safety', 'Feedback', 'Survey'],
  'Money and agreements':['Agreements', 'Money', 'Plans and prices', 'Reports'],
  'Running the site':['Launch checklist', 'Business details', 'Open areas', 'Policies', 'Invite people', 'Team'],
  Records:['Founding 100', 'Activity', 'People’s data', 'Backups']
};
// The first two keep their old names in the code and API.
const sectionNames = {Requests:'New subscriptions', Introductions:'Matches'};
function sidebar() {
  const all = [...sections, ...Object.keys(businessSections)];
  const grouped = new Set(Object.values(sectionGroups).flat());
  return Object.entries({...sectionGroups, Records:[...sectionGroups.Records, ...all.filter(name => !grouped.has(name))]}).map(([group, names], index) =>
    `<div class="sidebar-group" role="group" aria-labelledby="sidebar-${index}"><p id="sidebar-${index}">${group}</p>${names.filter(name => all.includes(name)).map(name =>
      `<button class="btn btn-ghost" type="button" data-operations-section="${name}">${sectionNames[name] ?? name}</button>`).join('')}</div>`).join('');
}
const requestFilters = [
  ['all', 'All'], ['needs', 'Needs a professional'], ['requested', 'Awaiting pro'], ['accepted', 'Ready for family'],
  ['family_accepted', 'Ready to connect'], ['connected', 'Connected'], ['closed', 'Closed']
];
const profileFilters = [['all', 'All'], ['pending', 'Pending review'], ['reviewed', 'Approved'], ['paused', 'Paused'], ['renew', 'Renewal due']];
const introFilters = [['ready', 'Ready to connect'], ['connected', 'Connected'], ['all', 'All']];

function chips(group, choices, active = 'all') {
  return `<div class="filter-chips" role="group" aria-label="${group} status">${choices.map(([value, label]) =>
    `<button class="btn btn-secondary" type="button" data-queue-filter="${group}" data-value="${value}" aria-pressed="${value === active}">${label}</button>`).join('')}</div>`;
}

// The server supplies item.matching for requests that need an introduction.
export function matching(item) {
  const {offset, moreMatches} = item.matching;
  const page = (label, start) => `<button type="button" class="btn btn-secondary" data-action="matching-more" data-id="${item.id}" data-offset="${start}">${label}</button>`;
  const controls = (offset ? page('Previous matches', Math.max(0,offset-25)) : '') +
    (moreMatches ? page('More matching professionals', offset+25) : '');
  if (offset && !item.matching.candidates.length) return '<p>No further matches.</p>' + controls;
  const { candidates, busy, pending, paused, otherAreas, requested } = item.matching;
  const asked = escape(item.requested_name);
  const note = offset ? '' : {
    introduced: `<p class="asked-for">${asked} has already been introduced for this request.</p>`,
    unavailable: `<p class="asked-for">${asked} can’t be introduced right now. Their profile may be paused, in review, or no longer match this request.</p>`
  }[requested] ?? '';
  if (candidates.length) return note + form('admin/introduce',
    `<input type="hidden" name="id" value="${item.id}"><label>Matching professional<select name="professional" required>${candidates.map(p =>
      `<option value="${p.user_id}">${escape(p.name)}${requested === 'available' && p.user_id === item.requested_professional_id ? ' (asked for)' : ''}, ${availability(p) || escape(p.availability)}, ${rate(p.charges, p.charges_unit)}</option>`).join('')}</select></label>`,
    'Ask this professional', 'Professional asked.') + controls;
  return note + `<div class="pilot-note"><p>No reviewed, open profiles match this service, city, locality and requested times.</p>
    ${busy ? `<p>${busy} same-area profiles are reviewed but not available at the requested times.</p>` : ''}
    ${pending ? `<p>${pending} same-area profiles awaiting review.</p><button class="btn btn-secondary" data-operations-section="Professionals" data-operation-filter="pending">Review profiles</button>` : ''}
    ${paused ? `<p>${paused} same-area profiles paused.</p>` : ''}
    ${otherAreas.length ? `<p>Other localities with reviewed profiles: ${otherAreas.map(escape).join(', ')}. Check how the family entered its locality.</p>` : ''}
  </div>`;
}

const descriptions = {
  time_off_saved:'Time off added', time_off_withdrawn:'Time off withdrawn',
  visit_declined:'Visit time declined',
  visit_reschedule_requested:'Family requested a new visit time', replacement_requested:'Replacement requested', replacement_proposed:'Replacement proposed', replacement_accept:'Replacement accepted by professional', replacement_decline:'Replacement declined', replacement_confirmed:'Visit transferred to replacement', replacement_withdrawn:'Replacement withdrawn', visit_started:'Visit start recorded', visit_attendance_confirmed:'Family confirmed visit attendance', support_created:'Support request opened', support_replied:'Support reply added', support_resolved:'Support request resolved', visit_offered:'Visit time offered', visit_confirmed:'Visit confirmed', visit_moved:'Visit rescheduled',
  visit_cancelled:'Visit cancelled', visit_completed:'Visit marked complete', visit_withdrawn:'Visit offer closed',
  ...Object.fromEntries(checks.flatMap(check => [[`check_${check.id}_passed`, check.name + ' check recorded'], [`check_${check.id}_problem`, check.name + ' problem reported']])),
  agreement_offered:'Agreement offered', agreement_cancelled:'Subscription cancelled by family', agreement_withdrawn:'Agreement withdrawn', agreement_accepted:'Agreement accepted by family', agreement_declined:'Agreement declined by family', agreement_ended:'Agreement ended',
  account_phone_saved:'Mobile number saved', account_phone_removed:'Mobile number removed', phone_shared:'Showing their number for booked visits', phone_hidden:'Stopped showing their number',
  visit_place_saved:'Visit address saved', visit_place_removed:'Visit address removed', person_invited:'Joining link made', person_link_cancelled:'Link cancelled', person_joined:'Joined with a link',
  sign_in_link_made:'Sign-in link made', signed_in_with_link:'Signed in with a link', account_email_added:'Added an email to their account', account_language_updated:'Language changed',
  feedback_given:'Family said how it is going', feedback_handled:'Feedback dealt with', areas_limited:'Service limited to listed areas', areas_everywhere:'Service opened everywhere', contact_handled:'Help message answered', contact_deleted:'Help message deleted',
  payment_reminder_sent:'Reminded a family to pay', payout_recorded:'Payment to a professional recorded', payout_cancelled:'Payment to a professional cancelled', settings_reminders:'Payment reminders changed',
  routine_offered:'Regular visits suggested', routine_accepted:'Regular visits accepted by family', routine_declined:'Regular visits declined by family', routine_withdrawn:'Regular visits withdrawn', routine_ended:'Last day set for regular visits',
  phone_notifications_on:'Turned on phone notifications', phone_notifications_off:'Turned off phone notifications',
  safety_reported:'Safety concern reported', safety_open:'Safety concern reopened', safety_looking:'Safety concern being looked into', safety_closed:'Safety concern closed', attendance_corrected:'Visit record corrected',
  sign_in_added:'Way to sign in added', sign_in_removed:'Way to sign in removed', account_created_google:'Joined with Google', account_created_apple:'Joined with Apple', account_created_phone:'Joined with a mobile number',
  copy_downloaded:'Backup of the whole site downloaded', copy_checked:'Backup checked', copy_returned:'Backup put on the server',
  report_exported:'Spreadsheet downloaded', retention_cleared:'Old records cleared', account_exported:'Someone downloaded their own data', settings_launch:'Launch checklist updated',
  openings_shared:'Open times shared', openings_hidden:'Open times hidden',
  payment_recorded:'Payment recorded', refund_recorded:'Refund recorded', payment_cancelled:'Payment entry cancelled', charge_reduced:'Amount taken off what a family owes', charge_restored:'Amount put back on what a family owes', settings_payments:'Payment details saved',
  settings_business:'Business details saved', settings_booking:'Booking rules saved', settings_retention:'Retention periods saved',
  policy_draft_saved:'Policy draft saved', policy_published:'Policy published', policy_accepted:'Policy accepted', area_opened:'Area opened', area_closed:'Area closed',
  plan_saved:'Plan saved', plan_published:'Plan published', plan_draft:'Plan hidden', plan_retired:'Plan retired',
  team_invited:'Administrator invited', team_invitation_revoked:'Administrator invitation cancelled', team_joined:'Administrator joined',
  team_removed:'Administrator removed', admin_reset_from_server:'Administrator sign-in reset from the server', team_sign_in_code_off:'Sign-in code turned off for a colleague',
  sign_in_code_on:'Sign-in code turned on', sign_in_code_off:'Sign-in code turned off', recovery_code_used:'Signed in with a recovery code',
  profile_approved: 'Profile approved',
  profile_unapproved: 'Profile approval removed',
  professional_profile_saved: 'Profile saved',
  requirement_submitted: 'Family chose a plan',
  requirement_cancelled: 'Family cancelled before starting',
  introduction_requested: 'Introduction requested',
  introduction_accepted: 'Professional accepted introduction',
  introduction_declined: 'Professional declined introduction',
  introduction_family_accepted: 'Family agreed to connect',
  introduction_family_declined: 'Family declined introduction',
  account_name_updated: 'Account name updated',
  account_password_changed: 'Account password changed',
  account_sessions_revoked: 'Other sessions signed out',
  introduction_connected: 'Introduction marked connected',
  relief_withdrawn: 'Request to share visits withdrawn',
  founding_family_enrolled: 'Founding 100 family registered',
  founding_coupon_reset: 'Founding 100 coupon code reset',
  founding_slot_released: 'Founding 100 slot released',
  founding_invitation_updated: 'Founding 100 invitation updated',
  founding_benefit_saved: 'Founding 100 benefit saved',
  founding_batch_created: 'Founding 100 batch prepared'
};

export function foundingFeed(founding) {
  const counts = founding?.counts || { enrolled: 0, opened: 0, unclaimed: 100, coupons_active: 100, coupons_used: 0 };
  const recent = founding?.recentEnrollments || [];
  return `<div class="founding-summary-strip">
      <span class="founding-stat-pill"><strong>${counts.enrolled || 0}</strong> / 100 enrolled</span>
      <span class="founding-stat-pill"><strong>${counts.opened || 0}</strong> invitations opened</span>
      <span class="founding-stat-pill"><strong>${counts.coupons_active || 0}</strong> coupons active</span>
      <span class="founding-stat-pill"><strong>${counts.coupons_used || 0}</strong> coupons used</span>
    </div>
    <div class="actions">
      <button type="button" class="btn btn-primary" data-action="founding-admin">Open full QR & coupon manager</button>
      <button type="button" class="btn btn-secondary" data-action="refresh-dashboard">Refresh registrations</button>
    </div>
    ${recent.length ? recent.map(item => row(`
      <div class="entry-header">
        <div class="invitation-actions-row">
          <h3>${escape(item.member_id)} <small>${escape(item.family_name || 'Family')}</small></h3>
          <span class="status" data-status="${item.coupon_used_at ? 'used' : 'active'}">${item.coupon_used_at ? 'Coupon used' : 'Coupon active'}</span>
        </div>
        <span class="coupon-pill">${escape(item.invite_coupon || item.coupon || '')}</span>
      </div>
      ${facts([['Email', escape(item.family_email)], ['Mobile', escape(item.mobile)], ['Locality', escape(item.locality)], ['Address', escape(item.address)], ['Added by', item.added_name ? 'Our team' : ''],
        ['Registered', escape(item.enrolled_at ? item.enrolled_at + ' UTC' : 'Recently')], ['Physical card', escape(item.hamper_status)], ['Reference', escape(item.household_reference)]])}
      <div class="actions">
        <button type="button" class="btn btn-secondary" data-admin-reset-coupon="${item.id}" data-confirm="Generate a fresh single-use coupon code for ${escape(item.member_id)}?">Reset coupon code</button>
      </div>
    `)).join('') : empty('No Founding 100 families have registered yet. This list refreshes automatically.')}`;
}

// "3 days ago". Requests are answered in order, so how long each has waited matters more than the date.
function sentAgo(created) {
  const hours = Math.floor((Date.now() - Date.parse(created.replace(' ', 'T') + 'Z')) / 3_600_000);
  return hours < 1 ? 'Within the hour' : hours < 24 ? `${hours} ${hours === 1 ? 'hour' : 'hours'} ago` : `${Math.floor(hours / 24)} ${hours < 48 ? 'day' : 'days'} ago`;
}
// Section name in the sidebar -> queue name for POST /api/admin/queue.
export const queues = { Requests: 'requests', Professionals: 'professionals', Introductions: 'introductions' };

const renderers = {
  Requests: item => row(
    `<div class="entry-header"><h3>${escape(item.category)}</h3>${badge(item.status)}</div>
    ${item.founding_member && item.matching ? `<p class="asked-for">Founding 100 member ${escape(item.founding_member)}. Match them first.</p>` : ''}
    ${facts([['Sent', sentAgo(item.created_at)], ['Family', `${escape(item.family_name)}${item.family_email ? ', ' + escape(item.family_email).replace('@', '<wbr>@') : ''}`], ['Mobile', phoneLink(item.family_phone)], ...requestFacts(item),
      [item.plan_name ? 'Price' : 'Budget', requestPrice(item)], ['Asked for', escape(item.requested_name)], ['First visit wanted', item.requested_start ? visitTime(item.requested_start, item.duration_minutes) : ''], ['Plan', escape(item.plan_name)], ['Start from', item.start_on ? dateText(Date.parse(item.start_on)) : ''], ['Details', escape(item.details), 'long']])}
    ${item.matching ? `<div data-matches="${item.id}">${matching(item)}</div>` : ''}`),
  Professionals: p => row(
    `<div class="entry-header"><h3 tabindex="-1" data-professional="${p.user_id}">${escape(p.name)}</h3>${badge(p.approved ? 'Approved' : checksLeft(p.checks).length ? 'Checks needed' : 'Ready to approve')}</div>
    ${facts([['Mobile', phoneLink(p.phone)], ['Email', p.link_only ? 'None. Signs in with a link' : escape(p.email).replace('@', '<wbr>@')], ['Service', escape(p.category)], ['Serves', area({...p, locality:p.localities.join(', ') || p.locality})],
      ['Experience', `${p.experience} years`], ['Introductions', p.visible ? 'Open to introductions' : 'Paused'],
      ['Available', availability(p)], ['Availability notes', escape(p.availability)], ['Rate', rate(p.charges, p.charges_unit)], ['Skills', escape(p.skills), 'long']])}
    ${reviewChecks(p)}
    ${p.approved ? action('Remove approval', 'admin/review', p.user_id, 'data-approved="false" data-confirm="Remove approval? Open introductions and visit offers are withdrawn. Confirmed visits stay booked."')
      : checksLeft(p.checks).length ? `<p class="muted">Still needed before approval: ${checksLeft(p.checks).map(check => check.name).join(', ')}.</p>`
      : action('Approve profile', 'admin/review', p.user_id, 'data-approved="true"', 'primary')}`),
  Introductions: item => row(enquiry(item, [['Professional', escape(item.professional_name) + (item.asked_for ? ' (asked for by the family)' : '')], ['Professional’s mobile', phoneLink(item.professional_phone)], ['Family', escape(item.family_name)], ['Family’s mobile', phoneLink(item.family_phone)], ['Shares visits with', escape(item.shares_with)]]) +
    (item.status === 'family_accepted' ? action('Mark as connected', 'admin/connect', item.id, '', 'primary') : item.status === 'connected' ? teamRoutines(item) + reliefPanel(item) : ''))
};

// Fills one queue panel with a page from the server.
export function renderQueue(root, name, page) {
  const section = root.querySelector(`[data-operations-panel="${name}"]`);
  if (!section) return;
  const list = section.querySelector('[data-queue-list]');
  list.innerHTML = page.items.map(renderers[name]).join('') || empty('No records match this queue.');
  list.removeAttribute('aria-busy');
  section.querySelector('[data-queue-count]').textContent = page.total
    ? `Showing ${page.offset + 1}–${page.offset + page.items.length} of ${page.total} records` : 'No records match this queue.';
  section.querySelector('[data-queue-page="previous"]').hidden = page.offset === 0;
  section.querySelector('[data-queue-page="next"]').hidden = !page.hasMore;
}

const queuePanel = (name, title, intro, search, filters, state) => panel(title, intro +
  (search ? field(search, `${queues[name]}-search`, state.search[name] ?? '', 'search', `data-queue-search="${name}" maxlength="100"`) : '') +
  chips(name, filters, state.filters[name]) + '<p data-queue-count role="status"></p>' +
  `<div data-queue-list aria-busy="true"></div>
  <div class="actions queue-pager"><button type="button" class="btn btn-secondary" data-queue-page="previous" hidden>Previous page</button>
    <button type="button" class="btn btn-secondary" data-queue-page="next" hidden>Next page</button></div>`,
  `data-operations-panel="${name}"`);

export function activityPage(data) {
  const rows = data.activity.map(item => row(`<p><strong>${escape(descriptions[item.action] || item.action)}</strong></p>
    <p>${escape(item.actor_name)}, record #${escape(item.subject)}</p><small>${escape(item.created_at)} UTC</small>`)).join('');
  return `<div data-activity-page tabindex="-1">${rows || empty('No operations activity yet.')}
    <div class="actions"><button class="btn btn-secondary" data-action="activity-latest">Latest activity</button>
    ${data.hasMore ? `<button class="btn btn-secondary" data-action="activity-older" data-before="${data.nextBefore}">Older activity</button>` : ''}</div></div>`;
}

export function operationsView(data, state, invitation = '') {
  const counts = data.counts ?? {};
  const metrics = [
    ['New subscriptions', counts.open_requests ?? 0, 'Requests', 'open'],
    ['Profiles to review', counts.profiles_to_review ?? 0, 'Professionals', 'pending'],
    ['Ready to connect', counts.ready_to_connect ?? 0, 'Introductions', 'ready'],
    ['Founding 100 enrolled', data.founding?.counts?.enrolled || 0, 'Founding 100', 'all']
  ];
  return `<section class="workspace operations-workspace">
    <aside class="operations-sidebar"><nav aria-label="Operations queues">
      ${sidebar()}
      <button class="btn btn-secondary" type="button" data-action="founding-admin">Founding 100 invitations</button>
    </nav></aside>
    <div class="operations-content">
      <div class="founding-live-header">
        <h1 tabindex="-1">Operations dashboard</h1>
        <button class="btn btn-secondary" type="button" data-action="refresh-dashboard">Refresh live data</button>
      </div>
      <div class="operations-counts">${metrics.map(([label, count, section, filter]) =>
        `<button type="button" class="btn btn-secondary" data-operations-section="${section}" data-operation-filter="${filter}"><strong>${count}</strong><span>${label}</span></button>`).join('')}</div>
      ${invitation}${counts.safety_open || counts.payments_to_check || counts.families_late || counts.families_unhappy || counts.help_messages ? `<div class="team-alerts">
        ${counts.safety_open ? `<button type="button" class="btn ${counts.safety_urgent ? 'btn-danger' : 'btn-primary'}" data-operations-section="Safety">${counts.safety_urgent ? `${counts.safety_urgent} urgent safety ${counts.safety_urgent === 1 ? 'concern' : 'concerns'}` : `${counts.safety_open} open safety ${counts.safety_open === 1 ? 'concern' : 'concerns'}`}</button>` : ''}
        ${counts.payments_to_check ? `<button type="button" class="btn btn-primary" data-operations-section="Agreements">${counts.payments_to_check} ${counts.payments_to_check === 1 ? 'payment' : 'payments'} to check</button>` : ''}
        ${counts.families_late ? `<button type="button" class="btn btn-primary" data-operations-section="Money">${counts.families_late} ${counts.families_late === 1 ? 'payment' : 'payments'} over a week late</button>` : ''}
        ${counts.families_unhappy ? `<button type="button" class="btn btn-primary" data-operations-section="Feedback">${counts.families_unhappy} ${counts.families_unhappy === 1 ? 'family needs' : 'families need'} a call</button>` : ''}
        ${counts.help_messages ? `<button type="button" class="btn btn-primary" data-operations-section="Help messages">${counts.help_messages} help ${counts.help_messages === 1 ? 'message' : 'messages'} to answer</button>` : ''}</div>` : ''}
      ${queuePanel('Requests', 'New subscriptions', '', 'Search subscriptions', requestFilters, state)}
      ${queuePanel('Professionals', 'Professional profiles', '<p class="muted">Families can only be introduced to professionals who have passed every check. Look at original documents. Don’t record ID numbers or keep copies.</p>', 'Search profiles', profileFilters, state)}
      ${queuePanel('Introductions', 'Matches', '', '', introFilters, state)}
      ${visitPanel(data.visits,'admin')}
      ${replacementPanel(data.replacements,'admin')}
      ${timeOffPanel(data.timeOff,true)}
      ${supportPanel(data.support,'admin')}
      ${panel('Founding 100 registrations', foundingFeed(data.founding), 'data-operations-panel="Founding 100"')}
      ${panel('Recent activity', activityPage({activity:data.activity, hasMore:data.activityHasMore, nextBefore:data.activity.at(-1)?.id}), 'data-operations-panel="Activity"')}
      ${Object.keys(businessSections).map(name => `<div class="business-section" data-operations-panel="${name}" aria-busy="true"></div>`).join('')}
    </div>
  </section>`;
}

// Shows the chosen section and marks the active filter; the queue itself loads from the server.
export function updateOperations(root, state) {
  for (const section of root.querySelectorAll('[data-operations-panel]')) {
    const name = section.dataset.operationsPanel;
    section.hidden = name !== state.section;
    for (const button of section.querySelectorAll('[data-queue-filter]')) {
      button.setAttribute('aria-pressed', String(button.dataset.value === state.filters[name]));
    }
  }
  for (const button of root.querySelectorAll('.operations-sidebar [data-operations-section]')) {
    if (button.dataset.operationsSection === state.section) {
      button.setAttribute('aria-current', 'page');
      // On a phone the sections are a strip: keep the chosen one in sight without moving the page.
      const strip = button.closest('nav');
      if (strip.scrollWidth > strip.clientWidth) strip.scrollBy({left:button.getBoundingClientRect().left - strip.getBoundingClientRect().left - 24,
        behavior:matchMedia('(prefers-reduced-motion: no-preference)').matches ? 'smooth' : 'instant'});
    }
    else button.removeAttribute('aria-current');
  }
}
