import { createApiClient } from './api-client.js';
import { services } from './services.js';
import { foundingAdmin } from './founding-admin.js';

const api = createApiClient();
const main = document.querySelector('#main');
const nav = document.querySelector('#nav');
const notice = document.querySelector('#notice');
const landing = main.innerHTML;
const statuses = {
  submitted: 'Submitted', requested: 'Introduction requested', accepted: 'Professional accepted',
  family_accepted: 'Family agreed to connect',
  declined: 'Declined', connected: 'Connected', cancelled: 'Cancelled'
};
let user;
let categories = ['Babysitting', 'Nanny services', 'Cooking', 'Elderly care'];
let preferredCategory = '';
let timer;
let requestAfterAuth = false;
let serviceFilter = 'all';
const serviceGroups = {babysitting:'childcare',nanny:'childcare',cooking:'meals','elderly-care':'seniors'};
const serviceIcons = {babysitting:'baby',nanny:'nanny',cooking:'cook','elderly-care':'elder'};
const serviceSearch = document.querySelector('#header-search');
const suggestions = document.querySelector('#service-suggestions');
const pricing = 'Subscription pricing: To be declared';
const icon = name => '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-' + name + '"/></svg>';
const locationPreference = key => localStorage.getItem(key) ?? sessionStorage.getItem(key) ?? '';
const localityPreference = () => locationPreference('catalogueLocality') || locationPreference('catalogueCity');
const requestArea = () => [locationPreference('catalogueLocality'),locationPreference('catalogueCity')].filter(Boolean).join(', ').slice(0,100);
const findServices = query => services.filter(service =>
  (service.name + ' ' + service.summary + ' ' + service.keywords).toLocaleLowerCase('en-IN').includes(query.trim().toLocaleLowerCase('en-IN')));

function serviceDetails(id) {
  const service = services.find(item => item.id === id);
  if (!service) return showHome();
  preferredCategory = service.name;
  const list = (items, marker) => '<ul class="scope-list">' + items.map(item => '<li>' + icon(marker) + '<span>' + escape(item) + '</span></li>').join('') + '</ul>';
  const artwork = serviceIcons[id];
  workspace(service.name, `<nav aria-label="Breadcrumb"><a href="/#services">All services</a> <span aria-hidden="true">/</span> ${escape(service.name)}</nav>
    <div class="service-banner ${artwork}"><p class="service-lead">${escape(service.description)}</p><svg viewBox="0 0 320 200" aria-hidden="true"><use href="#scene-${artwork}"/></svg></div>
    <div class="service-detail-grid"><div>
      ${panel('What support can include',list(service.includes,'check'))}
      ${panel('Outside this service',list(service.excludes,'scope'))}
      ${panel('Before you get started',list([service.prepare],'check'))}
    </div><aside class="panel service-next"><h2>Plan your routine</h2>
      <p class="pilot-note">${pricing}. No payment collected today.</p>
      <p>Share your locality, schedule and duties. Our team coordinates introductions with both sides’ consent.</p>
      <button data-action="family" data-category="${escape(service.name)}">${user?.role === 'family' ? 'Create a request' : user ? 'Open your dashboard' : 'Get started'}</button>
    </aside></div>`);
}
function showHome() {
  document.body.classList.remove('customer-mode', 'operations-mode');
  main.innerHTML = landing;
  filterServices();
}
function filterServices() {
  const grid = main.querySelector('[data-service-grid]');
  if (!grid) return;
  const matches = new Set(findServices(serviceSearch.value).map(service => service.id));
  let count = 0;
  for (const card of grid.children) {
    const id = card.dataset.service;
    const service = services.find(item => item.id === id);
    const includes = card.querySelector('[data-includes]');
    if (!includes.hasChildNodes()) includes.innerHTML = service.includes.slice(0,2)
      .map(text => '<li>' + icon('check') + '<span>' + escape(text) + '</span></li>').join('');
    card.hidden = !matches.has(id) || (serviceFilter !== 'all' && serviceGroups[id] !== serviceFilter);
    if (!card.hidden) count++;
  }
  for (const button of main.querySelectorAll('[data-service-filter]')) {
    button.setAttribute('aria-pressed', String(button.dataset.serviceFilter === serviceFilter));
  }
  main.querySelector('[data-no-services]').hidden = count !== 0;
  const planPrice = main.querySelector('[data-plan-price]');
  if (planPrice) planPrice.textContent = pricing + '. No payment collected today.';
}
function closeSuggestions() {
  suggestions.hidden = true;
  document.querySelector('#search-status').textContent = '';
}
function showSuggestions() {
  if (!serviceSearch.value.trim()) { closeSuggestions(); return; }
  const results = findServices(serviceSearch.value);
  suggestions.innerHTML = results.map(service => `<li><a href="/#service/${service.id}">${icon(serviceIcons[service.id])}${escape(service.name)}</a></li>`).join('')
    || '<li><p>No matching services.</p></li>';
  suggestions.hidden = false;
  document.querySelector('#search-status').textContent = results.length
    ? `${results.length} matching services. Use arrow keys to browse.` : 'No matching services.';
}
serviceSearch.addEventListener('focus', showSuggestions);
serviceSearch.addEventListener('input', () => { showSuggestions(); filterServices(); });
serviceSearch.form.addEventListener('focusout', event => {
  if (!serviceSearch.form.contains(event.relatedTarget)) closeSuggestions();
});
serviceSearch.form.addEventListener('keydown', event => {
  if (event.key === 'Escape') { closeSuggestions(); serviceSearch.focus(); closeSuggestions(); return; }
  if (!['ArrowDown','ArrowUp'].includes(event.key)) return;
  if (suggestions.hidden) showSuggestions();
  const links = [...suggestions.querySelectorAll('a')];
  if (!links.length || suggestions.hidden) return;
  event.preventDefault();
  const index = links.indexOf(document.activeElement);
  const next = index < 0 ? (event.key === 'ArrowDown' ? 0 : links.length - 1)
    : (index + (event.key === 'ArrowDown' ? 1 : -1) + links.length) % links.length;
  links[next].focus();
});
suggestions.addEventListener('click', () => {
  closeSuggestions();
  serviceSearch.form.removeAttribute('data-open');
  document.querySelector('#toggle-search').setAttribute('aria-expanded','false');
});

