import { createApiClient } from './api-client.js';
import { escape } from './components.js';

const api = createApiClient();
const main = document.querySelector('#campaign');
const invitation = new URLSearchParams(location.hash.slice(1)).get('invite');
const titles = ['Welcome', 'Register & Claim', 'Privileges', 'Next steps'];
const benefits = [
  ['Lifetime 20% discount', 'Proposed savings on eligible bookings through your account-linked coupon. Eligibility and final terms are pending.'],
  ['Complimentary lifetime membership', 'Numbered Founding 100 identity from GS-001 to GS-100, with a physical membership card delivered to your home.'],
  ['Exclusive early access', 'Access home care, babysitting, nanny, and cooking support seven days before public launch in your area.'],
  ['Welcome gift hamper', 'A curated welcome hamper after launch, subject to eligibility and delivery arrangements.'],
  ['Sahyogi Smart Match', 'Priority assistance matching professionals around your household schedule, languages, and routines.'],
  ['Sahyogi Care Continuity', 'Priority replacement assistance when your usual professional is unavailable.'],
  ['Priority booking and support', 'Preferred access to available time slots and dedicated family support channels.'],
  ['Family Circle Rewards', 'Proposed rewards for eligible household referrals once terms are finalized.'],
  ['Direct team updates', 'Launch and verification updates only through the channels you explicitly consent to.'],
  ['One family, one membership', 'Covers babysitting, nanny services, home cooking, and non-medical elderly care.']
];

const cardStageLabels = {
  not_scheduled: 'Physical card queued for preparation',
  card_printed: 'Physical card printed and being packed',
  dispatched: 'Physical card dispatched to your locality',
  delivered: 'Physical card delivered'
};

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

function physicalCardPreview(idText = 'GS-001 to GS-100', ownerText = 'Reserved Founding Household', badgeText = 'Physical card') {
  return `<article class="physical-card-preview">
    <div class="card-top-row"><span>GHARSAHYOGI FOUNDING 100</span><span class="card-chip">${escape(badgeText)}</span></div>
    <h2>${escape(ownerText)}</h2>
    <div class="member-id-code">${escape(idText)}</div>
    <small>Personal numbered card sent to your household after registration. </small>
  </article>`;
}

const claimFields = `<label>Invitation code<input class="coupon-input" name="coupon" required maxlength="20" autocomplete="off" autocapitalize="characters" placeholder="Code on your invitation"></label>
  <label>Mobile number<input name="mobile" type="tel" inputmode="tel" pattern="[6-9][0-9]{9}" maxlength="10" required autocomplete="tel-national"></label>
  <label>Locality or sector<input name="locality" maxlength="100" required autocomplete="address-level3" placeholder="Example: Sector 56, Gurugram"></label>
  <label class="consent"><input type="checkbox" required> I agree to be contacted about my membership and physical card. <a href="/privacy">Privacy notice</a></label>`;

function authPanel() {
  const isRegister = authTab === 'register';
  return `<div class="founding-auth-box">
    <div class="founding-auth-tabs" role="group" aria-label="Account option">
      <button type="button" class="btn btn-secondary" data-auth-tab="register" aria-pressed="${isRegister}">Create family account</button>
      <button type="button" class="btn btn-secondary" data-auth-tab="login" aria-pressed="${!isRegister}">Already have an account? Sign in</button>
    </div>
    <h2>${isRegister ? 'Register your family on GharSahyogi' : 'Sign in to your family account'}</h2>
    <p class="muted">${isRegister
      ? 'Have the code from your printed invitation handy. Your number is confirmed when you register.'
      : 'Sign in with your GharSahyogi family account to enter your single-use invitation coupon and lock your Founding 100 spot.'}</p>
    <form id="founding-auth-form" data-mode="${authTab}">
      ${isRegister ? '<label>Family / Your full name<input name="name" type="text" required maxlength="80" autocomplete="name" placeholder="Example: Ananya Sharma"></label>' : ''}
      <label>Email address<input name="email" type="email" required maxlength="254" autocomplete="email" placeholder="name@example.com"></label>
      <label>Password<input name="password" type="password" required minlength="12" maxlength="128" autocomplete="${isRegister ? 'new-password' : 'current-password'}" placeholder="At least 12 characters"></label>
      ${isRegister ? claimFields : ''}
      <p class="error" id="auth-error" role="alert" hidden></p>
      <button class="btn btn-primary" type="submit">${isRegister ? 'Register and claim my card' : 'Sign in & continue'}</button>
    </form>
  </div>`;
}

