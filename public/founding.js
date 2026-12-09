import { createApiClient } from './api-client.js';
import { escape } from './components.js';

const api = createApiClient();
const main = document.querySelector('#campaign');
const invitation = new URLSearchParams(location.hash.slice(1)).get('invite');
const titles = ['Welcome','Proposed benefits','Membership','After launch','Thank you'];
const benefits = [
  ['Lifetime 20% discount','Proposed savings on eligible bookings through an account-linked coupon. Eligibility and final terms are pending.'],
  ['Complimentary lifetime membership','A proposed personal membership and account-linked coupon.'],
  ['Exclusive early access','An opportunity to access services seven days before public launch, subject to dates and local availability.'],
  ['Welcome gift hamper','A proposed hamper after launch, subject to eligibility and delivery arrangements.'],
  ['Sahyogi Smart Match','Priority help finding support around your routine, preferences and needs.'],
  ['Sahyogi Care Continuity','Priority replacement assistance, subject to professional availability.'],
  ['Priority booking and support','Preferred access to available slots and approved support channels.'],
  ['Family Circle Rewards','Proposed rewards for eligible referrals. Amounts and terms are pending.'],
  ['Exclusive future offers','Early updates where you’ve agreed to receive them.'],
  ['One family, one membership','Proposed privileges across babysitting, nanny services, cooking and non-medical elderly care.']
];

let invited = false;
let ready = false;
let account;
let member;

function currentStep() {
  const value = Number(new URLSearchParams(location.hash.slice(1)).get('step') || 1);
  return Number.isInteger(value) && value >= 1 && value <= titles.length ? value : 1;
}

function moveTo(step) {
  const params = new URLSearchParams({invite:invitation,step:String(step)});
  history.pushState({},'',location.pathname+'#'+params);
  render();
}

function membershipScreen() {
  if (member?.membership) return `<h1>Your Founding 100 membership</h1>
    <article class="membership-card"><p>GharSahyogi Founding 100</p><h2>${escape(member.name)}</h2>
    <p>Member ID <strong>${escape(member.membership.member_id)}</strong></p><small>Benefits remain proposed.</small></article>
    <button class="btn btn-primary" data-download-card>Download your card</button>`;
  if (!account) return `<h1>Claim your free membership</h1>
    <p>Sign in or create a family account to save your membership card.</p>
    <a class="btn btn-primary" href="/#founding-signin" id="claim-signin">Sign in or create a family account</a>`;
  if (account.role !== 'family') return '<h1>Use a family account</h1><p>Sign out on the main site, then sign in with a family account to claim membership.</p><a class="btn btn-secondary" href="/">Open dashboard</a>';
  return `<h1>Claim your membership</h1>
    <p>We save these details with your membership. This does not subscribe you to promotions. Your mobile number has yet to be verified.</p>
    <form id="claim-family">
      <label>Mobile number<input name="mobile" inputmode="tel" pattern="[6-9][0-9]{9}" maxlength="10" required autocomplete="tel-national"></label>
      <label>Locality or sector<input name="locality" maxlength="100" required autocomplete="address-level3"></label>
      <label class="consent"><input type="checkbox" required> I consent to storing these details for my membership. <a href="/privacy">Privacy notice</a></label>
      <p class="error" id="claim-error" role="alert" hidden></p>
      <button class="btn btn-primary" type="submit">Claim membership</button>
    </form>`;
}

