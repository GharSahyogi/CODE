import { areaMatches, areaText, availabilityOverlaps } from './areas.js';
import { escape, rate, rateFields, scheduleText, badge, row, panel, empty, field, category, form, action, area, availability, areaFields, availabilityFields } from './components.js';

function enquiry(item) {
  return `<h3>${escape(item.category)}</h3>${badge(item.status)}<p>${area(item)} · ${scheduleText(item)}</p>${availability(item) ? `<p>Requested times: ${availability(item)}</p>` : ''}`;
}

export function professionalView(data, categories) {
  const p = data.profile ?? {};
  const fields = category(p.category, categories) +
    areaFields({city:p.city, locality:p.localities?.length ? p.localities.join(', ') : p.locality ?? ''}, {multiple:true}) +
    field('Years of experience', 'experience', p.experience, 'number', 'required min="0" max="80"') +
    field('Skills, duties and languages offered', 'skills', p.skills, 'text', 'required maxlength="450"') +
    availabilityFields(p, 'When are you available?', 'Families are only introduced when their requested times overlap.') +
    field('Availability notes', 'availability', p.availability, 'text', 'required maxlength="180" placeholder="Example: Weekdays from 5 pm, alternate Saturdays"') +
    rateFields('charges', p.charges, p.charges_unit) +
    `<fieldset><legend>Visibility and consent</legend>
      <label class="check"><input type="checkbox" name="visible" ${p.visible || !data.profile ? 'checked' : ''}> Consider my profile for introductions</label>
      <label class="check"><input type="checkbox" name="directoryConsent" ${p.directory_consent_at ? 'checked' : ''}> Share my reviewed profile with signed-in families in the staff directory.</label>
      <label class="check"><input type="checkbox" name="consent" required> I consent to GharSahyogi using these details to review my profile and facilitate introductions.</label>
      <a href="/privacy">Privacy notice</a>
    </fieldset>`;
  const incoming = [...data.enquiries].sort((a, b) => Number(b.status === 'requested') - Number(a.status === 'requested'));
  return `<div class="professional-workspace">
    ${panel('Incoming introduction requests', incoming.map(item => row(enquiry(item) +
      `<p>Family budget: ${rate(item.budget, item.budget_unit)}</p>` +
      (item.status === 'requested' ? `<div class="actions">${action('Accept', 'enquiries/respond', item.id, 'data-status="accepted"', 'primary')}
        ${action('Decline', 'enquiries/respond', item.id, 'data-status="declined" data-confirm="Decline this introduction?"', 'danger')}</div>` : '')
    )).join('') || empty('No introductions have been sent to you.'))}
    ${panel('Profile status', data.profile ? `<dl class="profile-summary">
      <div><dt>Review</dt><dd>${p.approved ? 'Internal review complete' : 'Pending internal review'}</dd></div>
      <div><dt>Introductions</dt><dd>${p.visible ? 'Open to introductions' : 'Paused'}</dd></div>
      <div><dt>Staff directory</dt><dd>${p.visible && p.approved && p.directory_consent_at ? 'Listed in directory' : 'Hidden'}</dd></div>
    </dl>` : empty('Create a profile so the team can review your experience and availability.'))}
    <details class="profile-editor" ${data.profile ? '' : 'open'}><summary>${data.profile ? 'Edit profile' : 'Create profile'}</summary>
      <p class="pilot-note">Saving profile details returns your profile to Pending internal review. Internal review does not verify identity or run background checks.</p>
      ${form('profile', fields, 'Save profile', 'Profile saved for internal review.')}
    </details>
  </div>`;
}

const sections = ['Requests', 'Professionals', 'Introductions', 'Founding 100', 'Activity'];
const requestFilters = [
  ['all', 'All'], ['needs', 'Needs intro'], ['requested', 'Awaiting pro'], ['accepted', 'Ready for family'],
  ['family_accepted', 'Ready to connect'], ['connected', 'Connected'], ['closed', 'Closed']
];
const profileFilters = [['all', 'All'], ['pending', 'Pending review'], ['reviewed', 'Reviewed'], ['paused', 'Paused']];
const introFilters = [['ready', 'Ready to connect'], ['all', 'All']];

function chips(group, choices, active = 'all') {
  return `<div class="filter-chips" role="group" aria-label="${group} status">${choices.map(([value, label]) =>
    `<button class="btn btn-secondary" type="button" data-queue-filter="${group}" data-value="${value}" aria-pressed="${value === active}">${label}</button>`).join('')}</div>`;
}