function membershipScreen() {
  if (member?.membership) {
    const m = member.membership;
    const cardStage = cardStageLabels[m.hamper_status] || cardStageLabels.not_scheduled;
    return `<div class="founding-register-grid">
      <div>
        <span class="exclusive-badge">Founding 100 Confirmed</span>
        <h1 style="margin-top:12px;">Welcome to the Founding 100, ${escape(member.name)}</h1>
        <p class="muted" style="margin-top:10px;">Your membership is confirmed. You will receive your physical GharSahyogi Founding 100 membership card bearing <strong>${escape(m.member_id)}</strong>.</p>
        <div class="exclusive-panel mint-panel" style="margin-top:20px;">
          <h3>Physical card & registration details</h3>
          <p><strong>Registration number:</strong> ${escape(m.member_id)}</p>
          <p><strong>Registered locality:</strong> ${escape(m.locality)}</p>
          <p><strong>Coupon status:</strong> ${m.coupon_used_at ? `Verified (${escape(m.coupon || m.invite_coupon)})` : `Invitation verified`}</p>
          <p><strong>Physical card status:</strong> ${escape(cardStage)}</p>
        </div>
        <div class="actions" style="margin-top:18px;">
          <button type="button" class="btn btn-primary" data-download-card>Download digital card</button>
          <a class="btn btn-secondary" href="/#dashboard">Go to family dashboard</a>
        </div>
      </div>
      <div class="exclusive-visual">
        <article class="membership-card">
          <div class="card-top-row"><span>GHARSAHYOGI FOUNDING 100</span><span class="card-chip">Verified Member</span></div>
          <h2>${escape(member.name)}</h2>
          <div class="member-id-code">${escape(m.member_id)}</div>
          <small>${escape(m.locality)} · Physical card assigned · Benefits remain proposed</small>
        </article>
      </div>
    </div>`;
  }

  if (!account) {
    return `<div class="founding-register-grid">
      <div>
        <span class="exclusive-badge">Private registration</span>
        <h1 style="margin-top:12px;">Register your family to join the Founding 100</h1>
        <p class="muted" style="margin-top:10px;">Your QR invitation grants access to one of only 100 Founding memberships (GS-001 to GS-100). Use the one-time code printed on your invitation to register.</p>
        <div style="margin-top:20px;">${physicalCardPreview('GS-001 to GS-100', 'Your Family Name', 'Exclusive Cohort')}</div>
      </div>
      ${authPanel()}
    </div>`;
  }

  if (account.role !== 'family') {
    return `<div class="exclusive-panel">
      <h1>Switch to a family account</h1>
      <p>You are currently signed in as <strong>${escape(account.name)}</strong> (${escape(account.role)}). Founding 100 memberships can only be claimed by family accounts.</p>
      <div class="actions"><a class="btn btn-primary" href="/">Open your dashboard</a></div>
    </div>`;
  }

  return `<div class="founding-register-grid">
    <div>
      <span class="exclusive-badge">Confirm your invitation</span>
      <h1 style="margin-top:12px;">Claim your GS number & physical card</h1>
      <p class="muted" style="margin-top:10px;">Signed in as <strong>${escape(account.name)}</strong>. Enter the unique one-time coupon code from your invitation card along with your contact number and locality so our team can assign your physical card and notify you.</p>
      <div class="exclusive-panel mint-panel" style="margin-top:18px;">
        <h3>Why we ask for a single-use coupon</h3>
        <p>Each of the 100 invitations carries a unique one-time code (such as GS001-XXXXXXXX). Once claimed, that code is locked so no duplicate or unauthorized registrations can take your spot.</p>
      </div>
    </div>
    <div class="founding-auth-box">
      <h2>Activate Founding 100 membership</h2>
      <form id="claim-family">
        ${claimFields}
        <p class="error" id="claim-error" role="alert" hidden></p>
        <button class="btn btn-primary" type="submit">Verify coupon & claim GS spot</button>
      </form>
    </div>
  </div>`;
}

function welcomeScreen() {
  return `<section class="exclusive-hero">
    <div style="display:grid;gap:14px;">
      <span class="exclusive-badge">Private invitation</span>
      <h1>Welcome to GharSahyogi’s Founding 100</h1>
      <p>Your household has been invited to join our first 100 families. Register with the code on your invitation to confirm your place. We’ll prepare a physical card with your personal membership number.</p>
      <div class="actions" style="margin-top:6px;">
        <button type="button" class="btn btn-primary" data-step="2">Register your family</button>
        <button type="button" class="btn btn-secondary" data-step="3">See proposed benefits</button>
      </div>
    </div>
    <div class="exclusive-visual">
      <img src="/founding-welcome.webp" width="1440" height="810" fetchpriority="high" alt="Family together at home">
      ${physicalCardPreview('GS–___', 'Founding family', 'Physical card')}
    </div>
  </section>
`;
}