function routeService() {
  if (location.pathname.startsWith('/services/')) return serviceDetails(location.pathname.split('/')[2]);
  if (location.hash.startsWith('#service/')) serviceDetails(location.hash.slice(9));
}
window.addEventListener('hashchange', () => {
  if (location.hash === '#founding-signin' && !user) auth(null);
  else if (location.hash.startsWith('#service/')) routeService();
  else if (['#services', '#how-it-works', '#subscriptions'].includes(location.hash) || !location.hash) {
    if (!main.querySelector('.home-hero')) showHome();
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  }
});
const escape = value => String(value ?? '').replace(/[&<>"']/g, character => ({
  '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
})[character]);
const money = value => new Intl.NumberFormat('en-IN', { style:'currency', currency:'INR', maximumFractionDigits:0 }).format(value);
const normalizeLocality = value => String(value ?? '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('en-IN');
function notify(message) {
  notice.textContent = message;
  notice.hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => { notice.hidden = true; }, 4500);
}
function workspace(title, content, isAuth = false) {
  document.body.classList.remove('customer-mode', 'operations-mode');
  main.innerHTML = `<section class="workspace ${isAuth ? 'auth' : ''}"><h1 tabindex="-1">${escape(title)}</h1>${content}</section>`;
  main.querySelector('h1').focus();
}
function field(label,name,value='',type='text',extra='') {
  return `<label>${label}<input name="${name}" type="${type}" value="${escape(value)}" ${extra}></label>`;
}
function category(value) {
  return `<label>Service<select name="category" required>${categories.map(item =>
    `<option ${item === value ? 'selected' : ''}>${escape(item)}</option>`).join('')}</select>
    <small>Babysitting is occasional or time-bounded; nanny services are regular childcare. Elderly care covers non-medical support and companionship.</small></label>`;
}
function form(path, fields, label, message) {
  return `<form data-api="${path}" data-message="${message}">${fields}<label class="consent"><input type="checkbox" required> I consent to using these details for this request. <a href="/privacy">Privacy notice</a></label><p class="error" role="alert" hidden></p><button>${label}</button></form>`;
}
function auth(role, existingDialog) {
  const register = Boolean(role);
  const title = register ? (role === 'family' ? 'Join as a family' : 'Join as a professional') : 'Sign in';
  const fields = (register ? `<input type="hidden" name="role" value="${role}">${field('Your name','name','','text','required maxlength="80" autocomplete="name"')}` : '') +
    field('Email','email','','email','required maxlength="254" autocomplete="email"') +
    `<div class="password-field">${field('Password','password','','password',`required minlength="12" maxlength="128" autocomplete="${register ? 'new-password' : 'current-password'}"`)}<button type="button" class="secondary" data-toggle-password>Show password</button></div>` +
    (register ? '<small>Use at least 12 characters.</small>' : '');
  const modes = [[null,'Sign in'],['family','Join as a family'],['professional','Join as a professional']];
  const dialog = existingDialog ?? document.createElement('dialog');
  dialog.id = 'auth-dialog';
  dialog.className = 'auth-dialog';
  dialog.setAttribute('aria-labelledby','auth-title');
  dialog.innerHTML = `<div class="auth-split"><div class="auth-main">
    <button type="button" class="secondary modal-close">Close</button>
    <div class="auth-tabs" role="group" aria-label="Account mode">${modes.map(([mode,label]) => `<button type="button" data-auth-mode="${mode || ''}" aria-pressed="${mode === role}">${label}</button>`).join('')}</div>
    <h1 id="auth-title">${title}</h1>${form(register ? 'register' : 'login', fields, register ? 'Create account' : 'Sign in', 'Signed in.')}
    </div><aside class="auth-context">
    <h2>${role === 'professional' ? 'Share the services you offer' : 'Find support for your household'}</h2>
    <p>${role === 'professional' ? 'Tell us about your experience, locality and schedule. Our team reviews your profile before coordinating introductions.' : 'Browse opted-in profiles or share what you need. Our team coordinates introductions after both sides agree.'}</p></aside></div>`;
  dialog.querySelector('.modal-close').onclick = () => dialog.close();
  for (const button of dialog.querySelectorAll('[data-auth-mode]')) {
    button.onclick = () => auth(button.dataset.authMode || null, dialog);
  }
  const password = dialog.querySelector('[name="password"]');
  const toggle = dialog.querySelector('[data-toggle-password]');
  toggle.onclick = () => {
    const reveal = password.type === 'password';
    password.type = reveal ? 'text' : 'password';
    toggle.textContent = reveal ? 'Hide password' : 'Show password';
  };
  if (!existingDialog) {
    document.body.append(dialog);
    dialog.addEventListener('close', () => {
      requestAfterAuth = false;
      dialog.remove();
    });
    dialog.showModal();
  } else {
    dialog.querySelector('[aria-pressed="true"]').focus();
  }
}
const badge = status => `<span class="status" data-status="${escape(status)}">${escape(statuses[status] || status)}</span>`;
const row = (content, attributes = '') => `<article class="row" ${attributes}>${content}</article>`;
const panel = (title,content) => `<section class="panel"><h2>${title}</h2>${content}</section>`;
const empty = message => `<p class="muted">${message}</p>`;
function action(label,path,id,extras='') {
  return `<button class="secondary" data-api="${path}" data-id="${id}" ${extras}>${label}</button>`;
}
function requirement(item) {
  return `<h3>${escape(item.category)}</h3>${badge(item.status)}
    <p>${escape(item.locality)} · ${escape(item.schedule)}</p><p>Budget ${money(item.budget)}</p>
    ${item.details ? `<p>${escape(item.details)}</p>` : ''}`;
}
function requestProgress(status) {
  const current = {submitted:0,requested:1,accepted:2,family_accepted:2,connected:3}[status];
  if (current === undefined) return '';
  return '<ol class="progress" aria-label="Request progress">' +
    ['Submitted','Intro requested','Professional accepted','Connected'].map((label,index) =>
      `<li class="${index <= current ? 'complete' : ''}" ${index === current ? 'aria-current="step"' : ''}>${label}</li>`).join('') + '</ol>';
}
function enquiry(item) {
  return `<h3>${escape(item.category)}</h3>${badge(item.status)}<p>${escape(item.locality)} · ${escape(item.schedule)}</p>`;
}
function family(data) {
  const savedArea = requestArea();
  const fields = category(preferredCategory) +
    field('City and locality or PIN code','locality',savedArea,'text','required maxlength="100"') +
    '<div class="schedule-chips" aria-label="Schedule suggestions">' +
      ['Weekdays 9am–1pm','Weekdays 4–8pm','Full-day routine','Weekend hours'].map(schedule =>
        '<button type="button" data-schedule="' + schedule + '">' + schedule + '</button>').join('') + '</div>' +
    field('Days, hours and frequency','schedule','','text','required maxlength="180" placeholder="For example, weekdays 3–7 pm, ongoing"') +
    field('Budget in ₹','budget','','number','required min="0" max="1000000"') +
    '<label>Duties or preferences<textarea name="details" maxlength="1200" placeholder="Share the tasks and service details that matter to you."></textarea><small>For cooking, include meal count or cuisine; for care, describe non-medical duties. Don’t include names, home addresses or medical details.</small></label>';
  const activeRequests = data.requirements.filter(item => !['cancelled','connected','declined'].includes(item.status)).length;
  const decisions = data.enquiries.filter(item => item.status === 'accepted').length;
  return `<div class="customer-welcome"><h2>Hello, ${escape(user.name)}</h2>${savedArea ? `<span class="chip">${escape(savedArea)}</span>` : ''}</div>
    <section class="customer-banner"><div><h2>Find help for your home</h2><p>Browse available profiles by service and locality, or send your requirements to our team.</p><div class="actions"><button data-action="directory">Browse staff directory</button><button data-action="new-family-request">New support request</button></div></div></section>
    <nav class="customer-shortcuts" aria-label="Your support overview">
      <a href="#customer-activity"><strong>${activeRequests}</strong><span>Active requests</span></a>
      <a href="#customer-introductions"><strong>${decisions}</strong><span>Awaiting your decision</span></a>
    </nav>
    <section id="customer-services" class="customer-services"><div class="customer-section-heading"><div><h2>Explore our services</h2></div><p>Start with what your household needs.</p></div>
    <div class="customer-service-grid">${services.map((service,index) => `<article class="customer-service-card service-tone-${index}"><h3>${escape(service.name)}</h3><p>${escape(service.summary)}</p><div class="customer-card-actions"><button class="text-button" data-action="request-service" data-category="${escape(service.name)}">Request support </button><a href="/services/${service.id}">Details</a></div></article>`).join('')}</div></section>
    <details class="customer-request panel" id="customer-request"><summary><span>Tell us what you need</span><span class="muted">Create a support request</span></summary><p class="muted">Our team currently coordinates introductions. Booking and subscription checkout are not open yet.</p>${form('requirements',fields,'Submit request','Request submitted.')}</details>
    <section id="customer-activity"><div class="customer-section-heading"><div><h2>Your support activity</h2></div><p>Track requests and choose your next step.</p></div><div class="customer-activity-grid">` +
    panel('Your requests', data.requirements.map(item => row(requirement(item) + requestProgress(item.status) +
      (['connected','cancelled'].includes(item.status) ? '' : action('Cancel request','requirements/cancel',item.id))
    )).join('') || empty('Your requests will appear here.')) +
    `<div id="customer-introductions">` + panel('Introductions',data.enquiries.map(item => row(enquiry(item) +
      (['accepted','family_accepted','connected'].includes(item.status) ? `<p>${escape(item.professional_name)}</p>` : '') +
      (item.status === 'accepted' ? `<p>Your professional accepted the introduction. Would you like GharSahyogi to help you connect?</p>
        <div class="actions decision-actions">${action('Continue &amp; connect','family/respond',item.id,'data-status="accepted"')}
        ${action('Decline','family/respond',item.id,'data-status="declined"')}</div>` : '')
    )).join('') || `<div class="customer-empty"><span aria-hidden="true"></span><h3>A little support starts here</h3><p>When the team finds a potential match, you’ll see the introduction here and can decide whether to continue.</p></div>`) + '</div></div></section>';
}
function professional(data) {
  const p = data.profile ?? {};
  const fields = '<fieldset><legend>Service and area</legend>' + category(p.category) +
    field('City and locality or PIN code','locality',p.locality,'text','required maxlength="100"') +
    '</fieldset><fieldset><legend>Experience and rates</legend>' +
    field('Years of experience','experience',p.experience,'number','required min="0" max="80"') +
    field('Skills, duties and languages offered','skills',p.skills,'text','required maxlength="450"') +
    field('Days and times available','availability',p.availability,'text','required maxlength="180"') +
    field('Expected charges in ₹','charges',p.charges,'number','required min="0" max="1000000"') +
    `</fieldset><fieldset><legend>Visibility and consent</legend><label class="check"><input type="checkbox" name="visible" ${p.visible || !data.profile ? 'checked' : ''}> Consider my profile for introductions</label>
    <label class="check"><input type="checkbox" name="directoryConsent" ${p.directory_consent_at ? 'checked' : ''}> Show my name, service, locality, experience, skills and availability to signed-in families in the staff directory. I can withdraw this by unchecking it and saving.</label>
    <label class="check"><input type="checkbox" name="consent" required> I consent to GharSahyogi using these details to review my profile and facilitate introductions.</label></fieldset>`;
  return panel('Your professional profile',(data.profile ? badge(p.approved ? 'Internal review complete' : 'Pending internal review') : '') +
    form('profile',fields,'Save profile','Profile saved for review.')) +
    panel('Introduction requests',data.enquiries.map(item => row(enquiry(item) + `<p>Budget ${money(item.budget)}</p>` +
      (item.status === 'requested' ? `<div class="actions">${action('Accept','enquiries/respond',item.id,'data-status="accepted"')}
      ${action('Decline','enquiries/respond',item.id,'data-status="declined"')}</div>` : '')
    )).join('') || empty('Introduction requests will appear here.'));
}
function admin(data) {
  const requestRows = data.requirements.map(item => {
    const matches = data.professionals.filter(p => p.approved && p.visible && p.category === item.category &&
      normalizeLocality(p.locality) === normalizeLocality(item.locality));
    const fields = `<input type="hidden" name="id" value="${item.id}"><label>Professional<select name="professional" required>
      ${matches.map(p => `<option value="${p.user_id}">${escape(p.name)} · ${escape(p.availability)} · ${money(p.charges)}</option>`).join('')}</select></label>`;
    return row(requirement(item) + `<p>Family account · ${escape(item.family_name)} · ${escape(item.family_email)}</p>` +
      (['submitted','declined'].includes(item.status)
        ? (matches.length ? form('admin/introduce',fields,'Request introduction','Introduction requested.') : empty('No approved profiles in this service and locality.'))
        : ''), `data-request-card data-search="${escape([item.category,item.locality,item.family_name,item.family_email,item.schedule,item.details].join(' '))}" data-status="${escape(item.status)}"`);
  }).join('');
  const statusOptions = ['submitted','requested','accepted','family_accepted','declined','connected','cancelled'];
  const requestFilters = `<div class="request-filters">
    <label>Search requests<input type="search" data-request-search placeholder="Service, locality or family" autocomplete="off"></label>
    <label>Request status<select data-request-status><option value="all">All statuses</option>${statusOptions.map(status => `<option value="${status}">${escape(statuses[status] || status)}</option>`).join('')}</select></label>
    </div><p class="muted" data-request-count aria-live="polite"></p><p class="muted" data-request-empty hidden>No requests match these filters.</p>`;
  return panel('Review professional profiles',data.professionals.map(p => row(`<h3>${escape(p.name)}</h3>
    ${badge(p.approved ? 'Internal review complete' : 'Pending internal review')}
    <p>${escape(p.category)} · ${escape(p.locality)} · ${p.experience} years</p>
    <p>${escape(p.skills)} · ${escape(p.availability)} · ${money(p.charges)}</p>
    <p>${p.visible ? 'Open to introductions' : 'Profile paused'} · ${escape(p.email)}</p>
    ${action(p.approved ? 'Reopen internal review' : 'Mark internal review complete','admin/review',p.user_id,`data-approved="${!p.approved}"`)}`
  )).join('') || empty('No profiles awaiting review.')) +
  panel('Family requests', requestFilters + `<div class="request-list">${requestRows || empty('No family requests yet.')}</div>`) +
  panel('Introductions',data.enquiries.map(item => row(enquiry(item) + `<p>${escape(item.professional_name)}</p>` +
    (item.status === 'family_accepted' ? action('Mark as connected','admin/connect',item.id) : '')
  )).join('') || empty('No introductions yet.')) +
  panel('Recent workflow activity',data.activity.map(item => {
    const descriptions = {
      profile_approved: 'Profile marked internally reviewed',
      profile_unapproved: 'Internal profile review removed',
      professional_profile_saved: 'Professional profile created or updated',
      requirement_submitted: 'Family request submitted',
      requirement_cancelled: 'Family request cancelled',
      introduction_requested: 'Manual introduction requested',
      introduction_accepted: 'Professional accepted introduction',
      introduction_declined: 'Professional declined introduction',
      introduction_family_accepted: 'Family agreed to connect',
      introduction_family_declined: 'Family declined introduction',
      account_name_updated: 'Account name updated',
      account_password_changed: 'Account password changed',
      account_sessions_revoked: 'Other account sessions signed out',
      introduction_connected: 'Introduction marked connected'
    };
    const subjectType = item.action.startsWith('profile_') || item.action === 'professional_profile_saved'
      ? 'Professional record'
      : item.action.startsWith('requirement_') ? 'Family request' : item.action.startsWith('account_') ? 'Account' : 'Introduction record';
    return row(`<p><strong>${escape(descriptions[item.action] || item.action)}</strong></p>
      <p>${escape(item.actor_name)} · ${subjectType} #${escape(item.subject)}</p>
      <small>${escape(item.created_at)} UTC</small>`);
  }).join('') || empty('Profile review and introduction actions will appear here.'));
}
async function refresh() {
  const session = await api('session');
  ({user,categories} = session);
  nav.innerHTML = user ? `<span class="role-chip">${escape(user.name)} · ${escape(user.role)}</span>` + '<button class="secondary" data-action="dashboard">Dashboard</button><button class="text-button" data-action="account">Account</button><button class="text-button" data-action="logout">Sign out</button>' :
    '<a href="/#services">Services</a><a href="/#how-it-works">How it works</a><a href="/#subscriptions">Plans</a><button class="text-button" data-action="professional">Work with us</button><button class="secondary" data-action="login">Sign in</button><button data-action="family">Get started</button>';
  if(user?.role === 'admin') nav.insertAdjacentHTML('afterbegin','<button class="text-button" data-action="founding-admin">Founding 100</button>');
}
async function dashboard() {
  const data = await api('dashboard');
  const render = {family,professional,admin}[user.role];
  workspace(user.role === 'admin' ? 'Operations dashboard' : user.role === 'family' ? 'Family dashboard' : 'Welcome, ' + user.name,
    `${user.role === 'admin' ? '<p class="muted">Profile approval records internal review only. Internal approval does not certify identity or background verification.</p>' : ''}
    <div class="${user.role === 'family' ? 'customer-dashboard' : 'dashboard-grid'}">${render(data)}</div>`);
  if (user.role === 'family') familyNavigation('dashboard');
  if (user.role === 'admin') operationsLayout(data);
  filterAdminRequests();
}
const operationsSections = ['Requests', 'Professionals', 'Introductions', 'Activity'];
let operationsSection = 'Requests';

