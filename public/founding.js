import {createApiClient} from './api-client.js';
const api = createApiClient();
const main = document.querySelector('#campaign');
const token = new URLSearchParams(location.hash.slice(1)).get('invite');
let invited = false;
let membership=null;
let familyName="";
let signedIn=false;
let accountRole='';
const esc=value=>String(value??"").replace(/[&<>"\']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","\'":"&#39;"}[c]));
let ready = false;
const titles = ['Welcome','Your privileges','Membership','After launch','Thank you'];
const benefits = [
  ['Lifetime 20% discount','Proposed 20% savings on eligible booking amounts when your account-linked coupon is applied. Eligibility and final terms remain to be approved.'],
  ['Complimentary lifetime membership','A proposed personal membership and permanent account-linked coupon.'],
  ['Exclusive early access','An opportunity to access services seven days before public launch. Dates and local availability will be confirmed.'],
  ['A welcome gift hamper','A personalized hamper after launch. Contents, eligibility and delivery arrangements are being finalized.'],
  ['Sahyogi Smart Match','Priority help finding support around your routine, preferences and needs.'],
  ['Sahyogi Care Continuity','Priority replacement assistance when a professional is unavailable. Replacement availability is not guaranteed.'],
  ['Priority booking & personal support','Preferred access to available slots and assistance through approved support channels.'],
  ['Family Circle Rewards','Rewards for eligible successful referrals. Reward amounts and terms are not finalized.'],
  ['Exclusive future offers','Early updates on selected upcoming offers, with your communication consent.'],
  ['One family, one membership','Proposed privileges across babysitting, nanny services, home cooking and non-medical elderly care.']
];
function step() { const value=Number(new URLSearchParams(location.hash.slice(1)).get('step') || 1); return Number.isInteger(value)&&value>=1&&value<=5 ? value : 1; }
function navigate(next) {
  const params = new URLSearchParams();
  if (token) params.set('invite',token);
  params.set('step',String(next));
  history.pushState({},'',location.pathname+'#'+params);
  render();
}
function render() {
  if (!ready) return;
  if (!invited) {
    main.dataset.screen = '3';
    main.innerHTML = membership
      ? `<section class="campaign-screen">${memberScreen()}</section>`
      : '<section class="campaign-screen"><div class="screen-copy"><h1>By invitation only</h1><p>Scan the QR code on your printed invitation to open Founding 100.</p><a href="/">Return to GharSahyogi</a></div></section>';
    return;
  }
  const current = step();
  main.dataset.screen=String(current);
  const pages = [
    `<div class="family-photo" role="img" aria-label="A family sharing a moment together at home"></div><div class="screen-copy"><p class="overline">A SPECIAL BEGINNING</p><h1>${invited ? 'Your family is invited.' : 'Meet the Founding 100.'}</h1><p class="intro">${invited ? 'Congratulations! You’re invited to discover GharSahyogi’s first 100 Founding Families community.' : 'A community for the first 100 surveyed households in Gurugram, built around the people who matter most.'}</p><p>Every home has its own rhythm. We’re building support that understands yours.</p><div class="assurance">Your family’s place in our story starts here.</div></div>`,
    `<div class="screen-copy"><p class="overline">A LITTLE EXTRA, FOR OUR FIRST FAMILIES</p><h1>Privileges from<br>the very beginning.</h1><p>These benefits are proposed and subject to approval and final terms before launch.</p><div class="benefit-spotlight"><span>PROPOSED LIFETIME PRIVILEGE</span><strong>20% <small>off</small></strong><p>Eligible booking amounts · Account-linked coupon</p></div><ol class="benefits">${benefits.map(([title,text],i)=>`<li><span>${String(i+1).padStart(2,'0')}</span><div><h2>${title}</h2><p>${text}</p></div></li>`).join('')}</ol><div class="assurance">Illustration only: an eligible ₹1,000 booking with a proposed ₹200 discount would cost ₹800. No coupon is active yet.</div></div>`,
    null,
    `<div class="screen-copy"><p class="overline">WHAT HAPPENS NEXT?</p><h1>We’ll be in touch<br>at launch.</h1><p>Where you have shared your contact details and separately agreed to be contacted, the team plans to reach you by:</p><ul class="contact-list"><li> <span>Email notification</span></li><li> <span>WhatsApp notification</span></li><li> <span>A welcome call from our team</span></li></ul><h2>Your membership is the beginning.</h2><p>You can join now and receive your personal membership card. At launch, mobile verification and any remaining service details will be completed before benefits become available.</p><div class="assurance">You don’t need to share any details here. Contact permissions are managed through the survey process. Notification and mobile-verification services will be enabled for launch.</div></div>`,
    `<div class="screen-copy thank-you"><div class="seal" aria-hidden="true"></div><p class="overline">TO OUR FOUNDING FAMILIES</p><h1>Thank you for<br>believing in us.</h1><p class="intro">We look forward to caring for the people who matter most to you.</p><p class="launch-note">See you at launch.</p><p>There’s nothing to pay or activate today. Keep your invitation and look out for updates through the channels you’ve agreed to.</p></div>`
  ];
  main.innerHTML = `<div class="campaign-meta"><span class="campaign-tag">THE FOUNDING 100</span><span>${invited ? 'Invitation recognized' : 'Founding family enrollment'}</span></div><ol class="progress" aria-label="Your invitation progress">${titles.map((title,i)=>`<li ${i+1===current?'aria-current="step"':''}><span>${i+1}</span><small>${title}</small></li>`).join('')}</ol><section class="campaign-screen">${current===3 ? memberScreen() : pages[current-1]}</section><nav class="journey-actions" aria-label="Invitation navigation">${current>1?'<button class="back" data-step="'+(current-1)+'"> Back</button>':''}${current<5?'<button class="continue" data-step="'+(current+1)+'">'+['Discover your benefits','View your card','What happens next?','Got it'][current-1]+' <span></span></button>':'<a class="continue" href="/">Finish <span></span></a>'}</nav><p class="step-counter">${current} of 5 · ${titles[current-1]}</p>`;
  main.querySelector('h1').setAttribute('tabindex','-1');
  main.querySelector('h1').focus({preventScroll:true});
  window.scrollTo({top:0,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
}
async function initialize() {
  try {
    if(token) { const result=await api('founding/visit',{token}); invited=result.invited; }
    const session=await api('session');
    signedIn=Boolean(session.user);accountRole=session.user?.role||'';
    if(accountRole==='family'){const account=await api('founding/membership',{});membership=account.membership;familyName=account.name;}
    ready=true; render();
  } catch {
    main.innerHTML='<section class="screen-copy"><p class="overline">LET’S GET YOU BACK ON TRACK</p><h1>We couldn’t open this invitation.</h1><p>Check that you scanned the complete QR code. If it still doesn’t open, contact the team that gave you the invitation.</p><button class="continue" data-retry>Try again</button><p><a href="/">Return to GharSahyogi</a></p></section>';
  }
}
main.addEventListener('click',event=>{
  const next=event.target.closest('[data-step]'); if(next) navigate(Number(next.dataset.step));
  if(event.target.closest('[data-retry]')) initialize();
});
window.addEventListener('popstate',render);
function memberScreen() {
 if(membership) return `<div class="screen-copy"><p class="overline">FOUNDING FAMILY MEMBERSHIP</p><h1>Welcome, ${esc(familyName)}.</h1><article class="membership-card"><p>GharSahyogi</p><span>FOUNDING FAMILY MEMBER</span><h2>${esc(familyName)}</h2><div class="card-info"><div><small>YOUR MEMBER ID</small><strong>${esc(membership.member_id)}</strong></div></div><p class="card-validity">Membership enrolled · Benefits remain proposed</p></article><button class="continue card-download" data-download-card>Download your card ↓</button><p>Your membership is saved to your family account. Mobile verification, coupons and service bookings are not active yet.</p></div>`;
 if(!signedIn) return `<div class="screen-copy"><p class="overline">JOIN THE FOUNDING FAMILIES</p><h1>Your membership<br>starts here.</h1><p>Join our founding families with a free account, or sign in to continue. Your personal membership card will be waiting in your account.</p><div class="assurance">Complimentary Founding Family enrollment</div><p><a class="continue" href="/#founding-signin" id="claim-signin">Sign in or create an account </a></p></div>`;
 if(accountRole!=='family')return `<div class="screen-copy"><h1>For family accounts.</h1><p>You’re signed in with a ${esc(accountRole)} account. Sign out from the main website, then use your family account to claim a membership.</p><a class="continue" href="/">Open your dashboard </a></div>`;
 return `<div class="screen-copy"><p class="overline">BECOME A FOUNDING FAMILY</p><h1>Claim your membership.</h1><p>Tell us a little about your family to create your personal membership card.</p><form id="claim-family"><label>Mobile number<input name="mobile" inputmode="tel" pattern="[6-9][0-9]{9}" maxlength="10" required autocomplete="tel-national"></label><label>Locality / sector<input name="locality" maxlength="100" required autocomplete="address-level3"></label><p>We save these details with your membership to coordinate your family support. This does not subscribe you to promotional messages. Your mobile number has not yet been verified.</p><label><input type="checkbox" required> I consent to storing these details for membership. <a href="/privacy">Privacy notice</a></label><button class="continue">Claim membership </button><p id="claim-error" role="alert"></p></form></div>`;
}
main.addEventListener('click',event=>{
 if(event.target.closest('#claim-signin')) sessionStorage.setItem('foundingReturn',location.pathname+location.hash);
 if(event.target.closest('[data-download-card]') && membership){
  const name=esc([...familyName].slice(0,36).join('')+([...familyName].length>36?'…':'')),id=esc(membership.member_id);
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="1050" height="650" viewBox="0 0 1050 650"><rect width="1050" height="650" rx="32" fill="#064b32"/><rect x="22" y="22" width="1006" height="606" rx="22" fill="none" stroke="#d4b675" stroke-width="2"/><text x="65" y="110" fill="#ebd7ab" font-family="Georgia,serif" font-size="45">GharSahyogi</text><text x="65" y="178" fill="#ebd7ab" font-family="Arial,sans-serif" font-size="19" letter-spacing="4">FOUNDING FAMILY MEMBER</text><text x="65" y="302" fill="#fff6df" font-family="Georgia,serif" font-size="42">${name}</text><text x="65" y="392" fill="#ebd7ab" font-family="Arial,sans-serif" font-size="19">YOUR MEMBER ID</text><text x="65" y="454" fill="#fff6df" font-family="Arial,sans-serif" font-size="43">${id}</text><path d="M65 510H985" stroke="#ad8b4f"/><text x="65" y="555" fill="#ebd7ab" font-family="Arial,sans-serif" font-size="18">Membership enrolled · Benefits remain proposed</text><text x="65" y="591" fill="#d9e3d8" font-family="Arial,sans-serif" font-size="16">Account-linked membership · Not a payment card or an active coupon</text></svg>`;
  const url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}));const link=document.createElement('a');link.href=url;link.download=membership.member_id+'-GharSahyogi.svg';link.click();setTimeout(()=>URL.revokeObjectURL(url),10000);
 }
});
main.addEventListener('submit',async event=>{
 if(event.target.id!=='claim-family')return;event.preventDefault();const button=event.target.querySelector('button');button.disabled=true;
 try {const result=await api('founding/claim',{...Object.fromEntries(new FormData(event.target)),...(token?{token}:{})});membership=result.membership;familyName=result.name;render();}
 catch(error){document.querySelector('#claim-error').textContent=error.message;}finally{button.disabled=false;}
});
await initialize();
