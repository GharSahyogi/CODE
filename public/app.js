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
function serviceDetails(id) {
  const service = services.find(item => item.id === id);
  if (!service) return showHome();
  preferredCategory = service.name;
  workspace(service.name, `<a href="/services">All services</a>
    <p class="service-lead">${escape(service.description)}</p>
    <div class="service-detail-grid"><nav class="category-rail" aria-label="Service categories">${services.map(item => `<a href="/services/${item.id}" ${item.id === id ? 'aria-current="page"' : ''}>${escape(item.name)}</a>`).join('')}</nav><div>
    ${panel('What support can include',`<ul class="scope-list">${service.includes.map(text => `<li>${escape(text)}</li>`).join('')}</ul>`)}
    ${panel('Outside this service',`<ul class="scope-list">${service.excludes.map(text => `<li>${escape(text)}</li>`).join('')}</ul>`)}
    ${panel('Before you get started',`<p>${escape(service.prepare)}</p>`)}
    </div><aside class="panel service-next"><h2>Request support</h2>
    <p>Choose the days, hours and duties your household needs.</p>
    <p class="muted">Subscription plans and direct booking are being developed. Currently you can submit a request for a team-coordinated introduction. Availability is not guaranteed.</p>
    <button data-action="family" data-category="${escape(service.name)}">${user?.role === 'family' ? 'Create a request' : user ? 'Open your dashboard' : 'Get started'}</button>
    <p class="muted">No payment is collected here.</p></aside></div>`);
}
function showHome() {
  document.body.classList.remove('customer-mode', 'operations-mode');
  main.innerHTML = landing;
  filterServices();
}
function filterServices() {
  const input = main.querySelector('[data-service-search]');
  if (!input) return;
  const query = input.value.trim().toLocaleLowerCase('en-IN');
  const grid = main.querySelector('.service-grid');
  const matches = services.filter(service => `${service.name} ${service.summary} ${service.keywords}`.toLocaleLowerCase('en-IN').includes(query));
  grid.innerHTML = matches.map(service => `<article class="service-card">
    <h3>${escape(service.name)}</h3><p>${escape(service.summary)}</p>
    <a class="service-link" href="/services/${service.id}">View service </a></article>`).join('');
  main.querySelector('[data-service-count]').textContent = matches.length ? `${matches.length} services to explore` : 'No services match. Try cooking, nanny, babysitting or elderly care.';
}
function routeService() {
  if (location.pathname.startsWith('/services/')) return serviceDetails(location.pathname.split('/')[2]);
  if (location.hash.startsWith('#service/')) serviceDetails(location.hash.slice(9));
}
window.addEventListener('hashchange', () => {
  if (location.hash.startsWith('#service/')) routeService();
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
function auth(role) {
  document.querySelector('#auth-dialog')?.remove();
  const register = Boolean(role);
  const description = register
    ? 'Create your GharSahyogi account.'
    : 'Access your GharSahyogi dashboard.';
  const fields = (register ? `<input type="hidden" name="role" value="${role}">
    ${field('Your name','name','','text','required maxlength="80" autocomplete="name"')}` : '') +
    field('Email','email','','email','required maxlength="254" autocomplete="email"') +
    field('Password','password','','password',`required minlength="12" maxlength="128" autocomplete="${register ? 'new-password' : 'current-password'}"`) +
    (register ? '<small>Use at least 12 characters.</small>' : '');
  const title = register ? (role === 'family' ? 'Join as a family' : 'Join as a professional') : 'Sign in';
  const methods = register ? '' : `<div class="tabs" role="tablist" aria-label="Sign-in method"><button id="phone-tab" role="tab" aria-selected="false" aria-controls="phone-panel" tabindex="-1">Phone</button><button id="email-tab" role="tab" aria-selected="true" aria-controls="email-panel">Email</button></div><div role="tabpanel" id="phone-panel" aria-labelledby="phone-tab" hidden><p>Phone codes are unavailable. Sign in with your email and password.</p></div>`;
  const content = `<section class="auth"><h1>${title}</h1>${methods}<div ${register ? '' : 'role="tabpanel" id="email-panel" aria-labelledby="email-tab"'}><p>${description}</p>${form(register ? 'register' : 'login', fields, register ? 'Create account' : 'Sign in', 'Signed in.')}</div><div class="actions">${register ? '<button data-action="login">Already have an account? Sign in</button>' : '<button data-action="family">Join as a family</button><button data-action="professional">Join as a professional</button>'}</div></section>`;
  const dialog = document.createElement('dialog');
  dialog.id = 'auth-dialog';
  dialog.setAttribute('aria-label', register ? 'Create account' : 'Sign in');
  dialog.innerHTML = '<button type="button" class="secondary modal-close">Close</button>' + content;
  document.body.append(dialog);
  dialog.querySelector('.modal-close').onclick = () => dialog.close();
  dialog.addEventListener('close', () => dialog.remove());
  const tabs = Array.from(dialog.querySelectorAll('[role="tab"]'));
  function activate(tab) {
    for (const item of tabs) {
      const selected = item === tab;
      item.setAttribute('aria-selected', String(selected));
      item.tabIndex = selected ? 0 : -1;
      dialog.querySelector('#' + item.getAttribute('aria-controls')).hidden = !selected;
    }
    tab.focus();
  }
  tabs.forEach((tab, index) => {
    tab.onclick = () => activate(tab);
    tab.onkeydown = event => {
      if (['ArrowRight','ArrowLeft','Home','End'].includes(event.key)) {
        event.preventDefault();
        activate(tabs[event.key === 'Home' ? 0 : event.key === 'End' ? 1 : 1 - index]);
      }
    };
  });
  dialog.showModal();
}
const badge = status => `<span class="status">${escape(statuses[status] || status)}</span>`;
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
function enquiry(item) {
  return `<h3>${escape(item.category)}</h3>${badge(item.status)}<p>${escape(item.locality)} · ${escape(item.schedule)}</p>`;
}
function family(data) {
  const fields = category(preferredCategory) +
    field('City and locality or PIN code','locality','','text','required maxlength="100"') +
    field('Days, hours and frequency','schedule','','text','required maxlength="180" placeholder="For example, weekdays 3–7 pm, ongoing"') +
    field('Budget in ₹','budget','','number','required min="0" max="1000000"') +
    '<label>Duties or preferences<textarea name="details" maxlength="1200" placeholder="Share the tasks and service details that matter to you."></textarea><small>For cooking, include meal count or cuisine; for care, describe non-medical duties. Don’t include names, home addresses or medical details.</small></label>';
  const activeRequests = data.requirements.filter(item => !['cancelled','connected','declined'].includes(item.status)).length;
  const decisions = data.enquiries.filter(item => item.status === 'accepted').length;
  return `<div class="customer-welcome"><p>HELLO, ${escape(user.name.toLocaleUpperCase('en-IN'))}</p><span>Your space for everyday support</span></div>
    <section class="customer-banner"><div><h2>Find help for your home</h2><p>Browse available profiles by service and locality, or send your requirements to our team.</p><button data-action="directory">Browse staff </button></div></section>
    <nav class="customer-shortcuts" aria-label="Your support overview">
      <a href="#customer-activity"><strong>${activeRequests}</strong><span>Active requests</span></a>
      <a href="#customer-introductions"><strong>${decisions}</strong><span>Awaiting your decision</span></a>
      <button class="text-button" data-action="account"><span aria-hidden="true"></span><span>Manage your account</span></button>
    </nav>
    <section id="customer-services" class="customer-services"><div class="customer-section-heading"><div><h2>Explore our services</h2></div><p>Start with what your household needs.</p></div>
    <div class="customer-service-grid">${services.map((service,index) => `<article class="customer-service-card service-tone-${index}"><h3>${escape(service.name)}</h3><p>${escape(service.summary)}</p><div class="customer-card-actions"><button class="text-button" data-action="request-service" data-category="${escape(service.name)}">Request support </button><a href="/services/${service.id}">Details</a></div></article>`).join('')}</div></section>
    <details class="customer-request panel" id="customer-request"><summary><span>Tell us what you need</span><span class="muted">Create a support request</span></summary><p class="muted">Our team currently coordinates introductions. Booking and subscription checkout are not open yet.</p>${form('requirements',fields,'Submit request','Request submitted.')}</details>
    <section id="customer-activity"><div class="customer-section-heading"><div><h2>Your support activity</h2></div><p>Track requests and choose your next step.</p></div><div class="customer-activity-grid">` +
    panel('Your requests', data.requirements.map(item => row(requirement(item) +
      (['connected','cancelled'].includes(item.status) ? '' : action('Cancel request','requirements/cancel',item.id))
    )).join('') || empty('Your requests will appear here.')) +
    `<div id="customer-introductions">` + panel('Introductions',data.enquiries.map(item => row(enquiry(item) +
      (['accepted','family_accepted','connected'].includes(item.status) ? `<p>${escape(item.professional_name)}</p>` : '') +
      (item.status === 'accepted' ? `<p>Your professional accepted the introduction. Would you like GharSahyogi to help you connect?</p>
        <div class="actions">${action('Continue','family/respond',item.id,'data-status="accepted"')}
        ${action('Decline','family/respond',item.id,'data-status="declined"')}</div>` : '')
    )).join('') || `<div class="customer-empty"><span aria-hidden="true"></span><h3>A little support starts here</h3><p>When the team finds a potential match, you’ll see the introduction here and can decide whether to continue.</p></div>`) + '</div></div></section>';
}
function professional(data) {
  const p = data.profile ?? {};
  const fields = category(p.category) +
    field('City and locality or PIN code','locality',p.locality,'text','required maxlength="100"') +
    field('Years of experience','experience',p.experience,'number','required min="0" max="80"') +
    field('Skills, duties and languages offered','skills',p.skills,'text','required maxlength="450"') +
    field('Days and times available','availability',p.availability,'text','required maxlength="180"') +
    field('Expected charges in ₹','charges',p.charges,'number','required min="0" max="1000000"') +
    `<label class="check"><input type="checkbox" name="visible" ${p.visible || !data.profile ? 'checked' : ''}> Consider my profile for introductions</label>
    <label class="check"><input type="checkbox" name="directoryConsent" ${p.directory_consent_at ? 'checked' : ''}> Show my name, service, locality, experience, skills and availability to signed-in families in the staff directory. I can withdraw this by unchecking it and saving.</label>
    <label class="check"><input type="checkbox" name="consent" required> I consent to GharSahyogi using these details to review my profile and facilitate introductions.</label>`;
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
  nav.innerHTML = user ? '<button class="secondary" data-action="dashboard">Dashboard</button><button class="text-button" data-action="account">Account</button><button class="text-button" data-action="logout">Sign out</button>' :
    '<a href="/services">Services</a><a href="/how-it-works">How it works</a><button class="secondary" data-action="login">Sign in</button><button data-action="family">Get started</button>';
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
      <button data-action="family-requests"><span>My requests</span></button>
      <a href="/founding-100#step=3"><span>My Founding card</span></a>
      ${navItem('account', 'My account')}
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
    directoryQuery = {category:'',locality:''};
    workspace('Find help near you', `
      <p class="service-lead">Explore profiles shared by professionals with families. Our team currently coordinates introductions; a profile does not guarantee a bookable slot.</p>
      <form data-directory-form class="directory-filters panel"><label>Service<select name="category"><option value="">All services</option>${services.map(service => `<option>${escape(service.name)}</option>`).join('')}</select></label>
      ${field('Locality or PIN code','locality','','search','maxlength="100" placeholder="Search your area"')}
      <button>Find staff</button></form><p class="muted">Profiles have completed internal review. This is not identity or background verification.</p>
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
      <p><strong>${p.experience} years</strong> of experience</p><p>${escape(p.skills)}</p>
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
  if (event.target.matches('[data-service-search]')) filterServices();
  if (event.target.matches('[data-request-search]')) filterAdminRequests();
});
document.addEventListener('change', event => {
  if (event.target.matches('[data-request-status]')) filterAdminRequests();
});
document.addEventListener('click', async event => {
  const sectionButton = event.target.closest('[data-operations-section]');
  if (sectionButton) { showOperationsSection(sectionButton.dataset.operationsSection); return; }
  const button = event.target.closest('button[data-action],button[data-api]');
  if (!button) return;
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
    } else if (intent === 'request-service' && user?.role === 'family') {
      preferredCategory = selected;
      const request = main.querySelector('#customer-request');
      request.open = true;
      request.querySelector('select[name="category"]').value = selected;
      request.scrollIntoView({behavior:'smooth',block:'start'});
      request.querySelector('select').focus({preventScroll:true});
    } else if (intent === 'account' && user) {
      accountSettings();
    } else if (intent === 'dashboard' || user) {
      preferredCategory = selected || preferredCategory;
      await dashboard();
      if (selected && user.role === 'family') {
        const request = main.querySelector('#customer-request');
        request.open = true;
        request.scrollIntoView({behavior:'smooth',block:'start'});
        request.querySelector('select').focus({preventScroll:true});
      }
    } else {
      preferredCategory = selected || preferredCategory;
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
    else { document.querySelector('#auth-dialog')?.close(); await dashboard(); }
    notify(form.dataset.message);
  } catch (failure) { error.textContent = failure.message; error.hidden = false; }
  finally { submit.disabled = false; }
});
try {
  const initialSearch = main.querySelector('[data-service-search]');
  if (initialSearch) initialSearch.value = new URLSearchParams(location.search).get('q') || '';
  filterServices();
  routeService();
  await refresh();
  if(location.hash==='#founding-signin' && !user) auth(null);
  routeService();
  if (user && !location.hash && location.pathname === '/') await dashboard();
} catch (error) { notify(error.message); }

const citySelect = document.querySelector('#city');
const localityInput = document.querySelector('#locality');
try {
  citySelect.value = sessionStorage.getItem('catalogueCity') || '';
  localityInput.value = sessionStorage.getItem('catalogueLocality') || '';
  citySelect.addEventListener('change', () => {
    sessionStorage.setItem('catalogueCity', citySelect.value);
    notify('Location saved for browsing. Staffed availability is not confirmed.');
  });
  localityInput.addEventListener('change', () => sessionStorage.setItem('catalogueLocality', localityInput.value));
} catch { /* Browsing remains available when session storage is disabled. */ }