function showOperationsSection(section) {
  operationsSection = section;
  main.querySelectorAll('[data-operations-panel]').forEach(panel => {
    panel.hidden = panel.dataset.operationsPanel !== section;
  });
  main.querySelectorAll('[data-operations-section]').forEach(button => {
    if (button.dataset.operationsSection === section) button.setAttribute('aria-current', 'true');
    else button.removeAttribute('aria-current');
  });
}

function operationsLayout(data) {
  const workspace = main.querySelector('.workspace');
  const grid = workspace.querySelector('.dashboard-grid');
  ['Professionals', 'Requests', 'Introductions', 'Activity'].forEach((name, index) => {
    grid.children[index].dataset.operationsPanel = name;
  });
  const counts = [
    ['Open requests', data.requirements.filter(item => !['connected', 'cancelled'].includes(item.status)).length],
    ['Profiles to review', data.professionals.filter(profile => !profile.approved).length],
    ['Ready to connect', data.enquiries.filter(item => item.status === 'family_accepted').length]
  ];
  workspace.classList.add('operations-workspace');
  workspace.innerHTML = `<aside class="operations-sidebar"><p>Operations</p>
    <nav aria-label="Operations sections">
      ${operationsSections.map(name => `<button type="button" data-operations-section="${name}">${name}</button>`).join('')}
      <button type="button" data-action="founding-admin">Founding 100</button>
    </nav></aside><div class="operations-content"><h1 tabindex="-1">Operations dashboard</h1>
    <dl class="operations-counts">${counts.map(([label, count]) => `<div><dt>${label}</dt><dd>${count}</dd></div>`).join('')}</dl>
    </div>`;
  workspace.querySelector('.operations-content').append(grid);
  grid.querySelector('[data-operations-panel="Professionals"]').insertAdjacentHTML('afterbegin',
    '<p class="muted">Use this queue to complete internal profile reviews.</p>');
  document.body.classList.add('operations-mode');
  showOperationsSection(operationsSection);
  workspace.querySelector('h1').focus();
}
function familyNavigation(active) {
  const section = main.querySelector('.workspace');
  const navItem = (action, label) =>
    `<button data-action="${action}" ${action === active ? 'class="sidebar-current" aria-current="page"' : ''}><span>${label}</span></button>`;
  section.classList.add('customer-workspace');
  const content = document.createElement('div');
  content.className = 'customer-content';
  content.append(...section.childNodes);
  section.innerHTML = `<aside class="customer-sidebar">
    <nav aria-label="Family workspace">
      ${navItem('dashboard', 'Dashboard')}
      ${navItem('directory', 'Find help')}
      <button data-action="family-requests"><span>Requests</span></button>
      <a href="/founding-100#step=3"><span>Founding</span></a>
      ${navItem('account', 'Account')}
    </nav>
  </aside>`;
  section.append(content);
  document.body.classList.add('customer-mode');
  content.querySelector('h1').focus();
}
function accountSettings() {
  workspace('Account settings', `<p>${escape(user.email)}</p>
    <div class="dashboard-grid">
    ${panel('Your name', form('account/name', field('Name','name',user.name,'text','required maxlength="80" autocomplete="name"'),'Save name','Name updated.'))}
    ${panel('Change password', form('account/password',
      field('Current password','currentPassword','','password','required maxlength="128" autocomplete="current-password"') +
      field('New password','newPassword','','password','required minlength="12" maxlength="128" autocomplete="new-password"') +
      '<small>Use 12–128 characters. Changing your password signs out your other sessions.</small>',
      'Change password','Password changed. Other sessions are signed out.'))}
    ${panel('Other sessions','<p>Sign out on your other browsers and devices. This session stays signed in.</p>' +
      form('account/revoke-sessions','','Sign out other sessions','Other sessions signed out.'))}
    </div>`);
  if (user.role === 'family') familyNavigation('account');
}
let directoryOffset = 0;
let directoryRequest = 0;
let directoryQuery = {category:'',locality:''};
async function directory(reset = true) {
  if (reset) {
    directoryOffset = 0;
    directoryQuery = {category:'',locality:localityPreference()};
    workspace('Find help near you', `
      <p class="service-lead">Explore profiles shared by professionals with families. Our team currently coordinates introductions; a profile does not guarantee a bookable slot.</p>
      <form data-directory-form class="directory-filters panel"><label>Service<select name="category"><option value="">All services</option>${services.map(service => `<option>${escape(service.name)}</option>`).join('')}</select></label>
      ${field('Locality or PIN code','locality',directoryQuery.locality,'search','maxlength="100" placeholder="Search your area"')}
      <button>Find staff</button><button type="button" class="secondary" data-action="directory-clear">Clear</button></form><p class="directory-note">Profiles have completed internal review. This is not identity or background verification.</p>
      <p role="status" data-directory-count></p><div class="directory-grid" data-directory-results></div>
      <div class="actions directory-pagination"><button class="secondary" data-action="directory-prev" hidden> Previous</button><button class="secondary" data-action="directory-next" hidden>Next </button></div>`);
    familyNavigation('directory');
  }
  const results = main.querySelector('[data-directory-results]');
  if (!results) return;
  const count = main.querySelector('[data-directory-count]');
  const requestNumber = ++directoryRequest;
  count.textContent = 'Finding profiles…';
  results.setAttribute('aria-busy','true');
  results.innerHTML = '<div class="skeleton" aria-hidden="true"></div>';
  try {
    const data = await api('directory/search',{...directoryQuery,offset:directoryOffset});
    if (!results.isConnected || requestNumber !== directoryRequest) return;
    count.textContent = data.total ? `Showing ${directoryOffset + 1}–${directoryOffset + data.professionals.length} of ${data.total} profiles` : 'No profiles found in this search.';
    results.innerHTML = data.professionals.map(p => `<article class="panel directory-card"><div class="directory-person"><span class="directory-avatar" aria-hidden="true">${escape(p.name.trim().slice(0,1).toLocaleUpperCase('en-IN'))}</span><div><h2>${escape(p.name)}</h2><p>${escape(p.category)} · ${escape(p.locality)}</p></div></div>
      <span class="chip">${p.experience} years of experience</span><div class="skill-chips">${p.skills.split(/[,;]/).map(skill => skill.trim()).filter(Boolean).map(skill => `<span class="chip">${escape(skill)}</span>`).join('')}</div>
      <details><summary>Profile details</summary><h3>Availability shared by professional</h3><p>${escape(p.availability)}</p><p class="muted">Schedule and service arrangements need confirmation. No payment is collected here.</p></details>
      <button class="secondary" data-action="directory-request" data-category="${escape(p.category)}" data-locality="${escape(p.locality)}">Request support in this area </button></article>`).join('') || `<div class="panel directory-empty"><h2>Let’s find another way to help</h2><p>Try a nearby locality or another service. You can also share your requirements with the team.</p><button data-action="family">Create a support request</button></div>`;
    main.querySelector('[data-action="directory-prev"]').hidden = directoryOffset === 0;
    main.querySelector('[data-action="directory-next"]').hidden = !data.hasMore;
  } catch (error) {
    if (results.isConnected && requestNumber === directoryRequest) { count.textContent = error.message; results.innerHTML = '<div class="error-state"><button data-action="directory-retry">Retry search</button></div>'; }
  } finally { if (requestNumber === directoryRequest) results.removeAttribute('aria-busy'); }
}
function filterAdminRequests() {
  const search = main.querySelector('[data-request-search]');
  if (!search) return;
  const status = main.querySelector('[data-request-status]').value;
  const query = search.value.trim().toLocaleLowerCase('en-IN');
  const cards = [...main.querySelectorAll('[data-request-card]')];
  let visible = 0;
  for (const card of cards) {
    const matches = (!query || card.dataset.search.toLocaleLowerCase('en-IN').includes(query)) &&
      (status === 'all' || card.dataset.status === status);
    card.hidden = !matches;
    if (matches) visible++;
  }
  main.querySelector('[data-request-count]').textContent = `${visible} of ${cards.length} requests`;
  // Keep the initial empty-state message when there are no records at all.
  main.querySelector('[data-request-empty]').hidden = visible !== 0 || cards.length === 0;
}
document.addEventListener('input', event => {
  if (event.target.matches('[data-request-search]')) filterAdminRequests();
});
document.addEventListener('change', event => {
  if (event.target.matches('[data-request-status]')) filterAdminRequests();
});
document.addEventListener('click', async event => {
  const samePageLink = event.target.closest('a[href^="/#"]');
  if (samePageLink && samePageLink.pathname === location.pathname && samePageLink.hash === location.hash &&
      !samePageLink.dataset.action && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
    if (samePageLink.hash.startsWith('#service/')) routeService();
    else if (['#services','#how-it-works','#subscriptions'].includes(samePageLink.hash)) {
      if (!main.querySelector('.home-hero')) showHome();
      document.getElementById(samePageLink.hash.slice(1))?.scrollIntoView();
    }
  }
  const filter = event.target.closest('[data-service-filter]');
  if (filter) { serviceFilter = filter.dataset.serviceFilter; filterServices(); return; }
  const schedule = event.target.closest('[data-schedule]');
  if (schedule) {
    const input = schedule.form.elements.schedule;
    input.value = schedule.dataset.schedule;
    input.focus();
    return;
  }
  const sectionButton = event.target.closest('[data-operations-section]');
  if (sectionButton) { showOperationsSection(sectionButton.dataset.operationsSection); return; }
  const button = event.target.closest('button[data-action],button[data-api],a[data-action="login"]');
  if (!button) return;
  if (button.matches('a')) event.preventDefault();
  if (nav.contains(button)) {
    const menu = document.querySelector('#toggle-menu');
    if (nav.hasAttribute('data-open')) menu.focus();
    nav.removeAttribute('data-open');
    menu.setAttribute('aria-expanded','false');
  }
  button.disabled = true;
  try {
    const {action: intent, category: selected, api: path, id,status,approved} = button.dataset;
    if (intent === 'home') {
      location.hash = 'services';
      showHome();
    } else if (path) {
      await api(path,{id,status,approved:approved === 'true'});
      await dashboard();
      notify('Saved.');
    } else if (intent === 'logout') {
      await api('logout',{});
      await refresh();
      showHome();
      notify('Signed out.');
    } else if (intent === 'founding-admin' && user?.role === 'admin') {
      await foundingAdmin(workspace);
    } else if (intent === 'family-requests' && user?.role === 'family') {
      if (!main.querySelector('#customer-activity')) await dashboard();
      main.querySelector('#customer-activity').scrollIntoView({block:'start'});
    } else if (intent === 'directory-clear') {
      const filters = main.querySelector('[data-directory-form]');
      filters.elements.category.value = '';
      filters.elements.locality.value = '';
      directoryQuery = {category:'',locality:''};
      directoryOffset = 0;
      await directory(false);
    } else if (intent === 'directory-retry') {
      await directory(false);
    } else if (intent === 'directory') {
      await directory();
    } else if (intent === 'directory-next' || intent === 'directory-prev') {
      directoryOffset = Math.max(0,directoryOffset + (intent === 'directory-next' ? 12 : -12));
      await directory(false);
    } else if (intent === 'directory-request') {
      preferredCategory = selected;
      await dashboard();
      const request = main.querySelector('#customer-request');
      request.open = true;
      request.querySelector('[name="locality"]').value = button.dataset.locality;
      request.scrollIntoView({behavior:'smooth',block:'start'});
      request.querySelector('[name="schedule"]').focus({preventScroll:true});
    } else if (['request-service','new-family-request'].includes(intent) && user?.role === 'family') {
      preferredCategory = selected || preferredCategory;
      const request = main.querySelector('#customer-request');
      request.open = true;
      if (selected) request.querySelector('select[name="category"]').value = selected;
      request.scrollIntoView({behavior:'smooth',block:'start'});
      request.querySelector('select').focus({preventScroll:true});
    } else if (intent === 'account' && user) {
      accountSettings();
    } else if (intent === 'dashboard' || user) {
      preferredCategory = selected || preferredCategory;
      await dashboard();
      if ((selected || button.hasAttribute('data-open-request')) && user.role === 'family') {
        const request = main.querySelector('#customer-request');
        request.open = true;
        request.scrollIntoView({behavior:'smooth',block:'start'});
        request.querySelector('select').focus({preventScroll:true});
      }
    } else {
      preferredCategory = selected || preferredCategory;
      requestAfterAuth = intent === 'family' && Boolean(selected || button.hasAttribute('data-open-request'));
      auth(intent === 'login' ? null : intent);
    }
  } catch (error) { notify(error.message); }
  finally { button.disabled = false; }
});
document.addEventListener('submit', async event => {
  if (event.target.matches('[data-directory-form]')) {
    event.preventDefault();
    const submit = event.target.querySelector('button');
    submit.disabled = true;
    directoryQuery = Object.fromEntries(new FormData(event.target));
    directoryOffset = 0;
    try { await directory(false); } finally { submit.disabled = false; }
    return;
  }
  const form = event.target.closest('form[data-api]');
  if (!form) return;
  event.preventDefault();
  const submit = form.querySelector('button');
  const error = form.querySelector('.error');
  const body = Object.fromEntries(new FormData(form));
  for (const input of form.querySelectorAll('input[type=checkbox][name]')) body[input.name] = input.checked;
  submit.disabled = true;
  error.hidden = true;
  try {
    await api(form.dataset.api,body);
    if (['login','register','account/name'].includes(form.dataset.api)) await refresh();
    if (['login','register'].includes(form.dataset.api) && user.role==='family' && sessionStorage.getItem('foundingReturn')) { const back=sessionStorage.getItem('foundingReturn');sessionStorage.removeItem('foundingReturn'); if(back.startsWith('/founding-100')) {location.assign(back);return;} }
    if (form.dataset.api.startsWith('account/')) accountSettings();
    else {
      const openRequest = requestAfterAuth && user.role === 'family';
      document.querySelector('#auth-dialog')?.close();
      await dashboard();
      if (openRequest) {
        const request = main.querySelector('#customer-request');
        request.open = true;
        request.querySelector('select').focus();
      }
    }
    notify(form.dataset.message);
  } catch (failure) { error.textContent = failure.message; error.hidden = false; }
  finally { submit.disabled = false; }
});
try {
  const initialSearch = document.querySelector('#header-search');
  if (initialSearch) initialSearch.value = new URLSearchParams(location.search).get('q') || '';
  filterServices();
  routeService();
  await refresh();
  if(location.hash==='#founding-signin' && !user) auth(null);
  routeService();
  if (user && !location.hash && location.pathname === '/') await dashboard();
} catch (error) { notify(error.message); }

