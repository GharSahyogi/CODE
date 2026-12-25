// Backups the team keeps itself (src/business/copies.mjs).
import { dateText, empty, escape, facts, field, form, panel } from './components.js';

const kinds = {daily:'Daily', upgrade:'Before an update', returned:'Put back by your team'};
const clock = new Intl.DateTimeFormat('en-IN', {day:'numeric', month:'short', year:'numeric', hour:'numeric', minute:'2-digit', timeZone:'Asia/Kolkata'});
const secret = (label, name, extra = '') => field(label, name, '', 'password', `required ${extra}`);
const passphrase = 'autocomplete="off" minlength="14" maxlength="200"';

function copiesSection({last, here}) {
  return panel('Keep a copy somewhere else', `<p>${last ? `Last downloaded on ${dateText(last)}.` : 'Nobody has downloaded one yet.'}</p>
      <p>The server’s own backups are on the same disk as the site. If that disk or the hosting account is lost, they go too. Download a copy each week and keep it away from the server.</p>
      ${form('admin/copies/make', secret('New passphrase', 'passphrase', passphrase) + '<small>At least 14 characters. Four or five random words work well. Write it down and keep it apart from the file. Without it, nobody can open the backup, and it can’t be reset.</small>' +
        secret('Type the passphrase again', 'again', passphrase) + secret('Your account password', 'password', 'autocomplete="current-password"') +
        '<small>The file holds everyone’s personal details. All administrators are told when one is downloaded.</small>', 'Download backup', 'Backup downloaded. Check that it opens.')}`) +
    panel('Check a backup, or put one back', `<p class="muted">Checking changes nothing. Do it the first time, so you know the file and passphrase work.</p>
      ${form('admin/copies/return', '<label>Backup file<input type="file" name="file" accept=".gsbackup" required></label>' + secret('Its passphrase', 'passphrase', passphrase) + secret('Your account password', 'password', 'autocomplete="current-password"') +
        '<label class="check"><input type="checkbox" name="keep"> Also put it on this server, ready to restore</label>', 'Check backup', 'The backup opens.')}
      <div data-copy-result role="status"></div>`) +
    panel('On this server', here.length ? `<ul class="plain-list">${here.map(item => `<li>${clock.format(item.time)}, ${kinds[item.kind].toLowerCase()} <small class="file-name">${escape(item.name)}</small></li>`).join('')}</ul>` : empty('No backups here yet. The first is made within an hour of the site starting.'));
}
export const copiesSections = {Backups: {path:'admin/copies', render:copiesSection}};

export const copyResult = ({made, users, name}) => `<h3>This backup opens</h3>${facts([['Made', clock.format(made)], ['Accounts', String(users)]])}
  ${name ? `<p>It is on the server. Nothing has changed yet. To go back to it:</p><ol><li>In Railway, set <strong>RESTORE_BACKUP</strong> to <span class="file-name">${escape(name)}</span> and deploy.</li><li>Sign in with your password from that time, and check recent records.</li><li>Remove the variable.</li></ol><p><strong>Anything saved after this backup was made will be gone.</strong></p>` : ''}`;

async function answer(response) {
  if (response.ok) return response;
  throw new Error((await response.json().catch(() => ({}))).error || 'Something went wrong. Please try again.');
}
export async function downloadCopy(body) {
  return (await answer(await fetch('/api/admin/copies/make', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)}))).blob();
}
// The length of the details, the details, then the file.
export async function returnCopy({file, ...details}) {
  const text = new TextEncoder().encode(JSON.stringify(details));
  const length = new DataView(new ArrayBuffer(4));
  length.setUint32(0, text.length);
  return (await answer(await fetch('/api/admin/copies/return', {method:'POST', headers:{'Content-Type':'application/octet-stream'}, body:new Blob([length.buffer, text, file])}))).json();
}
