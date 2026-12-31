import { scene } from './scenes.js';
import { createApiClient } from './api-client.js';
import { escape, facts, own, policyConsent, privacyLink } from './components.js';
import { setupLanguage, startLanguage } from './language.js';

const api = createApiClient();
const main = document.querySelector('#campaign');
const invitation = new URLSearchParams(location.hash.slice(1)).get('invite');
const titles = ['Invitation', 'Register', 'Benefits', 'What happens next'];
let invitationBenefits = [];
let policies = [];

function benefitsScreen() {
  const items = member?.benefits || invitationBenefits;
  return ['confirmed', 'proposed'].map(status => {
    const group = items.filter(item => item.status === status);
    if (!group.length) return '';
    return `<section class="benefit-group" data-benefits="${status}">
      <div><h2>${status === 'confirmed' ? 'Confirmed benefits' : 'Pending approval'}</h2>
        ${status === 'proposed' ? '<p class="muted">These proposals may change after the household survey and are not active.</p>' : ''}</div>
      <ul>${group.map(item => `<li><h3>${escape(item.title)}</h3><p>${escape(item.description)}</p></li>`).join('')}</ul></section>`;
  }).join('');
}

const cardStages = [['not_scheduled', 'Preparing'], ['card_printed', 'Printed'], ['dispatched', 'On its way'], ['delivered', 'Delivered']];
function cardProgress(status) {
  const current = Math.max(0, cardStages.findIndex(([key]) => key === status));
  return `<ol class="progress" aria-label="Your physical card">${cardStages.map(([, label], index) =>
    `<li class="${index <= current ? 'complete' : ''}" ${index === current ? 'aria-current="step"' : ''}>${label}</li>`).join('')}</ol>`;
}

let invited = false;
let ready = false;
let account = null;
let member = null;
let authTab = 'register';

function currentStep() {
  const value = Number(new URLSearchParams(location.hash.slice(1)).get('step') || 1);
  return Number.isInteger(value) && value >= 1 && value <= titles.length ? value : 1;
}

function moveTo(step) {
  const params = new URLSearchParams();
  if (invitation) params.set('invite', invitation);
  params.set('step', String(step));
  history.pushState({}, '', location.pathname + '#' + params);
  render();
}

// One dot for each founding household, ten to a row. The member's own place is filled.
const places = number => Array.from({ length: 100 }, (_, index) => {
  const own = index + 1 === number;
  return `<circle cx="${(index % 10) * 12 + 6}" cy="${Math.floor(index / 10) * 12 + 6}" r="${own ? 5.5 : 3.5}"${own ? ' class="own-place"' : ''}/>`;
}).join('');

function memberCard({ id = '', name, note }) {
  return `<article class="member-card">
    <p class="member-card-brand"><img src="/brand-mark.svg" width="22" height="22" alt=""> Founding 100</p>
    <svg class="member-card-places" viewBox="0 0 120 120" aria-hidden="true">${places(Number(id.slice(3)))}</svg>
    <div class="member-id-code">${id ? escape(id) : 'GS-001<span class="visually-hidden">your number, from 001 to 100</span>'}</div>
    <div class="member-card-name">${id ? `<h2 data-own>${escape(name)}</h2><p data-own>${escape(note)}</p>` : `<h2>${escape(name)}</h2><p>${escape(note)}</p>`}</div>
  </article>`;
}
const cardPreview = () => memberCard({ name: 'Sample card', note: 'Your card arrives after you register' });

// Every screen opens the same way: where you are, what this is, then the card or photo beside it.
function opening({ title, lead = '', actions = '', aside = '' }) {
  const current = currentStep();
  const steps = invited ? `<ol class="campaign-steps" aria-label="Invitation progress">${titles.map((step, index) =>
    `<li ${index + 1 === current ? 'aria-current="step"' : ''}><span>${index === 1 && member?.membership ? 'Your card' : step}</span></li>`).join('')}</ol>` : '';
  return `<header class="campaign-top is-haldi"><div class="shell">${steps}
    <div class="${aside ? 'campaign-opening' : ''}"><div><h1>${title}</h1>${lead ? `<p class="service-lead">${lead}</p>` : ''}${actions ? `<div class="actions">${actions}</div>` : ''}</div>${aside}</div>
  </div></header>`;
}