function matching(item, professionals) {
  const sameService = professionals.filter(p => p.category === item.category);
  const sameArea = sameService.filter(p => areaMatches(p, item));
  const matches = sameArea.filter(p => p.approved && p.visible && availabilityOverlaps(p, item));
  const busy = sameArea.filter(p => p.approved && p.visible && !matches.includes(p)).length;
  if (matches.length) return form('admin/introduce',
    `<input type="hidden" name="id" value="${item.id}"><label>Matching professional<select name="professional" required>${matches.map(p =>
      `<option value="${p.user_id}">${escape(p.name)} · ${availability(p) || escape(p.availability)} · ${rate(p.charges, p.charges_unit)}</option>`).join('')}</select></label>`,
    'Request introduction', 'Introduction requested.');
  const pending = sameArea.filter(p => p.visible && !p.approved).length;
  const paused = sameArea.filter(p => !p.visible).length;
  const others = [...new Set(sameService.filter(p => p.approved && p.visible && !sameArea.includes(p)).map(p => areaText(p)))];
  return `<div class="pilot-note"><p>No reviewed, open profiles match this service, city, locality and requested times.</p>
    ${busy ? `<p>${busy} same-area profiles are reviewed but not available at the requested times.</p>` : ''}
    ${pending ? `<p>${pending} same-area profiles awaiting review.</p><button class="btn btn-secondary" data-operations-section="Professionals" data-operation-filter="pending">Review profiles</button>` : ''}
    ${paused ? `<p>${paused} same-area profiles paused.</p>` : ''}
    ${others.length ? `<p>Other localities with reviewed profiles: ${others.map(escape).join(', ')}. Check how the family entered its locality.</p>` : ''}
  </div>`;
}

const descriptions = {
  profile_approved: 'Profile marked internally reviewed',
  profile_unapproved: 'Internal profile review removed',
  professional_profile_saved: 'Profile saved',
  requirement_submitted: 'Family request submitted',
  requirement_cancelled: 'Family request cancelled',
  introduction_requested: 'Introduction requested',
  introduction_accepted: 'Professional accepted introduction',
  introduction_declined: 'Professional declined introduction',
  introduction_family_accepted: 'Family agreed to connect',
  introduction_family_declined: 'Family declined introduction',
  account_name_updated: 'Account name updated',
  account_password_changed: 'Account password changed',
  account_sessions_revoked: 'Other sessions signed out',
  introduction_connected: 'Introduction marked connected',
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
          <h3>${escape(item.member_id)} · ${escape(item.family_name || 'Family')}</h3>
          <span class="status" data-status="${item.coupon_used_at ? 'used' : 'active'}">${item.coupon_used_at ? 'Coupon used' : 'Coupon active'}</span>
        </div>
        <span class="coupon-pill">${escape(item.invite_coupon || item.coupon || '')}</span>
      </div>
      <p>${escape(item.family_email || '')} · ${escape(item.mobile || '')} · ${escape(item.locality || '')}</p>
      <p class="muted">Registered: ${escape(item.enrolled_at || 'Recently')} UTC · Physical card: ${escape(item.hamper_status)}${item.household_reference ? ` · Ref: ${escape(item.household_reference)}` : ''}</p>
      <div class="actions">
        <button type="button" class="btn btn-secondary" data-admin-reset-coupon="${item.id}" data-confirm="Generate a fresh single-use coupon code for ${escape(item.member_id)}?">Reset coupon code</button>
      </div>
    `)).join('') : empty('No Founding 100 families have registered yet. This list refreshes automatically.')}`;
}

