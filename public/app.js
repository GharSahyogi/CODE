const main = document.querySelector('#main');
const nav = document.querySelector('#nav');
const notice = document.querySelector('#notice');
const landing = main.innerHTML;
const statuses = {
  submitted: 'Submitted', requested: 'Introduction requested', accepted: 'Accepted',
  declined: 'Declined', connected: 'Connected', cancelled: 'Cancelled'
};
let user;
let categories = ['Babysitting', 'Nanny services', 'Cooking', 'Elderly care'];
let preferredCategory = '';
let timer;
const escape = value => String(value ?? '').replace(/[&<>"']/g, character => ({
  '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
})[character]);
const money = value => new Intl.NumberFormat('en-IN', { style:'currency', currency:'INR', maximumFractionDigits:0 }).format(value);
function notify(message) {
  notice.textContent = message;
  notice.hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => { notice.hidden = true; }, 4500);
}
async function api(path, body) {
  const response = await fetch('/api/' + path, body === undefined ? {} : {
    method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify(body)
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Please try again.');
  return result;
}
function workspace(title, content, isAuth = false) {
  main.innerHTML = `<section class="workspace ${isAuth ? 'auth' : ''}"><h1 tabindex="-1">${escape(title)}</h1>${content}</section>`;
  main.querySelector('h1').focus();
}
function field(label,name,value='',type='text',extra='') {
  return `<label>${label}<input name="${name}" type="${type}" value="${escape(value)}" ${extra}></label>`;
}
function category(value) {
  return `<label>Service<select name="category" required>${categories.map(item =>
    `<option ${item === value ? 'selected' : ''}>${escape(item)}</option>`).join('')}</select></label>`;
}
function form(path, fields, label, message) {
  return `<form data-api="${path}" data-message="${message}">${fields}<p class="error" role="alert" hidden></p><button>${label}</button></form>`;
}
function auth(role) {
  const register = Boolean(role);
  const description = register
    ? 'Create an account to take part in the GharSahyogi pilot.'
    : 'Access your GharSahyogi dashboard.';
  const fields = (register ? `<input type="hidden" name="role" value="${role}">
    ${field('Your name','name','','text','required maxlength="80" autocomplete="name"')}` : '') +
    field('Email','email','','email','required maxlength="254" autocomplete="email"') +
    field('Password','password','','password',`required minlength="12" maxlength="128" autocomplete="${register ? 'new-password' : 'current-password'}"`) +
    (register ? '<small>Use at least 12 characters.</small>' : '');
  workspace(register ? (role === 'family' ? 'Join as a family' : 'Join as a professional') : 'Sign in',
    `<p class="muted">${description}</p><div class="panel">${form(register ? 'register' : 'login',fields,register ? 'Create account' : 'Sign in','Signed in.')}</div>
    <div class="actions">${register ? '<button class="text-button" data-action="login">Already have an account? Sign in</button>' :
      '<button class="text-button" data-action="family">Join as a family</button><button class="text-button" data-action="professional">Join as a professional</button>'}</div>`, true);
}
const badge = status => `<span class="status">${escape(statuses[status] || status)}</span>`;
const row = content => `<article class="row">${content}</article>`;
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
    field('Days and times needed','schedule','','text','required maxlength="180"') +
    field('Budget in ₹','budget','','number','required min="0" max="1000000"') +
    '<label>Additional details<textarea name="details" maxlength="1200"></textarea></label><small>Keep names of children, home addresses and medical details out of this form.</small>';
  return panel('Request support', form('requirements',fields,'Submit request','Request submitted.')) +
    panel('Your requests', data.requirements.map(item => row(requirement(item) +
      (['connected','cancelled'].includes(item.status) ? '' : action('Cancel request','requirements/cancel',item.id))
    )).join('') || empty('Your requests will appear here.')) +
    panel('Introductions',data.enquiries.map(item => row(enquiry(item) +
      (['accepted','connected'].includes(item.status) ? `<p>${escape(item.professional_name)}</p>` : '')
    )).join('') || empty('Introductions will appear here when the team finds a potential match.'));
}
function professional(data) {
  const p = data.profile ?? {};
  const fields = category(p.category) +
    field('City and locality or PIN code','locality',p.locality,'text','required maxlength="100"') +
    field('Years of experience','experience',p.experience,'number','required min="0" max="80"') +
    field('Skills and languages','skills',p.skills,'text','required maxlength="450"') +
    field('Days and times available','availability',p.availability,'text','required maxlength="180"') +
    field('Expected charges in ₹','charges',p.charges,'number','required min="0" max="1000000"') +
    `<label class="check"><input type="checkbox" name="visible" ${p.visible || !data.profile ? 'checked' : ''}> Consider my profile for introductions</label>
    <label class="check"><input type="checkbox" name="consent" required> I consent to GharSahyogi using these details to review my profile and facilitate introductions.</label>`;
  return panel('Your professional profile',(data.profile ? badge(p.approved ? 'Profile approved' : 'Awaiting profile review') : '') +
    form('profile',fields,'Save profile','Profile saved for review.')) +
    panel('Introduction requests',data.enquiries.map(item => row(enquiry(item) + `<p>Budget ${money(item.budget)}</p>` +
      (item.status === 'requested' ? `<div class="actions">${action('Accept','enquiries/respond',item.id,'data-status="accepted"')}
      ${action('Decline','enquiries/respond',item.id,'data-status="declined"')}</div>` : '')
    )).join('') || empty('Introduction requests will appear here.'));
}
function admin(data) {
  return panel('Review professional profiles',data.professionals.map(p => row(`<h3>${escape(p.name)}</h3>
    ${badge(p.approved ? 'Profile approved' : 'Awaiting profile review')}
    <p>${escape(p.category)} · ${escape(p.locality)} · ${p.experience} years</p>
    <p>${escape(p.skills)} · ${escape(p.availability)} · ${money(p.charges)}</p>
    <p>${p.visible ? 'Open to introductions' : 'Profile paused'} · ${escape(p.email)}</p>
    ${action(p.approved ? 'Remove profile approval' : 'Approve profile','admin/review',p.user_id,`data-approved="${!p.approved}"`)}`
  )).join('') || empty('No profiles awaiting review.')) +
  panel('Family requests', data.requirements.map(item => {
    const matches = data.professionals.filter(p => p.approved && p.visible && p.category === item.category &&
      p.locality.toLowerCase() === item.locality.toLowerCase());
    const fields = `<input type="hidden" name="id" value="${item.id}"><label>Professional<select name="professional" required>
      ${matches.map(p => `<option value="${p.user_id}">${escape(p.name)} · ${escape(p.availability)} · ${money(p.charges)}</option>`).join('')}</select></label>`;
    return row(requirement(item) + `<p>Family account · ${escape(item.family_name)} · ${escape(item.family_email)}</p>` +
      (['submitted','declined'].includes(item.status)
        ? (matches.length ? form('admin/introduce',fields,'Request introduction','Introduction requested.') : empty('No approved profiles in this service and locality.'))
        : ''));
  }).join('') || empty('No family requests yet.')) +
  panel('Introductions',data.enquiries.map(item => row(enquiry(item) + `<p>${escape(item.professional_name)}</p>` +
    (item.status === 'accepted' ? action('Mark as connected','admin/connect',item.id) : '')
  )).join('') || empty('No introductions yet.'));
}
async function refresh() {
  const session = await api('session');
  ({user,categories} = session);
  nav.innerHTML = user ? '<button class="secondary" data-action="dashboard">Dashboard</button><button class="text-button" data-action="logout">Sign out</button>' :
    '<a href="/#services">Services</a><button class="secondary" data-action="login">Sign in</button>';
}
async function dashboard() {
  const data = await api('dashboard');
  const render = {family,professional,admin}[user.role];
  workspace(user.role === 'admin' ? 'Pilot administration' : 'Welcome, ' + user.name,
    `<div class="dashboard-grid">${render(data)}</div>`);
}
document.addEventListener('click', async event => {
  const button = event.target.closest('button[data-action],button[data-api]');
  if (!button) return;
  button.disabled = true;
  try {
    const {action: intent, category: selected, api: path, id,status,approved} = button.dataset;
    if (path) {
      await api(path,{id,status,approved:approved === 'true'});
      await dashboard();
      notify('Saved.');
    } else if (intent === 'logout') {
      await api('logout',{});
      await refresh();
      main.innerHTML = landing;
      notify('Signed out.');
    } else if (intent === 'dashboard' || user) {
      preferredCategory = selected || preferredCategory;
      await dashboard();
    } else {
      preferredCategory = selected || preferredCategory;
      auth(intent === 'login' ? null : intent);
    }
  } catch (error) { notify(error.message); }
  finally { button.disabled = false; }
});
document.addEventListener('submit', async event => {
  const form = event.target.closest('form[data-api]');
  if (!form) return;
  event.preventDefault();
  const submit = form.querySelector('button');
  const error = form.querySelector('.error');
  const body = Object.fromEntries(new FormData(form));
  for (const input of form.querySelectorAll('input[type=checkbox]')) body[input.name] = input.checked;
  submit.disabled = true;
  error.hidden = true;
  try {
    await api(form.dataset.api,body);
    if (['login','register'].includes(form.dataset.api)) await refresh();
    await dashboard();
    notify(form.dataset.message);
  } catch (failure) { error.textContent = failure.message; error.hidden = false; }
  finally { submit.disabled = false; }
});
try {
  await refresh();
  if (user && !location.hash) await dashboard();
} catch (error) { notify(error.message); }