const claimFields = `<label>Invitation code<input class="coupon-input" name="coupon" required maxlength="20" autocomplete="off" autocapitalize="characters" placeholder="Code on your invitation"></label>
  <label>Mobile number<input name="mobile" type="tel" inputmode="tel" pattern="[6-9][0-9]{9}" maxlength="10" required autocomplete="tel-national"></label>
  <label>Locality or sector<input name="locality" maxlength="100" required autocomplete="address-level3" placeholder="Example: Sector 56, Gurugram"></label>
  <label class="consent"><input type="checkbox" required><span>I agree to be contacted about my membership and physical card.</span></label>${privacyLink}`;

function authPanel() {
  const isRegister = authTab === 'register';
  return `<section class="panel">
    <div class="founding-auth-tabs" role="group" aria-label="Account option">
      <button type="button" class="btn btn-secondary" data-auth-tab="register" aria-pressed="${isRegister}">Create account</button>
      <button type="button" class="btn btn-secondary" data-auth-tab="login" aria-pressed="${!isRegister}">Sign in</button>
    </div>
    <h2>${isRegister ? 'Create your family account' : 'Sign in to your family account'}</h2>
    <p class="muted">${isRegister
      ? 'Have the code from your printed invitation ready. Registering reserves the membership number on your card.'
      : 'After you sign in, enter your invitation code to claim your place.'}</p>
    <form id="founding-auth-form" data-mode="${authTab}">
      ${isRegister ? '<label>Your full name<input name="name" type="text" required maxlength="80" autocomplete="name" placeholder="Example: Ananya Sharma"></label>' : ''}
      <label>Email address<input name="email" type="email" required maxlength="254" autocomplete="email" placeholder="name@example.com"></label>
      <label>Password<input name="password" type="password" required minlength="12" maxlength="128" autocomplete="${isRegister ? 'new-password' : 'current-password'}">${isRegister ? '<small>Use at least 12 characters.</small>' : ''}</label>
      ${isRegister ? claimFields + policyConsent(policies) : ''}
      <p class="error" id="auth-error" role="alert" hidden></p>
      <button class="btn btn-primary" type="submit">${isRegister ? 'Register and claim my card' : 'Sign in'}</button>
    </form>
  </section>`;
}

const body = content => `<div class="shell campaign-body">${content}</div>`;

function membershipScreen() {
  if (member?.membership) {
    const m = member.membership;
    return opening({
      title: `Welcome to the Founding 100, ${own(member.name)}`,
      lead: `Your membership is confirmed. ${escape(m.member_id)} is yours, and a physical card with that number is coming to your household.`,
      actions: '<button type="button" class="btn btn-primary" data-download-card>Download digital card</button><a class="btn btn-secondary" href="/#dashboard">Go to your dashboard</a>',
      aside: memberCard({ id: m.member_id, name: member.name, note: m.locality })
    }) + body(`<section class="panel"><h2>Your physical card</h2>${cardProgress(m.hamper_status)}
      ${facts([['Membership number', escape(m.member_id)], ['Locality', own(m.locality)], ['Invitation code', m.coupon_used_at ? `${escape(m.coupon || m.invite_coupon)}, accepted` : 'Accepted']])}</section>
      ${invited ? '' : benefitsScreen()}`);
  }

  if (!account) {
    return opening({ title: 'Register your family', lead: 'Your invitation holds one of only 100 founding memberships. Claim it with the one-time code printed on your card.' })
      + body(`<div class="campaign-register">${authPanel()}${cardPreview()}</div>`);
  }

  if (account.role !== 'family') {
    return opening({
      title: 'Switch to a family account',
      lead: `You are signed in as ${escape(account.name)}. Only family accounts can claim a Founding 100 membership.`,
      actions: '<a class="btn btn-primary" href="/">Open your dashboard</a>'
    });
  }

  return opening({ title: 'Claim your membership number', lead: `You are signed in as ${escape(account.name)}. Enter the code from your invitation and where to send your card.` })
    + body(`<div class="campaign-register"><section class="panel">
      <h2>Enter your invitation code</h2>
      <p class="muted">Each code works once. After you claim it, no one else can use it to take your place.</p>
      <form id="claim-family">
        ${claimFields}
        <p class="error" id="claim-error" role="alert" hidden></p>
        <button class="btn btn-primary" type="submit">Claim my card</button>
      </form>
    </section>${cardPreview()}</div>`);
}