export function operationsView(data, state) {
  const foundingCount = data.founding?.counts?.enrolled || 0;
  const metrics = [
    ['Open requests', data.requirements.filter(item => !['connected', 'cancelled', 'declined'].includes(item.status)).length, 'Requests', 'open'],
    ['Profiles to review', data.professionals.filter(profile => !profile.approved).length, 'Professionals', 'pending'],
    ['Ready to connect', data.enquiries.filter(item => item.status === 'family_accepted').length, 'Introductions', 'ready'],
    ['Founding 100 enrolled', foundingCount, 'Founding 100', 'all']
  ];
  const requests = data.requirements.map(item => row(
    `<div class="entry-header"><h3>${escape(item.category)}</h3>${badge(item.status)}</div>
    <p>${area(item)} · ${scheduleText(item)} · ${rate(item.budget, item.budget_unit)} budget</p>
    ${availability(item) ? `<p>Requested times: ${availability(item)}</p>` : ''}
    <p>${escape(item.family_name)} · ${escape(item.family_email)}</p>
    ${item.details ? `<p>${escape(item.details)}</p>` : ''}
    ${['submitted', 'declined'].includes(item.status) ? matching(item, data.professionals) : ''}`,
    `data-queue-item="Requests" data-state="${escape(item.status)}" data-search="${escape([item.category, areaText(item), item.family_name, item.family_email, item.schedule, item.details].join(' '))}"`
  )).join('');
  const profiles = data.professionals.map(p => row(
    `<div class="entry-header"><h3>${escape(p.name)}</h3>${badge(p.approved ? 'Internal review complete' : 'Pending internal review')}</div>
    <p>${escape(p.category)} · ${area({...p, locality:p.localities.join(', ') || p.locality})} · ${p.experience} years · ${p.visible ? 'Open to introductions' : 'Paused'}</p>
    <p>${escape(p.skills)} · ${availability(p) ? availability(p) + ' · ' : ''}${escape(p.availability)} · ${rate(p.charges, p.charges_unit)}</p>
    ${action(p.approved ? 'Reopen internal review' : 'Mark internal review complete', 'admin/review', p.user_id, `data-approved="${!p.approved}"`)}`,
    `data-queue-item="Professionals" data-state="${p.approved ? 'reviewed' : 'pending'}" data-paused="${!p.visible}" data-search="${escape([p.name, p.email, p.category, areaText(p), p.skills].join(' '))}"`
  )).join('');
  const introductions = [...data.enquiries].sort((a, b) => Number(b.status === 'family_accepted') - Number(a.status === 'family_accepted'))
    .map(item => row(enquiry(item) + `<p>${escape(item.professional_name)}</p>` +
      (item.status === 'family_accepted' ? action('Mark as connected', 'admin/connect', item.id, '', 'primary') : ''),
      `data-queue-item="Introductions" data-state="${escape(item.status)}"`)).join('');
  const activity = data.activity.map(item => row(`<p><strong>${escape(descriptions[item.action] || item.action)}</strong></p>
    <p>${escape(item.actor_name)} · Record #${escape(item.subject)}</p><small>${escape(item.created_at)} UTC</small>`)).join('');

  return `<section class="workspace operations-workspace">
    <aside class="operations-sidebar"><nav aria-label="Operations queues">
      ${sections.map(name => `<button class="btn btn-ghost" type="button" data-operations-section="${name}">${name}</button>`).join('')}
      <button class="btn btn-secondary" type="button" data-action="founding-admin">Founding 100 invitations</button>
    </nav></aside>
    <div class="operations-content">
      <div class="founding-live-header">
        <h1 tabindex="-1">Operations dashboard</h1>
        <button class="btn btn-secondary" type="button" data-action="refresh-dashboard">Refresh live data</button>
      </div>
      <div class="operations-counts">${metrics.map(([label, count, section, filter]) =>
        `<button type="button" class="btn btn-secondary" data-operations-section="${section}" data-operation-filter="${filter}"><strong>${count}</strong><span>${label}</span></button>`).join('')}</div>
      ${panel('Family requests', field('Search requests', 'request-search', state.search.Requests, 'search', 'data-queue-search="Requests"') +
        chips('Requests', requestFilters, state.filters.Requests) + '<p data-queue-count role="status"></p>' + requests, 'data-operations-panel="Requests"')}
      ${panel('Professional profiles', '<p class="muted">Internal review does not verify identity or run background checks.</p>' +
        field('Search profiles', 'profile-search', state.search.Professionals, 'search', 'data-queue-search="Professionals"') +
        chips('Professionals', profileFilters, state.filters.Professionals) + '<p data-queue-count role="status"></p>' + profiles, 'data-operations-panel="Professionals"')}
      ${panel('Introductions', chips('Introductions', introFilters, state.filters.Introductions) + '<p data-queue-count role="status"></p>' + introductions, 'data-operations-panel="Introductions"')}
      ${panel('Founding 100 registrations', foundingFeed(data.founding), 'data-operations-panel="Founding 100"')}
      ${panel('Recent activity', activity || empty('No operations activity yet.'), 'data-operations-panel="Activity"')}
    </div>
  </section>`;
}

function inQueue(item, filter) {
  const { state, paused } = item.dataset;
  if (filter === 'all') return true;
  if (filter === 'needs') return ['submitted', 'declined'].includes(state);
  if (filter === 'open') return !['connected', 'cancelled', 'declined'].includes(state);
  if (filter === 'closed') return ['cancelled', 'declined'].includes(state);
  if (filter === 'ready') return state === 'family_accepted';
  if (filter === 'paused') return paused === 'true';
  return state === filter;
}

export function updateOperations(root, state) {
  for (const section of root.querySelectorAll('[data-operations-panel]')) {
    const name = section.dataset.operationsPanel;
    section.hidden = name !== state.section;
    const list = [...section.querySelectorAll('[data-queue-item]')];
    const count = section.querySelector('[data-queue-count]');
    if (!count) continue;
    const filter = state.filters[name];
    const query = (state.search[name] || '').trim().toLocaleLowerCase('en-IN');
    let visible = 0;
    for (const item of list) {
      item.hidden = !inQueue(item, filter) || !((item.dataset.search || '').toLocaleLowerCase('en-IN').includes(query));
      if (!item.hidden) visible++;
    }
    for (const button of section.querySelectorAll('[data-queue-filter]')) {
      button.setAttribute('aria-pressed', String(button.dataset.value === filter));
    }
    count.textContent = visible ? `${visible} of ${list.length} records` : 'No records match this queue.';
  }
  for (const button of root.querySelectorAll('.operations-sidebar [data-operations-section]')) {
    if (button.dataset.operationsSection === state.section) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  }
}
