// Signing in with Google, Apple or a mobile number (src/routes/sign-in.mjs). Each way shows only when it is set up.
import { choice, hidden, quickForm } from './business-view.js';
import { dateText, escape, field, form, own, panel, phoneText, policyConsent } from './components.js';

const names = {google:'Google', apple:'Apple'};
// Google's rules ask for its own colours on white. Apple's ask for one colour.
const marks = {
  google:'<svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>',
  apple:'<svg viewBox="0 0 384 512" width="18" height="22" aria-hidden="true"><path fill="currentColor" d="M318.7 268.7c-.2-36.7 16.4-64.4 50-84.8-18.8-26.9-47.2-41.7-84.7-44.6-35.5-2.8-74.3 20.7-88.5 20.7-15 0-49.4-19.7-76.4-19.7C63.3 141.2 4 184.8 4 273.5q0 39.3 14.4 81.2c12.8 36.7 59 126.7 107.2 125.2 25.2-.6 43-17.9 75.8-17.9 31.8 0 48.3 17.9 76.4 17.9 48.6-.7 90.4-82.5 102.6-119.3-65.2-30.7-61.7-90-61.7-91.9zm-56.6-164.2c27.3-32.4 24.8-61.9 24-72.5-24.1 1.4-52 16.4-67.9 34.9-17.5 19.8-27.8 44.3-25.6 71.9 26.1 2 49.9-11.4 69.5-34.3z"/></svg>'
};
const any = ways => Object.values(ways).some(Boolean);

// Above the email form.
export const waysPanel = (ways, role) => any(ways) ? `<div class="ways">
    ${Object.keys(names).filter(provider => ways[provider]).map(provider => `<button type="button" class="btn way way-${provider}" data-sign-in-with="${provider}" data-role="${role ?? ''}">${marks[provider]}<span>Continue with ${names[provider]}</span></button>`).join('')}
    ${ways.phone ? `<button type="button" class="btn way" data-sign-in-phone data-role="${role ?? ''}"><span>Continue with mobile number</span></button>` : ''}
    <p class="ways-or">or use your email</p></div>` : '';

const head = title => `<div class="entry-header"><h1 id="auth-title">${title}</h1><button type="button" class="btn btn-ghost modal-close">Close</button></div>`;
const back = '<button type="button" class="btn btn-ghost" data-back-to-sign-in>Back to sign in</button>';
const code = field('6-digit code', 'code', '', 'text', 'required inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="one-time-code"');

export const phoneStep = role => head('Continue with mobile number') + form('phone/code', hidden({role:role ?? ''}) +
  field('Mobile number', 'phone', '', 'tel', 'required maxlength="24" autocomplete="tel-national" inputmode="tel" placeholder="98765 43210"') +
  '<small>We’ll text you a 6-digit code. Indian numbers only.</small>', 'Text me a code', 'Code sent. Check your messages.') + back;
export const codeStep = (phone, role) => head('Enter your code') + `<p>We sent a code to ${own(phone)}. It expires in 10 minutes.</p>` +
  form('phone/sign-in', hidden({phone, role:role ?? ''}) + code, 'Continue', 'Signed in.') +
  '<button type="button" class="btn btn-ghost" data-phone-again>Use another number, or get a new code</button>' + back;

// The last step for someone new.
export const finishStep = ({kind, name, email, phone, role}, policies) => head('Create your account') +
  `<p>${phone ? `Your number ${own(phoneText(phone))} is confirmed.` : `You’re using ${names[kind]}${email ? ` with ${own(email)}` : ''}.`}</p>` +
  form('sign-in/finish', choice('I am', 'role', [['family', 'A family looking for help'], ['professional', 'A professional looking for work']], role ?? 'family') +
    field('Your name', 'name', name, 'text', 'required maxlength="80" autocomplete="name"') + policyConsent(policies), 'Create account', 'Account created.') +
  '<small>Already have an account? Don’t make a second one. Go back and sign in the way you usually do. You can then add this way to sign in from your account page.</small>' + back;

// What happened at Google or Apple, from the word after #sign-in=.
export const signInOutcomes = {
  cancelled:['Sign-in was cancelled.', 'info'], expired:['That took too long. Please try again.', 'error'], failed:['We couldn’t sign you in that way just now. Try again, or use your email.', 'error'],
  exists:['You already have an account with this email. Sign in with your password first. You can then add this way to sign in from your account page.', 'info'],
  team:['Team members sign in with their email and password.', 'info'], connected:['Added. You can sign in this way from now on.', 'success'],
  taken:['That is already used by another GharSahyogi account.', 'error'], other:['You already added a different one. Remove it first.', 'error'], done:['Signed in.', 'success']
};

// On the account page.
export function signInWays({available, password, google, apple, phone}, user) {
  const connected = {google, apple};
  const shown = Object.keys(names).filter(provider => available[provider] || connected[provider]);
  if (!shown.length && !available.phone && !phone) return '';
  const secret = password ? field('Your password', 'password', '', 'password', 'required maxlength="128" autocomplete="current-password"') : '';
  const remove = (provider, label) => quickForm('account/sign-in/remove', {provider}, `Remove ${label}`, 'Removed.', {confirm:`Stop signing in with ${label}?`});
  return panel('Ways to sign in', shown.map(provider => `<div class="sign-in-way"><h3>${names[provider]}</h3>${connected[provider]
      ? `<p>${connected[provider].email ? `${own(connected[provider].email)}. ` : ''}Last used ${dateText(connected[provider].last_used_at)}.</p>${remove(provider, names[provider])}`
      : `<form data-connect="${provider}">${secret}<p class="error" role="alert" hidden></p><button class="btn btn-secondary" type="submit">Add ${names[provider]}</button></form>`}</div>`).join('') +
    (available.phone || phone ? `<div class="sign-in-way"><h3>Mobile number</h3>${phone ? `<p>You can sign in with ${own(phoneText(user.phone))}.</p>${remove('phone', 'mobile number')}`
      : !user.phone ? '<p>Save your mobile number first. Then you can use it to sign in.</p>'
      : `<p>Confirm ${own(phoneText(user.phone))}, and you can sign in with it.</p>${form('account/phone/send-code', secret, 'Text me a code', 'Code sent. Check your messages.')}
        ${form('account/phone/confirm', code, 'Confirm number', 'Confirmed. You can sign in with your number now.')}`}</div>` : ''));
}
export const choosePassword = user => panel('Choose a password', `<p>You don’t have a password. You can add one to sign in with your email too. We’ll send a code to ${escape(user.email)}.</p><button type="button" class="btn btn-secondary" data-choose-password>Choose a password</button>`);