function welcomeScreen() {
  return opening({
    title: 'You’re invited to the Founding 100',
    lead: 'Your household can be one of our first 100 families. Register with the code on your invitation, and we’ll prepare a card with your own membership number.',
    actions: `<button type="button" class="btn btn-primary" data-step="2">${member?.membership ? 'View your card' : 'Register your family'}</button>
      <button type="button" class="btn btn-secondary" data-step="3">See the benefits</button>`,
    aside: `<div class="campaign-visual">${scene('japa-maid')}
      ${member?.membership ? memberCard({ id: member.membership.member_id, name: member.name, note: member.membership.locality }) : cardPreview()}</div>`
  });
}

function nextScreen() {
  return opening({ title: 'What happens next', lead: 'From your code to the card at your door.' }) + body(`<ol class="step-list campaign-next">
    <li><h2>We check your code</h2><p>Your membership number is reserved as soon as your invitation code is accepted.</p></li>
    <li><h2>We prepare your card</h2><p>Our team records your membership number and prepares the physical card that carries it.</p></li>
    <li><h2>Your card comes to you</h2><p>We deliver it to the locality you gave when you registered.</p></li>
    <li><h2>We tell you about the launch</h2><p>If you agreed to updates, we’ll get in touch before the public launch.</p></li>
  </ol>`);
}

function render() {
  if (!ready) return;
  if (!invited) {
    main.innerHTML = member?.membership ? membershipScreen() : opening({
      title: 'Scan the QR code on your invitation',
      lead: 'The Founding 100 is for 100 invited households. The QR code on your printed card opens your own registration page.',
      actions: '<a class="btn btn-primary" href="/">Go to GharSahyogi</a>',
      aside: cardPreview()
    });
  } else {
    const current = currentStep();
    const joined = Boolean(member?.membership);
    const screens = [welcomeScreen, membershipScreen,
      () => opening({ title: 'Founding 100 benefits', lead: 'What comes with your membership, and what we’re still deciding.' }) + body(benefitsScreen()),
      nextScreen];
    const next = ['', 'See the benefits', 'See what happens next'][current - 1];
    main.innerHTML = screens[current - 1]() + (current === 1 ? '' : `<nav class="shell journey-actions" aria-label="Invitation navigation">
      <button type="button" class="btn btn-secondary" data-step="${current - 1}">Back</button>
      ${current < titles.length ? `<button type="button" class="btn btn-secondary" data-step="${current + 1}">${next}</button>`
        : joined ? '<a class="btn btn-primary" href="/">Go to GharSahyogi</a>' : '<button type="button" class="btn btn-primary" data-step="2">Register your family</button>'}
    </nav>`);
  }
  const heading = main.querySelector('h1');
  if (heading) {
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }
  window.scrollTo({ top: 0, behavior: 'instant' });
}

async function initialize() {
  try {
    if (invitation) {
      const result = await api('founding/visit', { token: invitation });
      invited = result.invited;
      invitationBenefits = result.benefits;
    }
    ({ user: account, policies = [] } = await api('session'));
    if (account?.role === 'family') member = await api('founding/membership', {});
    ready = true;
    render();
  } catch {
    main.innerHTML = opening({
      title: 'This invitation didn’t open',
      lead: 'Check that you scanned the full QR code on your card. If the link still fails, contact the GharSahyogi team.',
      actions: '<button type="button" class="btn btn-primary" data-retry>Try again</button><a class="btn btn-secondary" href="/">Go to GharSahyogi</a>'
    });
  }
}

