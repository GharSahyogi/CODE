// Notifications on this device. Nothing is asked for until the person presses the button.
const saved = 'notifications';
const decode = text => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), letter => letter.charCodeAt(0));
const encode = buffer => btoa(String.fromCharCode(...new Uint8Array(buffer))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const read = () => { try { return JSON.parse(localStorage.getItem(saved)) ?? {}; } catch { return {}; } };
const write = value => { try { localStorage.setItem(saved, JSON.stringify(value)); } catch { /* Private windows may refuse. */ } };
const apple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

export const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
// on, off, blocked (refused in the browser), install (iPhones need the site on the Home Screen) or unsupported.
export function pushState(user) {
  if (!supported()) return apple() && !installed() ? 'install' : 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  return Notification.permission === 'granted' && read().user === user.id ? 'on' : 'off';
}
export const dismissed = user => read().later === user.id;
export const notNow = user => write({...read(), later:user.id});

export const startWorker = () => 'serviceWorker' in navigator ? navigator.serviceWorker.register('/sw.js') : Promise.reject(new Error('unsupported'));
const describe = subscription => ({endpoint:subscription.endpoint, keys:{p256dh:encode(subscription.getKey('p256dh')), auth:encode(subscription.getKey('auth'))}});
async function subscribe(api) {
  await startWorker();
  const registration = await navigator.serviceWorker.ready;
  const {key} = await api('push/key');
  let subscription = await registration.pushManager.getSubscription();
  // Tied to an older site key, so it would never be delivered.
  if (subscription?.options?.applicationServerKey && encode(subscription.options.applicationServerKey) !== key) { await subscription.unsubscribe(); subscription = null; }
  subscription ??= await registration.pushManager.subscribe({userVisibleOnly:true, applicationServerKey:decode(key)});
  await api('push/on', describe(subscription));
  return subscription;
}
const patience = () => Number(sessionStorage.getItem('push-patience')) || 20_000; // Shorter in the browser check.
export async function turnOn(api, user) {
  if (await Notification.requestPermission() !== 'granted') throw new Error('Notifications weren’t allowed. You can change this in your browser’s settings for this site.');
  // The browser signs up with its own push service here, which can stall on a poor connection.
  const slow = new Promise((_, stop) => setTimeout(() => stop(new Error('slow')), patience()));
  try { await Promise.race([subscribe(api), slow]); }
  catch (error) { throw error.status ? error : new Error(error.message === 'slow' ? 'This is taking longer than usual. Check your connection, then try again.' : 'This browser couldn’t turn on notifications. Check your connection and try again.'); }
  write({user:user.id});
}
export async function turnOff(api) {
  const registration = await navigator.serviceWorker?.getRegistration();
  const subscription = await registration?.pushManager.getSubscription();
  if (subscription) {
    await api('push/off', {endpoint:subscription.endpoint}).catch(() => {});
    await subscription.unsubscribe();
  }
  const {user, ...rest} = read();
  write(rest);
}
export async function testPush(api) {
  const registration = await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.getSubscription();
  if (!subscription) throw new Error('Turn on notifications on this device first.');
  await api('push/test', {endpoint:subscription.endpoint});
}
// Signing out must never wait for the browser's notification service, which can hang. The site stops sending
// to this device as soon as the session ends, so this only tidies up, and only if there is something to tidy.
export async function forgetDevice() {
  if (!read().user) return;
  const {user, ...rest} = read();
  write(rest);
  const tidy = async () => (await (await navigator.serviceWorker?.getRegistration())?.pushManager?.getSubscription())?.unsubscribe();
  await Promise.race([tidy().catch(() => {}), new Promise(done => setTimeout(done, 1500))]);
}
// Tells the site that this device still wants notifications. Quiet if it cannot.
export async function confirmPush(api, user) {
  if (pushState(user) !== 'on') return;
  try { await subscribe(api); } catch { /* The next visit tries again. */ }
}

const how = {
  install:'<p>On an iPhone or iPad, add GharSahyogi to your Home Screen first: tap Share, then “Add to Home Screen”. Open it from there and turn on notifications.</p>',
  blocked:'<p>Notifications are blocked for this site. Allow them in your browser’s settings, then come back here.</p>',
  unsupported:'<p>This browser can’t show notifications. Try Chrome, or keep update emails on.</p>'
};
const button = (action, label, variant = 'primary') => `<button type="button" class="btn btn-${variant}" data-action="${action}">${label}</button>`;
export function pushSettings(user) {
  const state = pushState(user);
  if (state === 'on') return `<p>This device gets a notification for each update.</p><div class="actions">${button('push-test', 'Send a test', 'secondary')}${button('push-off', 'Turn off on this device', 'ghost')}</div>`;
  if (state === 'off') return `<p>Get a notification on this device for each update. Messages never include names or addresses.</p>${button('push-on', 'Turn on notifications')}`;
  return how[state];
}
const reasons = {professional:'Families are waiting when they ask for you. Get a notification so you can answer quickly.', family:'Find out as soon as a professional answers or a visit changes.', admin:'Find out about new requests, payments and urgent safety concerns as they happen.'};
// A short invitation on the dashboard, until it is answered.
export function pushInvitation(user) {
  const state = pushState(user);
  if (dismissed(user) || !['off', 'install'].includes(state)) return '';
  return `<section class="panel push-invitation"><div><h2>Don’t miss a message</h2><p>${reasons[user.role]}</p>${state === 'install' ? how.install : ''}</div>
    <div class="actions">${state === 'off' ? button('push-on', 'Turn on notifications') : ''}${button('push-later', 'Not now', 'ghost')}</div></section>`;
}