function render() {
  if (!ready) return;
  if (!invited) {
    main.innerHTML = `<section class="campaign-screen">${member?.membership ? membershipScreen() :
      '<h1>By invitation only</h1><p>Scan the QR code on your printed invitation to open Founding 100.</p><a class="btn btn-secondary" href="/">Return to GharSahyogi</a>'}</section>`;
  } else {
    const current = currentStep();
    const screens = [
      '<h1>Your family is invited</h1><p>Founding 100 is for invited households. Review the proposed benefits and claim your free membership.</p><img src="/founding-welcome.webp" width="1440" height="810" fetchpriority="high" alt="Family together at home">',
      `<h1>Proposed benefits</h1><p>These benefits are subject to approval and final terms before launch.</p>
        <ul class="benefits">${benefits.map(([title, text]) => `<li><h2>${title}</h2><p>${text}</p></li>`).join('')}</ul>`,
      '',
      '<h1>After launch</h1><p>If you agreed to be contacted through the survey, the team plans to reach you by email, WhatsApp or phone. Mobile verification and service details will be confirmed before benefits become available.</p>',
      '<h1>Thank you</h1><p>Keep your invitation and look out for updates through the channels you agreed to. There’s nothing to pay or activate today.</p>'
    ];
    main.innerHTML = `<ol class="campaign-steps" aria-label="Invitation progress">${titles.map((title,index) =>
      `<li ${index + 1 === current ? 'aria-current="step"' : ''}>${index + 1}. ${title}</li>`).join('')}</ol>
      <section class="campaign-screen">${current === 3 ? membershipScreen() : screens[current - 1]}</section>
      <nav class="journey-actions" aria-label="Invitation navigation">
        ${current > 1 ? `<button class="btn btn-secondary" data-step="${current - 1}">Back</button>` : ''}
        ${current < titles.length ? `<button class="btn btn-primary" data-step="${current + 1}">${['See proposed benefits','Go to membership','See what happens next','Finish invitation'][current - 1]}</button>` :
          '<a class="btn btn-primary" href="/">Return to GharSahyogi</a>'}
      </nav>`;
  }
  const heading = main.querySelector('h1');
  heading.tabIndex = -1;
  heading.focus({preventScroll:true});
  window.scrollTo({top:0});
}

async function initialize() {
  try {
    if (invitation) {
      const result = await api('founding/visit',{token:invitation});
      invited = result.invited;
    }
    ({user:account} = await api('session'));
    if (account?.role === 'family') member = await api('founding/membership',{});
    ready = true;
    render();
  } catch {
    main.innerHTML = '<section class="campaign-screen"><h1>We couldn’t open this invitation</h1><p>Check that you scanned the full QR code. If the link still fails, contact the team that gave you the invitation.</p><button class="btn btn-secondary" data-retry>Try again</button><a href="/">Return to GharSahyogi</a></section>';
  }
}

function downloadCard() {
  const name = [...member.name].slice(0,36).join('');
  const id = member.membership.member_id;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1050" height="650" viewBox="0 0 1050 650">
    <rect width="1050" height="650" fill="#064b32"/>
    <text x="65" y="120" fill="white" font-family="Georgia" font-size="50">GharSahyogi Founding 100</text>
    <text x="65" y="290" fill="white" font-family="Georgia" font-size="42">${escape(name)}</text>
    <text x="65" y="400" fill="white" font-family="Arial" font-size="32">Member ID ${escape(id)}</text>
    <text x="65" y="540" fill="white" font-family="Arial" font-size="22">Membership enrolled. Benefits remain proposed.</text>
  </svg>`;
  const url = URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${id}-GharSahyogi.svg`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url),10000);
}

main.addEventListener('click',event => {
  const step = event.target.closest('[data-step]');
  if (step) moveTo(Number(step.dataset.step));
  if (event.target.closest('[data-retry]')) void initialize();
  if (event.target.closest('#claim-signin')) sessionStorage.setItem('foundingReturn',location.pathname+location.hash);
  if (event.target.closest('[data-download-card]') && member?.membership) downloadCard();
});
window.addEventListener('popstate',render);

main.addEventListener('submit', async event => {
  const form = event.target;
  if (form.id !== 'claim-family') return;
  event.preventDefault();
  const button = form.querySelector('button');
  const error = form.querySelector('#claim-error');
  button.disabled = true;
  error.hidden = true;
  try {
    member = await api('founding/claim',{...Object.fromEntries(new FormData(form)),...(invitation ? {token:invitation} : {})});
    render();
  } catch (failure) {
    error.textContent = failure.message;
    error.hidden = false;
  } finally { button.disabled = false; }
});

await initialize();