const locationDialog = document.querySelector('#location-dialog');
const chooseLocation = document.querySelector('#choose-location');
const cityButtons = [...document.querySelectorAll('#city-list button')];
const localityInput = document.querySelector('#locality');
const detectLocation = document.querySelector('#detect-location');
const locationStatus = document.querySelector('#location-status');
const cityFromLink = new URLSearchParams(location.search).get('city');
const previousCity = locationPreference('catalogueCity');
let savedCity = cityButtons.some(button => button.textContent === cityFromLink) ? cityFromLink : previousCity;
if (savedCity && savedCity !== previousCity) {
  localStorage.setItem('catalogueCity', savedCity);
  localStorage.setItem('catalogueLocality', '');
}
let draftCity;
let locationRequest = 0;
let locating = false;

// Approximate metro areas for suggesting a city. These are not service boundaries.
const metroAreas = [
  { city:'Delhi NCR', latitude:28.61, longitude:77.21, radiusKm:38 },
  { city:'Mumbai', latitude:19.08, longitude:72.88, radiusKm:23 },
  { city:'Bengaluru', latitude:12.97, longitude:77.59, radiusKm:20 },
  { city:'Hyderabad', latitude:17.39, longitude:78.49, radiusKm:20 },
  { city:'Chennai', latitude:13.08, longitude:80.27, radiusKm:20 },
  { city:'Kolkata', latitude:22.57, longitude:88.36, radiusKm:18 },
  { city:'Pune', latitude:18.52, longitude:73.86, radiusKm:17 }
];
function cityNear({latitude, longitude, accuracy}) {
  // A local distance approximation is sufficient at these metro radii.
  for (const metro of metroAreas) {
    const northKm = (latitude - metro.latitude) * 111;
    const eastKm = (longitude - metro.longitude) * 111 * Math.cos(metro.latitude * Math.PI / 180);
    if (Math.hypot(northKm, eastKm) + accuracy / 1000 <= metro.radiusKm) return metro.city;
  }
  return '';
}
function saveLocation(city, locality) {
  savedCity = city;
  localStorage.setItem('catalogueCity', city);
  localStorage.setItem('catalogueLocality', locality);
  updateLocationLabel();
  const requestField = main.querySelector('#customer-request [name="locality"]');
  if (requestField && requestField.value === requestField.defaultValue) {
    requestField.defaultValue = requestArea();
    requestField.value = requestField.defaultValue;
  }
}
function detectCity(automatic = false) {
  if (locating) return;
  if (!window.isSecureContext || !navigator.geolocation) {
    if (!automatic) locationStatus.textContent = 'Location detection is unavailable. Choose your city below.';
    return;
  }
  const request = ++locationRequest;
  locating = true;
  detectLocation.disabled = true;
  if (!automatic) locationStatus.textContent = 'Detecting your city…';
  function finish() {
    locating = false;
    detectLocation.disabled = false;
    return request === locationRequest;
  }
  navigator.geolocation.getCurrentPosition(({coords}) => {
    if (!finish()) return;
    const city = cityNear(coords);
    if (!city) {
      if (locationDialog.open) locationStatus.textContent = 'We couldn’t match your location to a listed city. Choose a city below.';
      return;
    }
    if (city !== draftCity && locationDialog.open) localityInput.value = '';
    if (automatic) saveLocation(city, '');
    if (locationDialog.open) {
      selectCity(city);
      locationStatus.textContent = `${city} detected. You can add your locality or choose another city.`;
    }
  }, error => {
    if (!finish() || !locationDialog.open) return;
    locationStatus.textContent = error.code === 1
      ? 'Location permission was denied. Choose your city below.'
      : 'We couldn’t detect your location. Choose your city below or try again.';
  }, {enableHighAccuracy:false, timeout:8000, maximumAge:300000});
}
function selectCity(city) {
  draftCity = city;
  for (const button of cityButtons) button.setAttribute('aria-pressed', String(button.textContent === city));
  document.querySelector('#save-location').disabled = !city;
}
function updateLocationLabel() {
  chooseLocation.querySelector('span').textContent = locationPreference('catalogueLocality') || savedCity || 'Set your locality or PIN';
}
updateLocationLabel();
chooseLocation.onclick = () => {
  selectCity(savedCity);
  localityInput.value = locationPreference('catalogueLocality') || '';
  locationStatus.textContent = locating ? 'Detecting your city…' : '';
  locationDialog.showModal();
};
for (const button of cityButtons) button.onclick = () => {
  locationRequest++;
  locationStatus.textContent = '';
  if (draftCity !== button.textContent) localityInput.value = '';
  selectCity(button.textContent);
};
localityInput.oninput = () => {
  locationRequest++;
  locationStatus.textContent = '';
};
detectLocation.onclick = () => detectCity();
document.querySelector('#save-location').onclick = () => {
  locationRequest++;
  saveLocation(draftCity, localityInput.value.trim());
  locationDialog.close();
};
locationDialog.addEventListener('close', () => { locationRequest++; });
const publicDiscoveryPage = location.pathname === '/' || /^\/services(?:\/|$)/.test(location.pathname);
if (publicDiscoveryPage && !location.hash && !savedCity && !sessionStorage.getItem('locationDetectionAttempted')) {
  sessionStorage.setItem('locationDetectionAttempted', 'true');
  detectCity(true);
}
for (const id of ['toggle-menu', 'toggle-search']) {
  const toggle = document.getElementById(id);
  const target = document.getElementById(toggle.getAttribute('aria-controls'));
  toggle.onclick = () => {
    const open = target.toggleAttribute('data-open');
    toggle.setAttribute('aria-expanded', String(open));
    const other = document.getElementById(id === 'toggle-menu' ? 'toggle-search' : 'toggle-menu');
    document.getElementById(other.getAttribute('aria-controls')).removeAttribute('data-open');
    other.setAttribute('aria-expanded','false');
    if (open && id === 'toggle-search') target.querySelector('input').focus();
  };
}