function render() {
  if (!ready) return;
  if (!invited) {
    if (member?.membership) {
      main.innerHTML = `<section class="campaign-screen">${membershipScreen()}</section>`;
    } else {
      main.innerHTML = `<section class="campaign-screen">
        <div class="exclusive-hero">
          <div style="display:grid;gap:14px;">
            <span class="exclusive-badge">Exclusive Founding 100 Access</span>
            <h1>Scan your personal invitation QR code</h1>
            <p>The Founding 100 cohort is strictly limited to 100 invited households (GS-001 to GS-100). Scan the QR code on your printed card to open your private registration link.</p>
            <div class="actions"><a class="btn btn-primary" href="/">Return to GharSahyogi</a></div>
          </div>
          <div class="exclusive-visual">${physicalCardPreview()}</div>
        </div>
      </section>`;
    }
  } else {
    const current = currentStep();
    const screens = [
      welcomeScreen(),
      membershipScreen(),
      `<div><span class="exclusive-badge">Founding 100 Privileges</span><h1 style="margin-top:12px;">Proposed Founding 100 benefits</h1><p class="muted" style="margin-top:8px;">All privileges are proposed exclusively for GS-001 to GS-100 households and remain subject to final terms before launch.</p></div>
        <ul class="benefits">${benefits.map(([title, text]) => `<li><h2>${title}</h2><p>${text}</p></li>`).join('')}</ul>`,
      `<div class="exclusive-panel mint-panel">
        <span class="exclusive-badge">What happens next</span>
        <h1>Physical card delivery & launch updates</h1>
        <p>Once your registration is verified with your coupon, our team records your GS-001 to GS-100 card for preparation and delivery to your locality. If you consented to updates, we will reach out before public launch.</p>
        <div class="actions" style="margin-top:8px;"><button type="button" class="btn btn-primary" data-step="2">${member?.membership ? 'View your GS card' : 'Register & claim your spot'}</button><a class="btn btn-secondary" href="/">Explore services</a></div>
      </div>`
    ];
    main.innerHTML = `<ol class="campaign-steps" aria-label="Invitation progress">${titles.map((title, index) =>
      `<li ${index + 1 === current ? 'aria-current="step"' : ''}>${index + 1}. ${title}</li>`).join('')}</ol>
      <section class="campaign-screen">${screens[current - 1]}</section>
      <nav class="journey-actions" aria-label="Invitation navigation">
        ${current > 1 ? `<button type="button" class="btn btn-secondary" data-step="${current - 1}">Back</button>` : '<span></span>'}
        ${current > 1 && current < titles.length
          ? `<button type="button" class="btn btn-primary" data-step="${current + 1}">${['Register & claim your spot', 'See proposed privileges', 'See launch & card steps'][current - 1]}</button>`
          : current === titles.length ? '<a class="btn btn-primary" href="/">Return to GharSahyogi</a>' : ''}
      </nav>`;
  }
  const heading = main.querySelector('h1');
  if (heading) {
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }
  window.scrollTo({ top: 0 });
}

async function initialize() {
  try {
    if (invitation) {
      const result = await api('founding/visit', { token: invitation });
      invited = result.invited;
    }
    ({ user: account } = await api('session'));
    if (account?.role === 'family') member = await api('founding/membership', {});
    ready = true;
    render();
  } catch {
    main.innerHTML = '<section class="campaign-screen"><div class="exclusive-panel"><h1>We couldn’t open this invitation</h1><p>Check that you scanned the full QR code on your card. If the link still fails, contact the GharSahyogi team.</p><div class="actions"><button type="button" class="btn btn-primary" data-retry>Try again</button><a class="btn btn-secondary" href="/">Return to GharSahyogi</a></div></div></section>';
  }
}

function downloadCard() {
  const name = [...member.name].slice(0, 36).join('');
  const id = member.membership.member_id;
  const locality = [...(member.membership.locality || '')].slice(0, 42).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1050" height="650" viewBox="0 0 1050 650">
    <defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#141514"/><stop offset="60%" stop-color="#242926"/><stop offset="100%" stop-color="#141514"/></linearGradient></defs>
    <rect width="1050" height="650" rx="36" fill="url(#bg)"/>
    <text x="72" y="110" fill="#d7ddd9" font-family="Plus Jakarta Sans, Arial, sans-serif" font-size="26" font-weight="700" letter-spacing="2">GHARSAHYOGI · FOUNDING 100</text>
    <rect x="740" y="72" width="238" height="48" rx="24" fill="#2c312d"/>
    <text x="859" y="103" text-anchor="middle" fill="#fafbba" font-family="Plus Jakarta Sans, Arial, sans-serif" font-size="20" font-weight="700">VERIFIED MEMBER</text>
    <text x="72" y="290" fill="#ffffff" font-family="Plus Jakarta Sans, Arial, sans-serif" font-size="52" font-weight="700">${escape(name)}</text>
    <text x="72" y="405" fill="#fafbba" font-family="Plus Jakarta Sans, Arial, sans-serif" font-size="72" font-weight="700">${escape(id)}</text>
    <text x="72" y="505" fill="#c8cfcb" font-family="Plus Jakarta Sans, Arial, sans-serif" font-size="24">${escape(locality)}</text>
    <text x="72" y="560" fill="#9ea7a2" font-family="Plus Jakarta Sans, Arial, sans-serif" font-size="21">Physical membership card assigned · Privileges remain proposed</text>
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

await initialize();
