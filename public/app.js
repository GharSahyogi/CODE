import { spot } from './scenes.js';
import { setupPreview } from './experience.js';
import {supportPanel,supportCases,supportMore} from './support.js';
import { timeOffPanel, timeOffPreview } from './time-off.js';
import { visitPanel, replacementPanel, replacementCandidates } from './visits.js';
import { metadata } from './metadata.js';
import { setupHomepage, homeNavigation } from './homepage.js';
import { setupPickers, suggest } from './picker.js';
import { setupDatePickers } from './date-picker.js';
import { languageLink, matchAccount, say, setupLanguage, startLanguage } from './language.js';
import { describePlan, planComplete, readPlan, restorePlan } from './planner.js';
import { startSlides } from './slides.js';
import { createApiClient } from './api-client.js';
import { services } from './services.js';
import { dayParts, weekdays } from './areas.js';
import { foundingAdmin } from './founding-admin.js';
import { escape, own, facts, field, form, panel, area, areaFields, checksDone, formBody, usualWeek, policyConsent, policyLinks, columns } from './components.js';
import { findServices, plansPage, serviceDirectory, serviceIcon, servicePage, serviceUrl } from './catalogue-view.js';
import { localityPreference, preferredArea, setupLocation } from './location.js';
import { familyActivity, familyNavigation, familyOverview, memberSaving, nextNote, olderRequestsButton, openTimesList, requestCards, subscribeView } from './family-view.js';
import { safetyPanel, statementView } from './care-view.js';
import { choosePassword, codeStep, finishStep, phoneStep, signInOutcomes, signInWays, waysPanel } from './sign-in-view.js';
import { copyResult, downloadCopy, returnCopy } from './copies-view.js';
import { businessSections } from './business-sections.js';
import { quickForm } from './business-view.js';
import { routinePanel } from './routines-view.js';
import { payDialog } from './money-view.js';
import { contactSent } from './contact-view.js';
import { feedbackPanel } from './feedback-view.js';
import { linkDialog, linkMessage, phoneInvitation, phonePanel, placePanel } from './people-view.js';
import { earlierPayment, familyAgreementPanels, professionalAgreementPanel, receiptView } from './agreements-view.js';
import { planChoice, replacePlans, siteData } from './site-data.js';
import { confirmPush, forgetDevice, notNow, pushInvitation, pushSettings, startWorker, testPush, turnOff, turnOn } from './push.js';
import { matching, activityPage, foundingFeed, operationsView, professionalView, queues, renderQueue, updateOperations } from './operations-view.js';

