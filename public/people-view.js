// Reaching people: mobile numbers, the address for a booked visit, and links for people who don't use email.
import { at, choice, hidden, quickForm } from './business-view.js';
import { empty, escape, facts, field, form, own, panel, phoneLink, phoneText, policyConsent, row } from './components.js';
import { visitTime } from './visits.js';

export const phoneField = (value = '', required = false) =>
  field(required ? 'Mobile number' : 'Mobile number (optional)', 'phone', value, 'tel', `${required ? 'required ' : ''}maxlength="24" autocomplete="tel"`);

// On the account page.
export const phonePanel = user => panel('Mobile number', form('account/phone', phoneField(phoneText(user.phone)) +
  '<small>Our team uses it to call you about requests and visits. Nobody else sees it unless you choose to show it. Leave it empty to remove it.</small>', 'Save number', user.phone ? 'Your number was updated.' : 'Your number was saved.'));
// On the dashboard, until there is a number to call.
export const phoneInvitation = user => user.phone ? '' : panel('How can our team reach you?', form('account/phone', phoneField('', true) +
  '<small>For calls about your requests and visits. Nobody else sees it unless you choose to show it.</small>', 'Save number', 'Your number was saved.'), 'data-phone-panel');

// A family's address for each request that has a booked visit.
export function placePanel(visits = [], last, user) {
  const now = Date.now();
  const next = new Map();
  for (const visit of visits.filter(item => item.status === 'confirmed' && item.ends_at > now).sort((a, b) => a.starts_at - b.starts_at)) {
    if (!next.has(visit.request_id)) next.set(visit.request_id, visit);
  }
  if (!next.size) return '';
  const editor = (visit, start) => form('visits/place', hidden({request:visit.request_id}) +
    `<label>Full address<textarea name="address" required minlength="8" maxlength="300" rows="3" autocomplete="street-address">${escape(start?.address ?? '')}</textarea></label>` +
    field('How to find it (optional)', 'directions', start?.directions ?? '', 'text', 'maxlength="300" placeholder="Example: Gate 2, third floor, ring the top bell"') +
    (user.phone ? `<label class="check"><input type="checkbox" name="sharePhone" ${start?.share_phone ? 'checked' : ''}> Show my mobile number too, in case they need to call</label>` : '') +
    '<small>Only our team and a professional with a booked visit for this request can see this, along with your name. It disappears from their screen when the visit is over or cancelled.</small>', 'Save address', 'Address saved.');
  const missing = [...next.values()].filter(visit => !visit.place);
  const saved = [...next.values()].filter(visit => visit.place);
  const about = visit => `<p><strong>${escape(visit.category)}</strong> with ${escape(visit.professional_name)}. Next visit: ${visitTime(visit.starts_at, (visit.ends_at - visit.starts_at) / 60_000)}</p>`;
  return (missing.length ? panel('Where should they come?', missing.map(visit => about(visit) + editor(visit, last)).join(''), 'data-your-turn data-place-panel') : '') +
    (saved.length ? panel('Address for your visits', saved.map(visit => row(`${about(visit)}<p>${own(visit.place.address)}</p>${visit.place.directions ? `<p>${own(visit.place.directions)}</p>` : ''}
      <p class="muted">${visit.place.share_phone ? 'Your mobile number is shown too.' : 'Your mobile number is not shown.'}</p>
      <details><summary>Change the address</summary>${editor(visit, visit.place)}</details>
      ${quickForm('visits/place/remove', {request:visit.request_id}, 'Stop showing the address', 'The address was removed.', {confirm:'Remove this address? The professional will no longer see where to come.'})}`)).join(''), 'data-place-panel') : '');
}

// A professional's own choice, beside their open times.
export const phoneChoice = (profile, user) => panel('Your mobile number', user.phone
  ? `<p>${profile.phone_consent_at ? 'A family sees your number once a visit with them is booked, and until it is over.' : 'Only our team can see your number. You can also show it to a family once a visit with them is booked, so they can call you.'}</p>
    ${form('profile/phone', hidden({enabled:profile.phone_consent_at ? 'false' : 'true'}), profile.phone_consent_at ? 'Stop showing my number' : 'Show my number for booked visits', profile.phone_consent_at ? 'Only our team can see your number now.' : 'Families with a booked visit can now see your number.')}`
  : '<p>Add your number first. Only our team sees it unless you choose to show it.</p>' + form('account/phone', phoneField('', true), 'Save number', 'Your number was saved.'));