function downloadCard() {
  const name = [...member.name].slice(0, 36).join('');
  const id = member.membership.member_id;
  const locality = [...(member.membership.locality || '')].slice(0, 42).join('');
  const number = Number(id.slice(3));
  const dots = Array.from({ length: 100 }, (_, index) => {
    const own = index + 1 === number;
    return `<circle cx="${666 + (index % 10) * 34}" cy="${172 + Math.floor(index / 10) * 34}" r="${own ? 16 : 10}" fill="${own ? '#7d2f63' : '#e1dde0'}"/>`;
  }).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1050" height="650" viewBox="0 0 1050 650" font-family="Anek Latin, Arial, sans-serif">
    <rect x="2" y="2" width="1046" height="646" rx="48" fill="#ffffff" stroke="#e1dde0" stroke-width="4"/>
    ${dots}
    <text x="72" y="112" fill="#201620" font-size="32" font-weight="700">GharSahyogi Founding 100</text>
    <text x="66" y="350" fill="#201620" font-size="140" font-weight="600" letter-spacing="-1">${escape(id)}</text>
    <text x="72" y="${name.length > 22 ? 500 : 496}" fill="#201620" font-size="${name.length > 22 ? 30 : 46}" font-weight="700">${escape(name)}</text>
    <text x="72" y="542" fill="#61585f" font-size="26">${escape(locality)}</text>
    <text x="72" y="584" fill="#61585f" font-size="24">Lifetime founding member</text>
  </svg>`;
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${id}-GharSahyogi.svg`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

main.addEventListener('click', event => {
  const step = event.target.closest('[data-step]');
  if (step) moveTo(Number(step.dataset.step));
  const tab = event.target.closest('[data-auth-tab]');
  if (tab) {
    authTab = tab.dataset.authTab;
    render();
  }
  if (event.target.closest('[data-retry]')) void initialize();
  if (event.target.closest('[data-download-card]') && member?.membership) downloadCard();
});
window.addEventListener('popstate', render);

main.addEventListener('submit', async event => {
  const form = event.target;
  if (form.id === 'founding-auth-form') {
    event.preventDefault();
    const button = form.querySelector('button[type="submit"]');
    const error = form.querySelector('#auth-error');
    const mode = form.dataset.mode;
    const payload = Object.fromEntries(new FormData(form));
    if (mode === 'register') payload.role = 'family';
    button.disabled = true;
    error.hidden = true;
    try {
      if (mode === 'register') {
        member = await api('founding/register', { ...payload, token: invitation });
        account = { name: member.name, role: 'family' };
        render();
        return;
      }
      await api('login', payload);
      ({ user: account } = await api('session'));
      if (account?.role === 'family') member = await api('founding/membership', {});
      render();
    } catch (failure) {
      error.textContent = failure.message;
      error.hidden = false;
    } finally {
      button.disabled = false;
    }
    return;
  }

  if (form.id !== 'claim-family') return;
  event.preventDefault();
  const button = form.querySelector('button[type="submit"]');
  const error = form.querySelector('#claim-error');
  button.disabled = true;
  error.hidden = true;
  try {
    const body = Object.fromEntries(new FormData(form));
    member = await api('founding/claim', {
      ...body,
      ...(invitation ? { token: invitation } : {})
    });
    render();
  } catch (failure) {
    error.textContent = failure.message;
    error.hidden = false;
  } finally {
    button.disabled = false;
  }
});

// The invitation is after the # in the address, which stays when the page reloads in the other language.
setupLanguage(api, () => account);
await startLanguage();
await initialize();

if (matchMedia('(hover:hover) and (prefers-reduced-motion:no-preference)').matches) {
  main.addEventListener('pointermove',event=>{
    const card = event.target.closest('.member-card');
    if (!card) return;
    const rect = card.getBoundingClientRect();
    card.style.transform = `perspective(850px) rotateY(${12*((event.clientX-rect.left)/rect.width-.5)}deg) rotateX(${-12*((event.clientY-rect.top)/rect.height-.5)}deg)`;
  });
  main.addEventListener('pointerout',event=>{
    const card = event.target.closest('.member-card');
    if (card && !card.contains(event.relatedTarget)) card.style.transform = '';
  });
}