await startLanguage();
const api = createApiClient();
const main = document.querySelector('#main');
const nav = document.querySelector('#nav');
const landing = main.innerHTML;
setupHomepage(main, nav);
setupPreview();
setupPickers();
setupDatePickers();
restorePlan(main, siteData());
setupLanguage(api, () => user);
const search = document.querySelector('#header-search');
const suggestions = document.querySelector('#service-suggestions');
const searchStatus = document.querySelector('#search-status');
const notice = document.querySelector('#notice');
const operations = {section:'Requests',filters:{Requests:'all',Professionals:'all',Introductions:'all','Founding 100':'all'},search:{},offsets:{},business:{}};
let queueRevision = 0;
// Loads the visible operations queue page from the server.
async function loadQueue() {
  const name = operations.section;
  const revision = ++queueRevision;
  if (businessSections[name]) return loadBusiness(name,revision);
  if (!queues[name]) return;
  const list = main.querySelector(`[data-operations-panel="${name}"] [data-queue-list]`);
  list?.setAttribute('aria-busy','true');
  try {
    const page = await api('admin/queue',{queue:queues[name],filter:operations.filters[name],search:operations.search[name] ?? '',offset:operations.offsets[name] ?? 0});
    operations.pageSize = page.pageSize;
    if (revision === queueRevision && operations.section === name) renderQueue(main,name,page);
  } catch (error) {
    if (revision !== queueRevision) return;
    list?.removeAttribute('aria-busy');
    const count = main.querySelector(`[data-operations-panel="${name}"] [data-queue-count]`);
    if (count) count.textContent = error.message;
  }
}
async function loadBusiness(name,revision) {
  const target = main.querySelector(`[data-operations-panel="${name}"]`);
  const {path, render} = businessSections[name];
  target?.setAttribute('aria-busy','true');
  let content;
  try { content = render(await api(path,operations.business[name] ?? {})); }
  catch (error) { content = panel(name,`<p class="error" role="alert">${escape(error.message)}</p>`); }
  if (revision !== queueRevision || !target?.isConnected) return;
  target.innerHTML = content;
  target.removeAttribute('aria-busy');
}
// Something that is shown once, such as an invitation link or recovery codes.
function showOnce(title,intro,lines) {
  const dialog = document.createElement('dialog');
  dialog.setAttribute('aria-labelledby','once-title');
  dialog.innerHTML = `<div class="entry-header"><h2 id="once-title">${escape(title)}</h2></div><p>${escape(intro)}</p>
    <ul class="shown-once">${lines.map(line => `<li>${escape(line)}</li>`).join('')}</ul>
    <div class="actions"><button type="button" class="btn btn-primary" data-copy>Copy</button><button type="button" class="btn btn-secondary" data-done>I’ve saved this</button></div>`;
  dialog.querySelector('[data-copy]').onclick = async event => {
    try { await navigator.clipboard.writeText(lines.join('\n')); event.target.textContent = 'Copied'; }
    catch { event.target.textContent = 'Select the text to copy it'; }
  };
  dialog.querySelector('[data-done]').onclick = () => dialog.close();
  dialog.addEventListener('close',() => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
}
// A question inside the page, because some browsers never show their own and answer no. True only when yes is pressed.
function ask(question,yes) {
  return new Promise(resolve => {
    const dialog = document.createElement('dialog');
    dialog.id = 'ask-dialog';
    dialog.setAttribute('aria-labelledby','ask-title');
    dialog.innerHTML = `<h2 id="ask-title">Are you sure?</h2><p>${escape(question)}</p>
      <div class="actions"><button type="button" class="btn btn-primary" data-yes>${escape(yes)}</button><button type="button" class="btn btn-secondary" data-no autofocus>Not now</button></div>`;
    dialog.querySelector('[data-yes]').onclick = () => dialog.close('yes');
    dialog.querySelector('[data-no]').onclick = () => dialog.close();
    dialog.addEventListener('close',() => { dialog.remove(); resolve(dialog.returnValue === 'yes'); });
    document.body.append(dialog);
    dialog.showModal();
  });
}
// The family's own UPI app opens with the amount filled in.
async function payByUpi(id) {
  const details = await api('payments/upi',{agreement:Number(id)});
  const dialog = document.createElement('dialog');
  dialog.id = 'pay-dialog';
  dialog.setAttribute('aria-labelledby','pay-title');
  dialog.innerHTML = payDialog(details);
  dialog.querySelector('.modal-close').onclick = () => dialog.close();
  dialog.addEventListener('close',() => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
}
// Reloads the queue in place so the reviewer can carry on with the same person.
async function showProfessional(id) {
  await loadQueue();
  main.querySelector(`[data-professional="${Number(id)}"]`)?.focus();
}
let queueSearchTimer;
let user;
let signIn = {google:false, apple:false, phone:false};
let policies = []; // Published terms that a new account accepts.
let categories = services.map(item => item.name);
let toastTimer;
let plannerProblem = ''; // What the message on screen says is missing from the homepage planner.
let afterAuth;
let directoryOffset = 0;
let directoryRevision = 0;
let directoryPeople = []; // The profiles on screen, so a request can name one.
let directoryQuery = {category:'',city:'',locality:''};
const localityOptions = new Map();

function notify(message, type = 'info') {
  clearTimeout(toastTimer);
  plannerProblem = '';
  notice.hidden = false;
  notice.dataset.type = type;
  notice.querySelector('[data-notice-icon]').textContent = {success:'✓', error:'!', info:'i'}[type];
  notice.querySelector('p').textContent = message;
  if (type !== 'error') toastTimer = setTimeout(() => { notice.hidden = true; }, 6000);
}

notice.querySelector('button').onclick = () => {
  clearTimeout(toastTimer);
  notice.hidden = true;
};

const serviceIsland = document.querySelector('.service-island');

function updateServiceIsland() {
  const legacyService = location.hash.startsWith('#service/') ? location.hash.slice(9) : '';
  const activePath = legacyService ? serviceUrl(legacyService) : location.pathname;
  const show = Boolean(main.querySelector('[data-service-grid], .service-next'));
  serviceIsland.hidden = !show;
  document.body.classList.toggle('has-service-island', show);
  for (const link of serviceIsland.querySelectorAll('a')) {
    const selected = link.pathname === activePath || (activePath === '/' && link.pathname === '/services');
    if (selected) link.setAttribute('aria-current', activePath === '/' ? 'true' : 'page');
    else link.removeAttribute('aria-current');
  }
}

function renderServiceDestination(focusHeading) {
  const service = services.find(item => serviceUrl(item.id) === location.pathname);
  const catalogue = location.pathname === '/services';
  search.value = new URLSearchParams(location.search).get('q') || '';
  closeSuggestions();
  render(service ? servicePage(service,siteData()) : catalogue ? serviceDirectory('h1') : location.pathname === '/plans' ? plansPage(siteData()) : landing, false);
  const {title, description, url, structured} = metadata(location.pathname);
  document.title = title;
  document.querySelector('meta[name="description"]').content = description;
  document.querySelector('meta[property="og:title"]').content = title;
  document.querySelector('meta[property="og:url"]').content = url;
  document.querySelector('link[rel="canonical"]').href = url;
  document.querySelector('script[type="application/ld+json"]').textContent = JSON.stringify(structured);
  const catalogueInput = main.querySelector('[data-catalogue-search] input');
  if (catalogueInput) catalogueInput.value = search.value;
  filterCatalogue();
  if (!focusHeading) return;
  window.scrollTo({top: 0, behavior: 'instant'});
  const heading = main.querySelector('h1');
  if (heading) {
    heading.tabIndex = -1;
    heading.focus({preventScroll: true});
  }
}

serviceIsland.addEventListener('click', event => {
  const link = event.target.closest('a[href]');
  if (!link || event.defaultPrevented || event.button !== 0 ||
      event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  if (link.href === location.href) return;
  if (!history.state?.careNavigation) history.replaceState({...history.state, careNavigation: true}, '');
  history.pushState({careNavigation: true}, '', link.pathname);
  renderServiceDestination(true);
});

window.addEventListener('popstate', event => {
  if (event.state?.careNavigation) renderServiceDestination(false);
});

function updateRequestArea() {
  const area = localityPreference();
  for (const label of main.querySelectorAll('[data-request-area]')) {
    label.textContent = area ? 'Your area: ' + area : 'Set your area';
  }
  for (const label of main.querySelectorAll('[data-home-area]')) {
    label.textContent = area || 'Set your area';
    label.toggleAttribute('data-own', Boolean(area));
  }
}

// People who ask for less movement are taken straight there.
const calmly = matchMedia('(prefers-reduced-motion: no-preference)');
const glide = () => calmly.matches ? 'smooth' : 'instant';
function render(content, focus = true) {
  const before = main.querySelector('h1')?.textContent;
  document.body.classList.remove('customer-mode','operations-mode');
  main.innerHTML = content;
  restorePlan(main, siteData());
  startSlides(main);
  setupPreview();
  // A different page fades in. The same page with fresh details just changes.
  if (calmly.matches && main.querySelector('h1')?.textContent !== before) main.animate({opacity:[0,1]},{duration:220,easing:'cubic-bezier(.23,1,.32,1)'});
  updateServiceIsland();
  updateRequestArea();
  if (!focus) return;
  const heading = main.querySelector('h1');
  if (heading) {
    heading.tabIndex = -1;
    heading.focus();
  }
}
function workspace(title, content) {
  render(`<section class="workspace"><header class="work-head"><div class="shell">${spot("home")}<h1>${escape(title)}</h1></div></header>
    <div class="shell work-body">${content}</div></section>`);
}

function download(name,content,type) {
  const url = URL.createObjectURL(new Blob([content],{type}));
  Object.assign(document.createElement('a'),{href:url,download:name}).click();
  setTimeout(() => URL.revokeObjectURL(url),10_000);
}
function closeSuggestions() {
  suggestions.hidden = true;
  searchStatus.textContent = '';
}
function filterCatalogue() {
  const grid = main.querySelector('[data-service-grid]');
  if (!grid) return;
  const matches = new Set(findServices(search.value).map(service => service.id));
  for (const row of grid.children) row.hidden = !matches.has(row.dataset.service);
  main.querySelector('[data-no-services]').hidden = Boolean(matches.size);
}
function showSuggestions() {
  if (!search.value.trim()) { closeSuggestions(); return; }
  const matches = findServices(search.value);
  suggestions.innerHTML = matches.map(service =>
    `<li><a href="${serviceUrl(service.id)}">${serviceIcon(service.id)}${escape(service.name)}</a></li>`).join('')
    || '<li><p>No matching services.</p></li>';
  suggestions.hidden = false;
  searchStatus.textContent = matches.length ? `${matches.length} matching services. Use arrow keys to browse.` : 'No matching services.';
}
search.addEventListener('focus',showSuggestions);
search.addEventListener('input',() => { showSuggestions(); filterCatalogue(); });
search.form.addEventListener('focusout',event => {
  if (!search.form.contains(event.relatedTarget)) closeSuggestions();
});
search.form.addEventListener('keydown',event => {
  if (event.key === 'Escape' && !suggestions.hidden) {
    event.preventDefault();
    search.focus();
    closeSuggestions();
  }
  if (!['ArrowDown','ArrowUp'].includes(event.key)) return;
  if (suggestions.hidden) showSuggestions();
  const links = [...suggestions.querySelectorAll('a')];
  if (!links.length) return;
  event.preventDefault();
  const index = links.indexOf(document.activeElement);
  const step = event.key === 'ArrowDown' ? 1 : -1;
  links[index < 0 ? (step > 0 ? 0 : links.length - 1) : (index + step + links.length) % links.length].focus();
});
search.form.addEventListener('submit',event => {
  const matches = findServices(search.value);
  if (!search.value.trim() || matches.length !== 1) return;
  event.preventDefault();
  location.assign(serviceUrl(matches[0].id));
});

function auth(role, existingDialog = document.querySelector('#auth-dialog')) {
  const register = Boolean(role);
  // Moving between signing in and creating an account keeps the name and email. The password is typed again.
  const typed = name => existingDialog?.querySelector(`form [name="${name}"]`)?.value ?? existingDialog?.dataset[name] ?? '';
  const title = register ? (role === 'family' ? 'Create family account' : 'Join as professional') : 'Sign in';
  const fields = (register ? `<input type="hidden" name="role" value="${role}">${field('Your name','name',typed('name'),'text','required maxlength="80" autocomplete="name"')}` : '') +
    field('Email','email',typed('email'),'email','required maxlength="254" autocomplete="email"') +
    `<div class="password-field">${field('Password','password','','password',`required minlength="${register ? 12 : 1}" maxlength="128" autocomplete="${register ? 'new-password' : 'current-password'}"`)}
      <button type="button" class="btn btn-secondary" data-toggle-password aria-label="Show password">Show</button></div>` +
    (register ? '<small>Use at least 12 characters.</small>' + policyConsent(policies) : '');
  const modes = [[null,'Sign in'],['family','Create family account'],['professional','Join as professional']];
  const dialog = existingDialog ?? document.createElement('dialog');
  dialog.id = 'auth-dialog';
  dialog.dataset.name = typed('name'); // Signing in has no field for it.
  dialog.className = 'auth-dialog';
  dialog.setAttribute('aria-labelledby','auth-title');
  dialog.innerHTML = `<div class="auth-main">
    <div class="entry-header"><h1 id="auth-title">${title}</h1><button type="button" class="btn btn-ghost modal-close">Close</button></div>
    <div class="auth-tabs" role="group" aria-label="Account mode">${modes.map(([mode,label]) =>
      `<button type="button" class="btn btn-secondary" data-auth-mode="${mode || ''}" aria-pressed="${mode === role}">${label}</button>`).join('')}</div>
    ${waysPanel(signIn,role)}
    ${form(register ? 'register' : 'login',fields,register ? 'Create account' : 'Sign in',register ? 'Account created.' : 'Signed in.')}
    ${register ? '' : '<button type="button" class="btn btn-ghost" data-forgot-password>Forgot password?</button><small>Joined with a link from our team? Ask them for a new one.</small>'}
  </div>`;
  dialog.querySelector('.modal-close').onclick = () => dialog.close();
  const forgot = dialog.querySelector('[data-forgot-password]');
  if (forgot) forgot.onclick = () => recoverPassword(dialog,dialog.querySelector('[name="email"]').value);
  for (const button of dialog.querySelectorAll('[data-auth-mode]')) {
    button.onclick = () => auth(button.dataset.authMode || null,dialog);
  }
  for (const button of dialog.querySelectorAll('[data-sign-in-with]')) button.onclick = () => leaveToSignIn(button,{provider:button.dataset.signInWith,role:button.dataset.role});
  const phone = dialog.querySelector('[data-sign-in-phone]');
  if (phone) phone.onclick = () => signInStep(dialog,phoneStep(phone.dataset.role),'[name="phone"]');
  const password = dialog.querySelector('[name="password"]');
  const toggle = dialog.querySelector('[data-toggle-password]');
  toggle.onclick = () => {
    const reveal = password.type === 'password';
    password.type = reveal ? 'text' : 'password';
    toggle.textContent = reveal ? 'Hide' : 'Show';
    toggle.setAttribute('aria-label', toggle.textContent + ' password');
  };
  dialog.dataset.asking = role || 'sign-in';
  if (existingDialog) dialog.querySelector('[aria-pressed="true"]').focus();
  else {
    document.body.append(dialog);
    dialog.addEventListener('close',() => { afterAuth = undefined; dialog.remove(); });
    dialog.showModal();
    dialog.querySelector(register ? '[name="name"]' : '[name="email"]').focus();
  }
}

// Shows one step of signing in with a number, Google or Apple.
function signInStep(dialog,content,focus) {
  dialog.innerHTML = `<div class="auth-main">${content}</div>`;
  dialog.querySelector('.modal-close').onclick = () => dialog.close();
  dialog.querySelector('[data-back-to-sign-in]').onclick = () => auth(null,dialog);
  const again = dialog.querySelector('[data-phone-again]');
  if (again) again.onclick = () => signInStep(dialog,phoneStep(dialog.querySelector('[name="role"]').value),'[name="phone"]');
  dialog.querySelector(focus).focus();
}
// Google and Apple have their own pages. What the person was doing here is kept for when they come back.
async function leaveToSignIn(button,body) {
  button.disabled = true;
  try {
    const {url} = await api('sign-in/start',body);
    if (afterAuth) sessionStorage.setItem('afterSignIn',JSON.stringify(afterAuth)); else sessionStorage.removeItem('afterSignIn');
    location.assign(url);
  } catch (error) { button.disabled = false; throw error; }
}
async function backFromSignIn(outcome) {
  const saved = sessionStorage.getItem('afterSignIn');
  sessionStorage.removeItem('afterSignIn');
  const [text,tone] = signInOutcomes[outcome] ?? signInOutcomes.failed;
  if (outcome === 'finish' && !user) {
    const person = await api('sign-in/pending',{});
    auth(null);
    afterAuth = saved ? JSON.parse(saved) : undefined;
    signInStep(document.querySelector('#auth-dialog'),finishStep(person,policies),'[name="name"]');
    return;
  }
  if (outcome === 'done' && user) {
    const place = sessionStorage.getItem('foundingReturn');
    sessionStorage.removeItem('foundingReturn');
    if (user.role === 'family' && (place?.startsWith('/founding-100#') || place === '/founding-100')) { location.assign(place); return; }
    const request = user.role === 'family' && saved ? JSON.parse(saved) : null;
    if (request) openSubscribe(request.category,request.place,request.times,undefined,request.plan);
    else if (user.role !== 'family') await dashboard();
  } else if (user) await accountSettings();
  else auth(null);
  notify(text,tone);
}

// Asks people who joined before these terms were published, without blocking anything.
const policyReminder = waiting => waiting?.length ? panel('Please read our terms',`<p>We’ve published ${policyLinks(waiting)}. Please read ${waiting.length > 1 ? 'them' : 'it'} and tell us you accept.</p>
  ${quickForm('policies/accept',{ids:waiting.map(item => item.id).join(',')},'I’ve read and accept','Thank you. Your acceptance was saved.',{variant:'primary'})}`,'data-your-turn') : '';

// The second step for administrators who use a sign-in code.
function signInCode(dialog,{challenge,delivered}) {
  dialog.innerHTML = `<div class="auth-main">
    <div class="entry-header"><h1 id="auth-title">Enter your code</h1><button type="button" class="btn btn-ghost modal-close">Close</button></div>
    <p>${delivered ? 'We emailed you a 6-digit code. It expires in 10 minutes. You can use a recovery code instead.' : 'We couldn’t email a code just now. Enter one of your recovery codes.'}</p>
    ${form('login/code',`<input type="hidden" name="challenge" value="${escape(challenge)}">` +
      field('Code','code','','text','required maxlength="20" autocomplete="one-time-code" autocapitalize="none" spellcheck="false"'),'Sign in','Signed in.')}
    <button type="button" class="btn btn-ghost" data-back-to-sign-in>Back to sign in</button></div>`;
  dialog.querySelector('.modal-close').onclick = () => dialog.close();
  dialog.querySelector('[data-back-to-sign-in]').onclick = () => auth(null,dialog);
  dialog.querySelector('[name="code"]').focus();
}

// Opened from an administrator invitation link (/#team=…). The token stays out of server logs and history.
function joinTeam(token) {
  auth(null);
  const dialog = document.querySelector('#auth-dialog');
  dialog.innerHTML = `<div class="auth-main">
    <div class="entry-header"><h1 id="auth-title">Join the GharSahyogi team</h1><button type="button" class="btn btn-ghost modal-close">Close</button></div>
    <p>Set up your administrator account. You sign in with the email this link was made for.</p>
    ${form('team/join',`<input type="hidden" name="token" value="${escape(token)}">` +
      field('Your name','name','','text','required maxlength="80" autocomplete="name"') +
      field('Password','password','','password','required minlength="12" maxlength="128" autocomplete="new-password"') +
      '<small>Use at least 12 characters.</small>','Create account','Account ready. Sign in to continue.')}</div>`;
  dialog.querySelector('.modal-close').onclick = () => dialog.close();
  dialog.querySelector('[name="name"]').focus();
}

// Opened from a link the team sent to someone without an email (/#join=…).
async function openLink(token) {
  const link = await api('people/open',{token});
  auth(null);
  const dialog = document.querySelector('#auth-dialog');
  dialog.innerHTML = `<div class="auth-main">${linkDialog(link,token,policies)}</div>`;
  dialog.querySelector('.modal-close').onclick = () => dialog.close();
  dialog.querySelector('[type="submit"]').focus();
}

// Two steps in the sign-in dialog: request a code by email, then enter it with a new password.
function recoverPassword(dialog, email = '', codeSent = false) {
  const emailField = field('Email','email',email,'email','required maxlength="254" autocomplete="email"');
  dialog.innerHTML = `<div class="auth-main">
    <div class="entry-header"><h1 id="auth-title">Reset your password</h1><button type="button" class="btn btn-ghost modal-close">Close</button></div>
    ${codeSent
      ? `<p>If an account exists for ${escape(email)}, we sent a 6-digit code. It expires in 15 minutes.</p>` +
        form('password/reset',`<input type="hidden" name="email" value="${escape(email)}">` +
          field('6-digit code','code','','text','required inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="one-time-code"') +
          field('New password','newPassword','','password','required minlength="12" maxlength="128" autocomplete="new-password"') +
          '<small>Use 12–128 characters. Resetting your password signs you out everywhere.</small>',
          'Reset password','Password reset. Sign in with your new password.') +
        '<button type="button" class="btn btn-ghost" data-recover-again>Send a new code</button>'
      : '<p>Enter your account email and we will send you a code to reset your password.</p>' +
        form('password/forgot',emailField,'Send code','Check your email for a code.')}
    <button type="button" class="btn btn-ghost" data-back-to-sign-in>Back to sign in</button>
  </div>`;
  dialog.querySelector('.modal-close').onclick = () => dialog.close();
  dialog.querySelector('[data-back-to-sign-in]').onclick = () => auth(null,dialog);
  const again = dialog.querySelector('[data-recover-again]');
  if (again) again.onclick = () => recoverPassword(dialog,email);
  dialog.querySelector(codeSent ? '[name="code"]' : '[name="email"]').focus();
}

async function refresh() {
  ({user,categories,policies = [],signIn = {}} = await api('session'));
  if (user) await matchAccount(api,user);
  nav.innerHTML = user
    ? `<span class="role-chip" data-own>${escape(user.name)}</span><button class="btn btn-secondary" data-action="dashboard">Dashboard</button><button class="btn btn-ghost" data-action="notifications" data-notification-count>Updates</button><button class="btn btn-ghost" data-action="account">Account</button>${user.role === 'admin' ? '' : languageLink('btn btn-ghost language-link')}<button class="btn btn-ghost" data-action="logout">Sign out</button>`
    : homeNavigation();
  if (user?.role === 'admin') nav.insertAdjacentHTML('afterbegin','<button class="btn btn-ghost" data-action="founding-admin">Founding 100</button>');
  if (user) api('notifications').then(({unread}) => showUnread(unread)).catch(() => {});
  // The background worker is only for people with an account.
  if (user) { startWorker().catch(() => {}); void confirmPush(api,user); }
}
// Pressing a notification brings an open window here instead of loading a new one.
navigator.serviceWorker?.addEventListener('message',event => {
  if (event.data?.open !== '#updates' || !user) return;
  void notificationsView().catch(error => notify(error.message,'error'));
});

function showUnread(unread) {
  const button = nav.querySelector('[data-notification-count]');
  if (!button) return;
  button.textContent = unread ? `Updates (${unread > 99 ? "99+" : unread})` : "Updates";
  button.setAttribute("aria-label", unread ? `Updates, ${unread} unread` : "Updates");
}

const noticeTime = time => new Intl.DateTimeFormat('en-IN', {dateStyle:'medium', timeStyle:'short'}).format(time);
function updateRows(notifications, account) {
  return notifications.map(item => `<li class="row" ${item.read_at ? '' : 'data-unread'}>
      <p>${escape(item.message)}</p>
      <p class="muted">${item.read_at ? '' : '<span class="status" data-status="requested">New</span> '}<time datetime="${new Date(item.created_at).toISOString()}">${escape(noticeTime(item.created_at))}</time></p>
      <div class="update-actions">
        ${account.role === 'family' ? '<button type="button" class="btn btn-secondary" data-action="family-activity">View activity</button>' :
          '<button type="button" class="btn btn-secondary" data-action="dashboard">Open dashboard</button>'}
        ${item.read_at ? '' : `<button type="button" class="btn btn-ghost" data-action="read-update" data-id="${item.id}">Mark as read</button>`}
      </div></li>`).join('');
}

async function notificationsView() {
  const account = user;
  const {notifications, unread, nextBefore} = await api('notifications');
  if (user !== account) return;
  showUnread(unread);
  const list = `<section class="panel updates"><div class="entry-header"><h2>Recent updates</h2>${unread ? `<form data-api="notifications/read" data-message="All updates marked as read.">
      <p class="error" role="alert" hidden></p><button class="btn btn-ghost" type="submit">Mark all as read</button></form>` : ''}</div>
    ${notifications.length ? `<ul class="notification-list">${updateRows(notifications, account)}</ul>
      ${nextBefore ? `<button type="button" class="btn btn-secondary" data-action="older-updates" data-before="${nextBefore}">Show older updates</button>` : ''}`
      : '<p class="muted">You have no updates yet. News about your subscription and visits will appear here.</p>'}</section>`;
  const invitation = pushInvitation(user);
  workspace('Updates', invitation ? columns(list, invitation) : list);
}

async function dashboard(view = 'dashboard') {
  const account = user;
  const data = await api('dashboard');
  if (user !== account) return;
  if (user.role === 'admin') {
    render(operationsView(data,operations,pushInvitation(user)));
    document.body.classList.add('operations-mode');
    updateOperations(main,operations);
    await loadQueue();
  } else if (user.role === 'professional') {
    workspace(`Welcome, ${user.name}`,professionalView(data,categories,{user,
      urgent:pushInvitation(user) + policyReminder(data.policies) + replacementPanel(data.replacements,'professional') + routinePanel(data.routines,'professional') + visitPanel(data.visits,'professional') + professionalAgreementPanel(data),
      later:timeOffPanel(data.timeOff), help:supportPanel(data.support,'professional',data.visits) + safetyPanel(data)
    }));
  } else {
    const activity = view === 'family-activity';
    workspace(activity ? 'Your subscriptions' : `Welcome, ${user.name}`, columns(policyReminder(data.policies) + replacementPanel(data.replacements,'family') + familyAgreementPanels(data) + routinePanel(data.routines,'family') + placePanel(data.visits,data.lastPlace,user) + feedbackPanel(data.feedbackDue) + visitPanel(data.visits,'family',activity) + (activity ? familyActivity(data) : familyOverview(data)),
      (data.requirements.length ? phoneInvitation(user) : '') + (activity ? '' : pushInvitation(user)) + supportPanel(data.support,'family',data.visits) + safetyPanel(data)));
    familyNavigation(main, view);
  }
}

// What this account saves as a Founding 100 member. It comes with the dashboard, which may not have been opened yet.
let saving = {};
async function showSaving() {
  if (saving.user !== user.id) {
    try { saving = {user:user.id, discount:(await api('dashboard')).foundingDiscount}; } catch { return; }
  }
  main.querySelector('.plan-choice')?.insertAdjacentHTML('afterend',memberSaving(saving.discount));
}
function openSubscribe(category, place, times, person, plan) {
  workspace(person ? 'Subscribe with ' + person.name : 'Subscribe',
    subscribeView(category,{place:place?.city || place?.locality ? place : preferredArea(), times, person, plan, phone:user.phone}));
  familyNavigation(main,person ? 'directory' : 'dashboard');
  if (person?.shares_openings) void loadOpenTimes();
  void showSaving();
}
const visitMinutes = form => Number(form.querySelector('[name=plan]:checked')?.dataset.minutes) || 60;
// Reloads when the plan or start date changes: a longer visit fits in fewer places, and nothing is offered before the start.
let openTimesRevision = 0;
async function loadOpenTimes() {
  const form = main.querySelector('form[data-api="requirements"]');
  const target = form?.querySelector('[data-open-times]');
  const id = form?.elements.professional?.value;
  if (!target || !id) return;
  const revision = ++openTimesRevision;
  const from = form.elements.start_on?.value ?? '';
  try {
    const data = await api('directory/openings',{id:Number(id),duration_minutes:visitMinutes(form),from});
    if (revision === openTimesRevision && target.isConnected) target.innerHTML = openTimesList(data,new FormData(form).get('start') || '',from);
  } catch (error) {
    if (revision === openTimesRevision && target.isConnected) target.querySelector('[role=status]').textContent = error.message;
  }
}

// The team changed the plan while the form was open. Shows the plans as they are now, for the family to confirm again.
async function showNewTerms(form) {
  try {
    const {plans} = await api('catalog');
    replacePlans(plans);
    const offered = plans.filter(plan => plan.category === form.elements.category.value);
    const choice = form.querySelector('.plan-choice');
    if (!offered.length || !choice) return;
    choice.outerHTML = planChoice(offered,new FormData(form).get('plan'));
    form.querySelector('[name=plan]:checked')?.focus();
    void loadOpenTimes();
  } catch { /* The message already says what happened. Reloading the page shows the new terms too. */ }
}

// For people who sign in with an email and a password.
const signInPanels = account => `${!account.password_set ? choosePassword(account) : panel('Change password',form('account/password',
      field('Current password','currentPassword','','password','required maxlength="128" autocomplete="current-password"') +
      field('New password','newPassword','','password','required minlength="12" maxlength="128" autocomplete="new-password"') +
      '<small>Use 12–128 characters. Changing your password signs out your other sessions.</small>',
      'Change password','Password changed. Other sessions were signed out.'))}
    ${panel('Email verification',account.email_verified
      ? `<p>${escape(account.email)} is verified.</p>`
      : `<p>Confirm that ${escape(account.email)} is yours. We will send a 6-digit code that expires in 15 minutes.</p>` +
        form('account/email/send-code','','Send code','Code sent. Check your email.') +
        form('account/email/verify',field('6-digit code','code','','text','required inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="one-time-code"'),
          'Verify email','Email verified.'))}`;
async function accountSettings() {
  const account = user;
  const family = account.role === 'family';
  const view = main.firstElementChild;
  const [{ profile }, { sessions }, ways] = await Promise.all([
    family ? api('account/profile') : {profile: {}}, api('account/sessions'), api('account/sign-in')]);
  if (account !== user || view !== main.firstElementChild) return;
  const photo = profile.photo
    ? `<img src="data:image/jpeg;base64,${escape(profile.photo)}" width="80" height="80" alt="Your profile photo">`
    : `<span aria-hidden="true">${escape([...account.name].slice(0,1).join('').toUpperCase())}</span>`;
  const nameField = field('Name','name',account.name,'text','required maxlength="80" autocomplete="name"');
  const profileForm = form('account/profile',
    '<label>Profile photo<input name="photoFile" type="file" accept="image/jpeg,image/png,image/webp"></label>' +
    (profile.photo ? '<label class="check"><input name="removePhoto" type="checkbox"> Remove current photo</label>' : '') +
    nameField + field('Birthday (optional)','birthday',profile.birthday || '', 'date','min="1900-01-01" autocomplete="bday"') +
    field('Preferred language (optional)','language',profile.language || '', 'text','maxlength="60"') +
    `<label>Favorite service (optional)<select name="favorite_service"><option value="">Choose a service</option>
      ${categories.map(item => `<option ${profile.favorite_service === item ? 'selected' : ''}>${escape(item)}</option>`).join('')}</select></label>`,
    'Save profile','Profile saved.');
  const security = `<div class="dashboard-grid account-security">
    ${account.link_only ? panel('Add an email','<p>Your account has no email yet. Add an email and a password to sign in on any device, and to get updates by email.</p>' + form('account/email/add',
      field('Email','email','','email','required maxlength="254" autocomplete="email"') + field('New password','password','','password','required minlength="12" maxlength="128" autocomplete="new-password"') +
      '<small>Use at least 12 characters.</small>','Save','Your email was added. You can sign in with it now.')) : signInPanels(account)}
    ${signInWays(ways,account)}
    ${account.role === 'admin' ? panel('Sign-in code',(account.sign_in_code
        ? '<p>Signing in needs a code from your email, or a recovery code.</p>'
        : `<p>Ask for an emailed code as well as your password when you sign in.${account.email_verified ? '' : ' Verify your email first.'}</p>`) +
      (account.sign_in_code || account.email_verified ? form('account/sign-in-code',`<input type="hidden" name="enabled" value="${account.sign_in_code ? 'false' : 'true'}">` +
        field('Your password','password','','password','required maxlength="128" autocomplete="current-password"'),
        account.sign_in_code ? 'Turn off sign-in code' : 'Turn on sign-in code',account.sign_in_code ? 'Sign-in code turned off.' : 'Sign-in code turned on.') : '')) : ''}
    ${panel('Notifications on this device',pushSettings(account))}
    ${account.link_only ? '' : panel('Update emails', (account.email_notifications
      ? `<p>We email you a copy of each update${account.email_verified ? '' : ' once your email address is verified'}.</p>`
      : '<p>Update emails are off. You will still see updates in GharSahyogi.</p>') +
      form('account/email-notifications', `<input type="hidden" name="enabled" value="${account.email_notifications ? 'false' : 'true'}">`,
        account.email_notifications ? 'Turn off update emails' : 'Turn on update emails',
        account.email_notifications ? 'Update emails turned off.' : 'Update emails turned on.'))}
    ${panel('Signed-in devices',deviceList(sessions) + (sessions.some(item => !item.current)
      ? form('account/revoke-sessions','','Sign out all other devices','Other sessions signed out.') : ''))}
    ${account.role === 'admin' ? '' : panel('Your data','<p>Download a copy of what we hold about you: your details, subscriptions, visits, messages and updates.</p><button type="button" class="btn btn-secondary" data-action="export-data">Download my data</button>')}
    ${account.role === 'admin' ? '' : panel('Delete account',
      `<p>This signs you out everywhere and removes your sign-in, contact details${family ? ', profile and photo' : ' and profile details'}. 
      ${family ? 'Plans being set up are cancelled' : 'Open introductions are withdrawn'}. Open visit offers and upcoming visits are cancelled. Past subscription and visit records stay without your name. Agreements end today. Receipts keep the name they were issued to, and safety reports are kept. This cannot be undone.</p>` +
      form('account/delete',
        (account.link_only || !account.password_set ? '' : field('Your password','password','','password','required maxlength="128" autocomplete="current-password"')) +
        field('Type DELETE to confirm','confirm','','text','required pattern="DELETE" autocomplete="off"'),
        'Delete my account','Your account was deleted.'))}
  </div>`;
  const banner = `<div class="account-profile-banner"><div class="account-avatar">${photo}</div>
      <div><h2>${own(account.name)}</h2><p>${escape(account.email)}</p></div></div>`;
  workspace(family ? 'Your profile' : 'Account settings', family
    ? `${banner}
      <div class="settings">${panel('Personal details','<p class="muted">Your photo, birthday and preferences are private to your account.</p>' + profileForm)}
        ${phonePanel(account)}
        ${panel('Your care area','<p>Set the area you use to browse professionals and subscribe.</p><button type="button" class="btn btn-secondary" data-request-area>Set your area</button>')}</div>
      <details class="account-security-details"><summary>Sign-in and security</summary>${security}</details>`
    : `${banner}<div class="settings">${panel('Your name',form('account/name',nameField,'Save name','Name updated.'))}${account.role === 'admin' ? '' : phonePanel(account)}</div>${security}`);
  const choose = main.querySelector('[data-choose-password]');
  if (choose) choose.onclick = () => { auth(null); recoverPassword(document.querySelector('#auth-dialog'),account.email); };
  if (family) familyNavigation(main,'account');
}

const when = time => time ? new Intl.DateTimeFormat('en-IN', {dateStyle:'medium', timeStyle:'short'}).format(time) : 'Not recorded';
function deviceList(sessions) {
  return `<ul class="device-list">${sessions.map(item => `<li class="row">
    <div><strong>${escape(item.device || 'Earlier sign-in')}</strong>${item.client === 'mobile' ? ' (app)' : ''}
      ${item.current ? '<span class="status" data-status="connected">This device</span>' : ''}
      <p class="muted">Signed in ${escape(when(item.created_at))}. Last active ${escape(when(item.last_seen_at))}. Expires ${escape(when(item.expires))}.</p></div>
    ${item.current ? '' : `<button type="button" class="btn btn-ghost" data-api="account/sessions/revoke" data-id="${escape(item.id)}"
      aria-label="Sign out ${escape(item.device || 'earlier sign-in')}">Sign out</button>`}
  </li>`).join('')}</ul>`;
}

async function profilePhoto(file) {
  if (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 8 * 1024 * 1024) {
    throw new Error('Choose a JPG, PNG or WebP photo under 8 MB.');
  }
  let image;
  try { image = await createImageBitmap(file); }
  catch { throw new Error('This photo could not be opened. Try another image.'); }
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 160;
  const context = canvas.getContext('2d');
  const side = Math.min(image.width, image.height);
  context.fillStyle = '#fff';
  context.fillRect(0,0,160,160);
  context.drawImage(image,(image.width-side)/2,(image.height-side)/2,side,side,0,0,160,160);
  image.close();
  let photo = canvas.toDataURL('image/jpeg',0.75).split(',')[1];
  if (photo.length > 13200) photo = canvas.toDataURL('image/jpeg',0.42).split(',')[1];
  if (photo.length > 13200) throw new Error('Choose a less detailed photo.');
  return photo;
}

async function directory(reset = true) {
  if (reset) {
    directoryOffset = 0;
    directoryQuery = {category:'',...preferredArea()};
    workspace('Browse professionals',`<div class="directory-layout"><form data-directory-form class="directory-search-panel">
      <fieldset class="directory-service-chips"><legend>Choose a service</legend>
        ${['', ...services.map(service => service.name)].map(name => `<label>
          <input type="radio" name="category" value="${escape(name)}" ${name ? '' : 'checked'}>
          <span>${escape(name || 'All services')}</span></label>`).join('')}
      </fieldset>
      <div class="directory-filters">
        ${areaFields(directoryQuery,{required:false})}
        <small>Choose a city to see everyone there, or add a locality to see professionals who serve it.</small>
        <div class="actions"><button class="btn btn-primary">Find professionals</button><button type="button" class="btn btn-ghost" data-action="directory-clear">Clear filters</button></div>
      </div>
      <details class="directory-days"><summary>Only people free on certain days</summary>
        <div class="day-picks" role="group" aria-label="Days">${weekdays.map(([id,label]) => `<label class="pick"><input type="checkbox" name="days" value="${id}" data-multi><span>${label}</span></label>`).join('')}</div>
        <div class="time-picks" role="group" aria-label="Times of day">${dayParts.map(([id,label]) => { const [name,hours] = label.split(' ('); return `<label class="pick"><input type="checkbox" name="periods" value="${id}" data-multi><span>${name}<small>${hours.slice(0,-1)}</small></span></label>`; }).join('')}</div>
        <small>Shows people who are usually free on at least one of these days, at one of these times. People who haven’t said are included.</small></details>
      </form>
      <div class="directory-results"><p role="status" data-directory-count></p>
      <p class="muted">Profiles are shared with consent and approved by our team after checks on their ID, address, references and police verification. Meet in person before work begins.</p><div class="directory-grid" data-directory-results></div>
      <div class="actions directory-pagination"><button class="btn btn-secondary" data-action="directory-prev" hidden>Previous</button><button class="btn btn-secondary" data-action="directory-next" hidden>Next</button></div></div></div>`);
    familyNavigation(main,'directory');
  }
  const results = main.querySelector('[data-directory-results]');
  if (!results) return;
  const count = main.querySelector('[data-directory-count]');
  const previous = main.querySelector('[data-action="directory-prev"]');
  const next = main.querySelector('[data-action="directory-next"]');
  const revision = ++directoryRevision;
  count.textContent = 'Finding profiles…';
  // The last results stay, dimmed, until the new ones arrive, so the page doesn't jump.
  results.setAttribute('aria-busy','true');
  previous.hidden = next.hidden = true;
  try {
    const data = await api('directory/search',{...directoryQuery,offset:directoryOffset});
    if (!results.isConnected || revision !== directoryRevision) return;
    count.textContent = data.total ? `Showing ${directoryOffset + 1}–${directoryOffset + data.professionals.length} of ${data.total} profiles` : 'No profiles match these filters.';
    directoryPeople = data.professionals;
    results.innerHTML = data.professionals.map(p => `<article class="directory-card">
      <div class="directory-person"><div><h2>${own(p.name)}</h2><p class="muted">${escape(p.category)}</p></div>
        <p>${own(p.skills)}</p>
        ${usualWeek(p)}${p.shares_openings ? '<p>Shares open times you can pick from.</p>' : ''}
        <button class="btn btn-secondary" data-action="choose-professional" data-id="${p.id}">Choose ${escape(p.name)}</button></div>
      <div class="directory-about">${facts([['Experience', `${p.experience} years`], ['Serves', area({...p,locality:p.localities.join(', ') || p.locality})], ['Availability notes', own(p.availability), 'long']])}
        ${checksDone(p.checks)}</div>
      </article>`).join('') || `<div class="directory-empty"><p>Try another area, or choose a plan and our team will look for you.</p>
      <button class="btn btn-secondary" data-action="subscribe" data-category="${escape(directoryQuery.category)}" data-city="${escape(directoryQuery.city)}" data-locality="${escape(directoryQuery.locality)}">Choose a plan</button></div>`;
    previous.hidden = directoryOffset === 0;
    next.hidden = !data.hasMore;
  } catch (error) {
    if (results.isConnected && revision === directoryRevision) {
      count.textContent = error.message;
      results.innerHTML = '<button class="btn btn-secondary" data-action="directory-retry">Retry search</button>';
    }
  } finally {
    if (revision === directoryRevision) results.removeAttribute('aria-busy');
  }
}
function applyDirectoryFilters(formElement) {
  directoryQuery = formBody(formElement);
  directoryOffset = 0;
  return directory(false);
}

document.addEventListener('input', event => {
  if (event.target.matches('[data-catalogue-search] input')) {
    search.value = event.target.value;
    filterCatalogue();
    return;
  }
  const group = event.target.dataset.queueSearch;
  if (!group) return;
  operations.search[group] = event.target.value;
  operations.offsets[group] = 0;
  clearTimeout(queueSearchTimer);
  queueSearchTimer = setTimeout(loadQueue, 300);
});
// Suggest localities already served in the chosen city so families and professionals spell them alike.
async function suggestLocalities(formElement) {
  const list = formElement?.querySelector('[data-locality-options]');
  const city = formElement?.elements.city?.value;
  if (!list || !user) return;
  if (!city) { list.replaceChildren(); return; }
  if (!localityOptions.has(city)) localityOptions.set(city, api('localities',{city}).then(data => data.localities, () => []));
  const names = await localityOptions.get(city);
  if (formElement.elements.city.value !== city) return;
  list.replaceChildren(...names.map(name => Object.assign(document.createElement('option'), {value:name})));
  const field = formElement.querySelector('[data-suggest]');
  if (field) suggest(field); // The names have arrived while someone waits in the field.
}
document.addEventListener('focusin', event => {
  if (event.target.matches('[name="locality"], [name="localities"]')) void suggestLocalities(event.target.form);
});
document.addEventListener('change', event => {
  // Once what was missing is chosen, the message about it goes.
  const planner = event.target.closest('[data-planner]');
  if (planner && plannerProblem && describePlan(readPlan(planner)) !== plannerProblem) {
    plannerProblem = '';
    notice.hidden = true;
  }
  if (event.target.matches('[data-directory-form] [name="category"], [data-directory-form] [name="city"], [data-directory-form] [data-multi]')) void applyDirectoryFilters(event.target.form);
  if (event.target.matches('[data-city-select]')) void suggestLocalities(event.target.form);
  if (event.target.matches('form[data-api="requirements"] :is([name="plan"], [name="start_on"])')) void loadOpenTimes();
});
document.addEventListener('click', async event => {
  const section = event.target.closest('[data-operations-section]');
  if (section) {
    operations.section = section.dataset.operationsSection;
    if (section.dataset.operationFilter) {
      operations.filters[operations.section] = section.dataset.operationFilter;
      operations.search[operations.section] = '';
      operations.offsets[operations.section] = 0;
      const input = main.querySelector(`[data-queue-search="${operations.section}"]`);
      if (input) input.value = '';
    }
    updateOperations(main,operations);
    void loadQueue();
    if (section.dataset.operationFilter) {
      const heading = main.querySelector(`[data-operations-panel="${operations.section}"] h2`);
      heading.tabIndex = -1;
      heading.focus();
    }
    return;
  }
  const filter = event.target.closest('[data-queue-filter]');
  if (filter) {
    operations.filters[filter.dataset.queueFilter] = filter.dataset.value;
    operations.offsets[filter.dataset.queueFilter] = 0;
    updateOperations(main,operations);
    void loadQueue();
    return;
  }
  // Filters and older pages inside a business section.
  const view = event.target.closest('[data-business-filter],[data-business-before]');
  if (view) {
    const {businessFilter, businessBefore} = view.dataset;
    operations.business[operations.section] = businessFilter ? {filter:businessFilter} : {...operations.business[operations.section],before:Number(businessBefore)};
    await loadQueue();
    main.querySelector(`[data-operations-panel="${operations.section}"] h2`)?.scrollIntoView({block:'center'});
    return;
  }
  const plan = event.target.closest('[data-fill-plan]');
  if (plan) {
    const chosen = JSON.parse(plan.dataset.fillPlan);
    const fields = plan.closest('details').querySelector('form').elements;
    const values = {plan:chosen.id,title:chosen.name,price:chosen.price_paise / 100,period:chosen.period,months:chosen.months,visits:chosen.visits,visit_minutes:chosen.visit_minutes,notice_days:chosen.notice_days,includes:chosen.includes};
    for (const [name, value] of Object.entries(values)) fields[name].value = value ?? '';
    fields.title.focus();
    return;
  }
  const pager = event.target.closest('[data-queue-page]');
  if (pager) {
    const name = operations.section;
    const step = (pager.dataset.queuePage === 'next' ? 1 : -1) * (operations.pageSize ?? 20);
    operations.offsets[name] = Math.max(0, (operations.offsets[name] ?? 0) + step);
    await loadQueue();
    const heading = main.querySelector(`[data-operations-panel="${name}"] h2`);
    if (heading) { heading.tabIndex = -1; heading.focus(); }
    return;
  }
  if (event.target.closest('[data-request-area], [data-choose-area]')) {
    document.querySelector('#choose-location').click();
    return;
  }
  const resetCoupon = event.target.closest('[data-admin-reset-coupon]');
  if (resetCoupon) {
    if (resetCoupon.dataset.confirm && !window.confirm(resetCoupon.dataset.confirm)) return;
    resetCoupon.disabled = true;
    try {
      const result = await api('admin/founding/reset-coupon',{id:Number(resetCoupon.dataset.adminResetCoupon)});
      await dashboard();
      notify(`Coupon reset to ${result.invite_coupon}.`,'success');
    } catch (error) { notify(error.message,'error'); }
    finally { resetCoupon.disabled = false; }
    return;
  }
  const button = event.target.closest('button[data-action],button[data-api]');
  if (!button) return;
  if (button.dataset.confirm && !window.confirm(say(button.dataset.confirm))) return;
  if (nav.contains(button)) {
    const menu = document.querySelector('#toggle-menu');
    if (nav.hasAttribute('data-open')) menu.focus();
    nav.removeAttribute('data-open');
    menu.setAttribute('aria-expanded','false');
  }
  button.disabled = true;
  try {
    const {action: intent, category, city, locality, plan, api: path, id, status, approved} = button.dataset;
    const wantsPlan = intent === 'subscribe';
    if (intent === 'visit-safety') {
      const target = main.querySelector('[data-safety-panel]');
      const editor = target.querySelector('form[data-api="safety/report"]');
      editor.closest('details').open = true;
      if ([...editor.elements.visit?.options ?? []].some(option => option.value === id)) editor.elements.visit.value = id;
      target.scrollIntoView({behavior:glide()});
      editor.elements.kind.focus();
    } else if(intent === 'visit-support') {
      const target=main.querySelector('[data-support-panel]');
      const editor=target.querySelector('form[data-api="support/create"]');
      editor.closest('details').open=true;editor.elements.visit.value=id;editor.elements.kind.value='visit';
      target.scrollIntoView({behavior:glide()});editor.elements.message.focus();
    } else if(path === 'support/filter'  || path === 'support/older') {
      const data=await api('support/list',{filter:button.dataset.filter,...(path==='support/older'?{before:Number(button.dataset.before)}:{})});
      const target=button.closest('[data-support-panel]');
      const cases=target.querySelector('[data-support-cases]');
      if(path==='support/filter') {
        cases.innerHTML=supportCases(data,user.role);
        for(const choice of target.querySelectorAll('[data-api="support/filter"]'))choice.setAttribute('aria-pressed',String(choice===button));
      } else cases.insertAdjacentHTML('beforeend',supportCases(data,user.role));
      target.querySelector('[data-support-more]').innerHTML=supportMore(data);
    } else if(path === 'replacements/candidates') {
      const result=await api(path,{id});
      const container=button.closest('[data-replacement]');
      container.querySelector('[data-candidates]')?.remove();
      container.insertAdjacentHTML('beforeend',`<div data-candidates>${replacementCandidates(id,result.candidates)}</div>`);
    } else if(path?.startsWith('replacements/')) {
      await api(path,{id,decision:button.dataset.decision});
      await dashboard();notify('Replacement request updated.','success');
    } else if (intent === 'time-off-reset') {
      await dashboard();
      main.querySelector('[data-time-off-editor] input')?.focus();
    } else if (path === 'time-off/withdraw') {
      await api(path,{id});
      await dashboard();
      notify('Time off withdrawn.','success');
    } else if (intent === 'older-updates') {
      const data = await api('notifications', undefined, {query:{before:button.dataset.before}});
      if (!button.isConnected) return;
      const list = main.querySelector('.notification-list');
      const previous = list.lastElementChild;
      list.insertAdjacentHTML('beforeend', updateRows(data.notifications, user));
      showUnread(data.unread);
      if (data.nextBefore) button.dataset.before = data.nextBefore;
      else button.remove();
      previous.nextElementSibling?.querySelector('button')?.focus();
    } else if (intent === 'read-update') {
      const {unread} = await api('notifications/read', {id:Number(id)});
      showUnread(unread);
      if (!button.isConnected) return;
      const row = button.closest('li');
      row.removeAttribute('data-unread');
      row.querySelector('.status')?.remove();
      button.previousElementSibling.focus({preventScroll:true});
      button.remove();
      if (!unread) main.querySelector('form[data-api="notifications/read"]')?.remove();
      notify('Update marked as read.', 'success');
    } else if (intent === 'matching-more') {
      const target = button.closest('[data-matches]');
      const data = await api('admin/matches',{id:Number(id),offset:Number(button.dataset.offset)});
      if (button.isConnected) {
        target.innerHTML = matching(data);
        target.querySelector('select,button')?.focus();
      }
    } else if (path === 'account/sessions/revoke') {
      await api(path,{id});
      await accountSettings();
      notify('That device was signed out.','success');
    } else if (path?.startsWith('visits/')) {
      const {weeks, ids, replace, extra} = button.dataset;
      await api(path,{id,status,replace,
        ...(weeks ? {weeks:Number(weeks)} : {}), ...(extra ? {extra:true} : {}),
        ...(ids ? {scope:'remaining',ids:ids.split(',').map(Number)} : {})});
      await dashboard(main.querySelector('.family-activity') ? 'family-activity' : 'dashboard');
      notify(path === 'visits/request-reschedule' ? 'New time requested. Your current visit stays booked.' : 'Visit schedule updated.','success');
    } else if (path === 'admin/check') {
      await api(path,{id,kind:button.dataset.kind,outcome:'problem'});
      await showProfessional(id);
      notify('Problem recorded. Approval has been removed.','success');
    } else if (path) {
      await api(path,{id,status,approved:approved === 'true'});
      await dashboard(main.querySelector('.family-activity') ? 'family-activity' : 'dashboard');
      notify(path === 'requirements/cancel' ? 'Cancelled. You owe nothing.' : 'Decision saved.','success');
    } else if (intent === 'receipt') {
      const {receipt} = await api('payments/receipt',{id:Number(id)});
      workspace(receipt.kind === 'refund' ? 'Refund receipt' : 'Payment receipt',receiptView(receipt));
      document.body.classList.toggle('customer-mode',user.role === 'family');
    } else if (intent === 'older-requests') {
      const {requirements, olderRequests} = await api('requests/older',{before:Number(button.dataset.before)});
      main.querySelector('[data-older-requests]').insertAdjacentHTML('beforeend',requestCards(requirements));
      button.outerHTML = olderRequests ? olderRequestsButton(olderRequests) : '';
    } else if (intent === 'export-data') {
      const data = await api('account/export');
      download(`gharsahyogi-my-data-${data.exported_at.slice(0,10)}.json`,JSON.stringify(data,null,2),'application/json');
      notify('Your data was downloaded.','success');
    } else if (intent === 'pay-upi') {
      await payByUpi(id);
    } else if (intent === 'print') {
      window.print();
    } else if (intent === 'push-on') {
      const label = button.textContent;
      button.textContent = 'Turning on…';
      try { await turnOn(api,user); } finally { button.textContent = label; }
      if (button.closest('.push-invitation')) button.closest('.push-invitation').remove(); else await accountSettings();
      notify('Notifications are on for this device.','success');
    } else if (intent === 'push-off') {
      await turnOff(api);
      await accountSettings();
      notify('Notifications are off for this device.','success');
    } else if (intent === 'push-test') {
      await testPush(api);
      notify('Sent. It should appear in a few seconds.','success');
    } else if (intent === 'push-later') {
      notNow(user);
      button.closest('.push-invitation').remove();
      notify('You can turn them on later in Account.','info');
    } else if (intent === 'logout') {
      await api('logout',{});
      await forgetDevice();
      location.assign('/');
    } else if (intent === 'founding-admin' && user?.role === 'admin') await foundingAdmin(workspace);
    else if (['activity-latest','activity-older'].includes(intent) && user?.role === 'admin') {
      const target = main.querySelector('[data-activity-page]');
      const data = await api('admin/activity', intent === 'activity-older' ? {before:Number(button.dataset.before)} : {});
      if (target?.isConnected) {
        target.outerHTML = activityPage(data);
        main.querySelector('[data-activity-page]')?.focus();
      }
    }
    else if (intent === 'refresh-dashboard' && user?.role === 'admin') { await dashboard(); notify('Dashboard refreshed.','success'); }
    else if (intent === 'choose-professional' && user?.role === 'family') {
      const person = directoryPeople.find(item => item.id === Number(id));
      // The family's own locality is left for them to fill in: the professional may serve several.
      if (person) openSubscribe(person.category,{city:person.city,locality:directoryQuery.locality},undefined,person);
    } else if (intent === 'any-professional') {
      const editor = button.closest('.request-editor');
      editor.querySelector('[name="professional"]').remove();
      editor.querySelector('[data-open-times]')?.remove();
      editor.querySelector('.error').hidden = true;
      button.closest('[data-requested-person]').outerHTML = nextNote;
      const heading = main.querySelector('h1');
      heading.textContent = 'Subscribe';
      heading.focus();
      notify('Our team will choose who to ask.','info');
    }
    else if (wantsPlan && !category) location.assign('/plans');
    else if (wantsPlan && user?.role === 'family') openSubscribe(category,{city,locality},undefined,undefined,plan);
    else if (wantsPlan && user) notify('Sign in with a family account to subscribe.','info');
    else if (intent === 'professional' && user && user.role !== 'professional') notify('Sign out to create a professional account.','info');
    else if (intent === 'account' && user) await accountSettings();
    else if (intent === 'notifications' && user) await notificationsView();
    else if (intent === 'family-activity' && user?.role === 'family') await dashboard('family-activity');
    else if (intent === 'directory' && user?.role === 'family') await directory();
    else if (intent === 'directory-clear') {
      const filters = main.querySelector('[data-directory-form]');
      filters.elements.category.value = '';
      filters.elements.city.value = '';
      filters.elements.locality.value = '';
      for (const pick of filters.querySelectorAll('[data-multi]')) pick.checked = false;
      await applyDirectoryFilters(filters);
    } else if (intent === 'directory-retry') await directory(false);
    else if (['directory-next','directory-prev'].includes(intent)) {
      directoryOffset = Math.max(0,directoryOffset + (intent === 'directory-next' ? 12 : -12));
      await directory(false);
      const results = main.querySelector('[data-directory-count]');
      results.tabIndex = -1;
      results.focus();
    } else if (user) await dashboard(main.querySelector('.family-activity') ? 'family-activity' : 'dashboard');
    else {
      afterAuth = wantsPlan ? {category,place:{city,locality},plan} : undefined;
      auth(intent === 'login' ? null : intent === 'professional' ? 'professional' : 'family');
    }
  } catch (error) { notify(error.message,'error'); }
  finally { button.disabled = false; }
});

const savedOnce = ['requirements','payments/tell','admin/payments/record','admin/payouts/record'];
document.addEventListener('submit',async event => {
  const element = event.target;
  if (element.matches('[data-directory-form]')) {
    event.preventDefault();
    await applyDirectoryFilters(element);
    return;
  }
  // Looks something up in a business section without changing anything.
  if (element.matches('[data-visit-lookup],[data-month-lookup],[data-people-lookup]')) {
    event.preventDefault();
    operations.business[operations.section] = element.matches('[data-people-lookup]') ? {search:element.elements.search.value} : element.matches('[data-visit-lookup]') ? {visit:Number(element.elements.visit.value)} : {month:element.elements.month.value};
    await loadQueue();
    return;
  }
  if (element.matches('[data-planner]')) {
    event.preventDefault();
    const plan = readPlan(element);
    if (!planComplete(plan)) { notify(describePlan(plan),'error'); plannerProblem = describePlan(plan); return; }
    if (user?.role === 'family') openSubscribe(plan.category,undefined,plan,undefined,plan.plan);
    else if (user) notify('Sign in with a family account to subscribe.','info');
    else {
      afterAuth = {category:plan.category,times:plan,plan:plan.plan};
      auth('family');
    }
    return;
  }
  if (element.matches('[data-connect]')) {
    event.preventDefault();
    const problem = element.querySelector('.error');
    problem.hidden = true;
    try { await leaveToSignIn(element.querySelector('button'),{provider:element.dataset.connect,connect:true,...formBody(element)}); }
    catch (failure) { problem.textContent = failure.message; problem.hidden = false; }
    return;
  }
  if (!element.matches('form[data-api]')) return;
  event.preventDefault();
  if (element.dataset.ask && !(await ask(element.dataset.ask,element.querySelector('button[type="submit"]').textContent) && element.isConnected)) return;
  if (element.dataset.confirm && !window.confirm(say(element.dataset.confirm))) return;
  const submit = element.querySelector('button[type="submit"]');
  const error = element.querySelector('.error');
  const body = formBody(element);
  submit.disabled = true;
  error.hidden = true;
  try {
    const path = element.dataset.api;
    // The same number goes with every try, so what was already saved is not saved twice (src/attempts.mjs).
    if (savedOnce.includes(path)) body.attempt = element.dataset.attempt ??= crypto.randomUUID();
    if (element.dataset.again) { body.again = true; delete element.dataset.again; }
    if (['account/email-notifications','account/sign-in-code','profile/openings','profile/phone'].includes(path)) body.enabled = body.enabled === 'true';
    if (path === 'account/profile') {
      const { photoFile, removePhoto } = body;
      delete body.photoFile;
      delete body.removePhoto;
      if (photoFile?.size) body.photo = await profilePhoto(photoFile);
      else if (removePhoto) body.photo = '';
    }
    if (path === 'time-off/preview') {
      const result = await api(path,body);
      if (!element.isConnected) return;
      const editor = element.closest('[data-time-off-editor]');
      editor.innerHTML = timeOffPreview(result,body);
      const heading = editor.querySelector('h3');
      heading.tabIndex = -1;
      heading.focus();
      return;
    }
    if (path === 'time-off/save') {
      body.confirmed = JSON.parse(body.confirmed);
      body.offered = JSON.parse(body.offered);
    }
    if (path === 'admin/copies/make') {
      const copy = await downloadCopy(body);
      download(`gharsahyogi-${new Date().toISOString().slice(0,10)}.gsbackup`,copy,'application/octet-stream');
      await loadQueue();
      notify(element.dataset.message,'success');
      return;
    }
    if (path === 'admin/copies/return') {
      const target = element.parentElement.querySelector('[data-copy-result]');
      target.innerHTML = '';
      target.innerHTML = copyResult(await returnCopy(body));
      element.reset();
      notify(element.dataset.message,'success');
      return;
    }
    // An open time needs to know how long the visit is, which the plan decides.
    if (path === 'requirements') body.plan_revision = element.querySelector('[name=plan]:checked')?.dataset.revision ?? '';
    if (path === 'requirements' && body.start) body.duration_minutes = visitMinutes(element);
    const result = await api(path,body);
    if (result.statement) {
      const target = (element.closest('details') ?? element.parentElement).querySelector('[data-statement]');
      target.innerHTML = statementView(result.statement);
      return;
    }
    if (result.filename) { download(result.filename,result.content,'text/csv'); notify(element.dataset.message,'success'); return; }
    if (path === 'contact/send') {
      element.insertAdjacentHTML('afterend',contactSent);
      const sent = element.nextElementSibling;
      element.remove();
      sent.focus();
      return;
    }
    if (path === 'phone/code') { signInStep(document.querySelector('#auth-dialog'),codeStep(body.phone,body.role),'[name="code"]'); notify(element.dataset.message,'success'); return; }
    if (result.finish) { signInStep(document.querySelector('#auth-dialog'),finishStep(await api('sign-in/pending',{}),policies),'[name="name"]'); return; }
    if (path === 'account/phone/send-code') { notify(element.dataset.message,'success'); element.parentElement.querySelector('[data-api="account/phone/confirm"] [name="code"]').focus(); return; }
    if (result.codeRequired) { signInCode(document.querySelector('#auth-dialog'),result); return; }
    if (path === 'team/join') { auth(null,document.querySelector('#auth-dialog')); notify(element.dataset.message,'success'); return; }
    if (user?.role === 'admin' && businessSections[operations.section] && element.closest('.business-section')) {
      await loadQueue();
      if (result.link && result.name) showOnce('Send this message',`Paste it into WhatsApp or a text to ${result.name}. The link works once, and you won’t see it again.`,[linkMessage(result)]);
      else if (result.link) showOnce('Invitation link',`Send this link to ${body.email}. It works once and expires after ${result.hours} hours. You won’t see it again.`,[result.link]);
      notify(element.dataset.message,'success');
      return;
    }
    if (path === 'admin/check') { await showProfessional(body.id); notify(element.dataset.message,'success'); return; }
    if (path.startsWith('password/')) {
      const dialog = document.querySelector('#auth-dialog');
      if (path === 'password/forgot') recoverPassword(dialog,body.email,true);
      else auth(null,dialog);
      notify(element.dataset.message,'success');
      return;
    }
    const signedIn = ['login','login/code','register','people/join','people/sign-in','phone/sign-in','sign-in/finish'].includes(path);
    if (signedIn || ['account/name','account/profile','account/email/verify','account/email-notifications','account/sign-in-code','account/phone','account/email/add'].includes(path) || body.phone) await refresh();
    if (signedIn && user.role === 'family') {
      const back = sessionStorage.getItem('foundingReturn');
      sessionStorage.removeItem('foundingReturn');
      if (back?.startsWith('/founding-100#') || back === '/founding-100') { location.assign(back); return; }
    }
    if (path === 'account/delete') { location.assign('/'); return; }
    if (path === 'notifications/read') { await notificationsView(); notify(element.dataset.message,'success'); return; }
    // Saved from the dashboard as well as the account page.
    if (path === 'account/phone' && element.closest('.panel') && !main.querySelector('.account-security')) await dashboard(main.querySelector('.family-activity') ? 'family-activity' : 'dashboard');
    else if (path.startsWith('account/')) {
      await accountSettings();
      if (result.recoveryCodes) showOnce('Your recovery codes','Each code signs you in once if you can’t get an email. Keep them somewhere safe. You won’t see them again.',result.recoveryCodes);
    }
    else {
      const request = signedIn && user.role === 'family' ? afterAuth : undefined;
      const dialog = document.querySelector('#auth-dialog');
      dialog?.close();
      document.querySelector('#pay-dialog')?.close();
      if (signedIn && dialog?.dataset.destination === 'updates') await notificationsView();
      else if (request) openSubscribe(request.category,request.place,request.times,undefined,request.plan);
      else if (signedIn && user.role === 'family') {
        if (location.pathname !== '/' || location.hash) {
          location.assign('/');
          return;
        }
        promptForLocation();
      } else await dashboard(path === 'requirements' ? 'family-activity' : 'dashboard');
    }
    if(path.startsWith('support/')) {
      main.querySelector('[data-operations-section="Support"]')?.click();
      main.querySelector('[data-support-panel]')?.scrollIntoView({behavior:glide()});
    }
    notify(element.dataset.message,'success');
  } catch (failure) {
    if (error.isConnected) {
      // Without an answer nobody knows whether it was saved. Sending it again is safe.
      const unsure = savedOnce.includes(element.dataset.api) && (!failure.status || failure.status >= 500);
      error.textContent = unsure ? 'We didn’t get an answer, so we can’t tell if this was saved. Try again: it won’t be saved twice.' : failure.message;
      error.hidden = false;
      if (failure.like) error.insertAdjacentHTML('beforeend',earlierPayment(failure.like));
      if (failure.code === 'repeat') error.append(Object.assign(document.createElement('button'),{type:'button',className:'btn btn-secondary',textContent:'Yes, add a second one',
        onclick:() => { element.dataset.again = 'true'; element.requestSubmit(submit); }}));
      if (failure.code === 'plan_changed') await showNewTerms(element);
      if (failure.code === 'not_open') error.append(Object.assign(document.createElement('button'),{type:'button',className:'btn btn-secondary',textContent:'Join the waiting list',
        onclick:async () => {
          const {category:service,city,locality} = formBody(element);
          try { await api('waiting-list/join',{category:service,city,locality}); await dashboard(); notify('You’re on the waiting list. We’ll tell you here when we open.','success'); }
          catch (problem) { notify(problem.message,'error'); }
        }}));
    } else notify(failure.message,'error');
  } finally { submit.disabled = false; }
});

function hashView() {
  if (location.pathname === '/' && /^#team=[a-f0-9]{64}$/.test(location.hash)) {
    const token = location.hash.slice(6);
    history.replaceState(history.state, '', location.pathname);
    if (user) notify('Sign out first, then open the invitation link again.','info');
    else joinTeam(token);
    return true;
  }
  if (location.pathname === '/' && /^#join=[a-f0-9]{64}$/.test(location.hash)) {
    const token = location.hash.slice(6);
    history.replaceState(history.state, '', location.pathname);
    if (user) notify('Sign out first, then open the link again.','info');
    else void openLink(token).catch(error => notify(error.message,'error'));
    return true;
  }
  if (location.pathname === '/' && /^#sign-in=[a-z]+$/.test(location.hash)) {
    const outcome = location.hash.slice(9);
    history.replaceState(history.state, '', location.pathname);
    void backFromSignIn(outcome).catch(error => notify(error.message,'error'));
    return true;
  }
  if (location.pathname === '/' && location.hash === '#updates') {
    // Consume the email link once so later navigation and sign-ins stay independent.
    history.replaceState(history.state, '', location.pathname + location.search);
    if (user) void notificationsView().catch(error => notify(error.message,'error'));
    else {
      auth(null);
      document.querySelector('#auth-dialog').dataset.destination = 'updates';
    }
    return true;
  }
  if (location.pathname === '/' && location.hash === '#dashboard' && user) {
    void dashboard().catch(error => notify(error.message,'error'));
    return true;
  }
  if (location.hash.startsWith('#service/')) {
    const service = services.find(item => item.id === location.hash.slice(9));
    if (service) render(servicePage(service,siteData()));
    return true;
  }
  if (location.hash === '#founding-signin' && !user) { auth(null); return true; }
  if (['#services','#how-it-works','#testimonials',''].includes(location.hash) && location.pathname === '/') {
    render(landing,false);
    filterCatalogue();
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  }
  return false;
}
window.addEventListener('hashchange',hashView);
const promptForLocation = setupLocation(api, () => {
  updateRequestArea();
  const directoryForm = main.querySelector('[data-directory-form]');
  if (directoryForm) {
    Object.assign(directoryForm.elements.city, {value:preferredArea().city});
    directoryForm.elements.locality.value = preferredArea().locality;
    void applyDirectoryFilters(directoryForm);
  }
  const field = main.querySelector('#customer-request [name="locality"]');
  if (field && field.value === field.defaultValue) {
    field.defaultValue = field.value = preferredArea().locality;
    field.form.elements.city.value = preferredArea().city;
  }
});
for (const id of ['toggle-menu','toggle-search']) {
  const toggle = document.getElementById(id);
  const target = document.getElementById(toggle.getAttribute('aria-controls'));
  toggle.onclick = () => {
    const open = target.toggleAttribute('data-open');
    toggle.setAttribute('aria-expanded',String(open));
    const other = document.getElementById(id === 'toggle-menu' ? 'toggle-search' : 'toggle-menu');
    document.getElementById(other.getAttribute('aria-controls')).removeAttribute('data-open');
    other.setAttribute('aria-expanded','false');
    if (open && id === 'toggle-search') search.focus();
  };
}
search.value = new URLSearchParams(location.search).get('q') || '';
const catalogueInput = main.querySelector('[data-catalogue-search] input');
if (catalogueInput) catalogueInput.value = search.value;
filterCatalogue();
updateServiceIsland();
updateRequestArea();
try {
  await refresh();
  // Opened before we knew which ways to sign in are set up. Left alone once someone starts typing.
  const early = document.querySelector('#auth-dialog');
  if (early && !user && early.querySelector('.auth-tabs') && ![...early.querySelectorAll('input:not([type=hidden]):not([type=checkbox])')].some(input => input.value)) auth(early.dataset.asking === 'sign-in' ? null : early.dataset.asking);
  if (location.hash) hashView();
  else if (user && user.role !== 'family' && location.pathname === '/') await dashboard();
} catch (error) { notify(error.message,'error'); }


let refreshingFounding = false;
setInterval(async () => {
  const panel = main.querySelector('[data-operations-panel="Founding 100"]');
  if (!panel || document.hidden || refreshingFounding || panel.contains(document.activeElement)) return;
  refreshingFounding = true;
  try {
    const summary = await api('admin/founding/summary', {});
    if (!panel.isConnected || panel.contains(document.activeElement)) return;
    const heading = panel.querySelector('h2');
    if (heading) {
      while (heading.nextSibling) heading.nextSibling.remove();
      heading.insertAdjacentHTML('afterend', foundingFeed(summary));
    }
    const count = main.querySelector('[data-operations-section="Founding 100"] strong');
    if (count) count.textContent = summary.counts.enrolled;
  } catch {
    // A background failure leaves the last successful snapshot in place.
  } finally {
    refreshingFounding = false;
  }
}, 5000);