// Opened from a link the team sent (/#join=…). kind: join or sign_in.
export function linkDialog({kind, role, name}, token, policies) {
  if (kind === 'sign_in') return `<div class="entry-header"><h1 id="auth-title">Sign in</h1><button type="button" class="btn btn-ghost modal-close">Close</button></div>
    <p>Sign in as ${escape(name)} on this device. Any other device is signed out.</p>
    ${form('people/sign-in', hidden({token}), 'Sign in', 'Signed in.')}`;
  return `<div class="entry-header"><h1 id="auth-title">${role === 'family' ? 'Create your family account' : 'Create your professional account'}</h1><button type="button" class="btn btn-ghost modal-close">Close</button></div>
    <p>Our team made this link for you. You don’t need an email or a password.</p>
    ${form('people/join', hidden({token}) + field('Your name', 'name', name, 'text', 'required maxlength="80" autocomplete="name"') + policyConsent(policies), 'Create account', 'Account created.')}
    <small>You stay signed in on this device. If you change your phone, ask our team for a new link.</small>`;
}

// For the team. The message is ready to paste into WhatsApp or a text.
const messages = {
  join:{
    en:(name, link, days) => `Hello ${name}, this is GharSahyogi. Open this link to create your account. It is only for you, works once, and expires in ${days} days: ${link}`,
    hi:(name, link, days) => `नमस्ते ${name}, यह GharSahyogi है। अपना अकाउंट बनाने के लिए यह लिंक खोलें। यह सिर्फ़ आपके लिए है, एक ही बार चलेगा और ${days} दिन में बंद हो जाएगा: ${link}`
  },
  sign_in:{
    en:(name, link, hours) => `Hello ${name}, this is GharSahyogi. Open this link on your phone to sign in. It is only for you, works once, and expires in ${hours} hours: ${link}`,
    hi:(name, link, hours) => `नमस्ते ${name}, यह GharSahyogi है। साइन इन करने के लिए यह लिंक अपने फ़ोन पर खोलें। यह सिर्फ़ आपके लिए है, एक ही बार चलेगा और ${hours} घंटे में बंद हो जाएगा: ${link}`
  }
};
export const linkMessage = ({link, name, language, days, hours}) => (days ? messages.join : messages.sign_in)[language === 'hi' ? 'hi' : 'en'](name, link, days ?? hours);

const roles = {family:'Family', professional:'Professional'};
function peopleSection({people, waiting, search, more}) {
  return panel('Invite someone who doesn’t use email', `<p class="muted">Many cooks and nannies prefer their phone. Speak to them first, then send them a link. They agree to your terms themselves when they open it.</p>
      ${form('admin/people/invite', `<div class="rate-fields">${choice('Account for', 'role', [['professional', 'A professional'], ['family', 'A family']])}${choice('Language', 'language', [['hi', 'Hindi'], ['en', 'English']])}</div>` +
        field('Their name', 'name', '', 'text', 'required maxlength="80" autocomplete="off"') + field('Their mobile number', 'phone', '', 'tel', 'required maxlength="24" autocomplete="off"') +
        '<small>You get a message to paste into WhatsApp or a text. The link works once and expires after 7 days.</small>', 'Create link', 'Link created.')}`) +
    (waiting.length ? panel('Links not opened yet', waiting.map(item => row(`<div class="entry-header"><h3>${escape(item.name)} <small>${item.sign_in ? 'New sign-in link' : roles[item.role]}</small></h3></div>
      <p class="muted">${item.phone ? phoneLink(item.phone) + '. ' : ''}Made by ${escape(item.made_by)}. Expires ${at(item.expires)}.</p>
      ${quickForm('admin/people/revoke', {id:item.id}, 'Cancel link', 'Link cancelled.')}`)).join('')) : '') +
    panel('People without an email', `<form class="inline-lookup" data-people-lookup role="search"><label>Name or number<input name="search" type="search" maxlength="80" value="${escape(search)}"></label><button class="btn btn-secondary" type="submit">Find</button></form>
      ${people.map(item => row(`<div class="entry-header"><h3>${escape(item.name)} <small>${roles[item.role]}</small></h3></div>
        ${facts([['Mobile', phoneLink(item.phone)], ['Last active', at(item.last_seen_at) || 'Signed out']])}
        ${quickForm('admin/people/sign-in-link', {id:item.id}, 'Make a new sign-in link', 'Link created.', {confirm:`Make a new sign-in link for ${item.name}? Speak to them first. Anyone who opens it is signed in as them.`})}`)).join('') || empty(search ? 'Nobody matches.' : 'Nobody has joined with a link yet.')}
      ${more ? '<p class="muted">There are more. Search by name or number to find someone.</p>' : ''}`);
}
export const peopleSections = {'Invite people': {path:'admin/people', render:peopleSection}};
