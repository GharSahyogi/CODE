// Which language this device uses. A cookie keeps the choice so the server can send pages in it, and the
// account keeps it too so emails, notifications and other devices match. Administrators work in English.
export const language = () => document.documentElement.lang === 'hi' ? 'hi' : 'en';
const chosen = () => document.cookie.match(/(?:^|; )lang=(en|hi)(?:;|$)/)?.[1];
const remember = value => { document.cookie = `lang=${value}; Path=/; Max-Age=31536000; SameSite=Lax${location.protocol === 'https:' ? '; Secure' : ''}`; };

const servedInHindi = language() === 'hi';
let restore;
let translated = text => text;
// For the browser's own question boxes, and for text we put into a field. The page itself is watched.
export const say = text => translated(text);

async function showHindi() {
  const { inHindi, watchPage } = await import('./translate.js');
  translated = inHindi;
  restore = watchPage();
}
export async function startLanguage() {
  // A shared link such as /?lang=hi has done its work once the page is here.
  const address = new URL(location.href);
  if (address.searchParams.has('lang')) {
    address.searchParams.delete('lang');
    history.replaceState(history.state, '', address);
  }
  // Without the translations the page still works, in English.
  if (language() === 'hi') await showHindi().catch(() => {});
}

// Each language is written in itself, so people can find their own.
export const languageLink = name => language() === 'hi'
  ? `<a class="${name}" href="?lang=en" lang="en" hreflang="en" translate="no" data-language="en">English</a>`
  : `<a class="${name}" href="?lang=hi" lang="hi" hreflang="hi" translate="no" data-language="hi">हिन्दी</a>`;

// Brings the account and this device together after signing in. What was chosen on this device wins.
export async function matchAccount(api, user) {
  // The menu makes its own switch each time it is drawn.
  const switches = [...document.querySelectorAll('[data-language]')].filter(link => !link.closest('#nav'));
  for (const link of switches) link.hidden = user.role === 'admin';
  if (user.role === 'admin') {
    if (language() === 'hi') { remember('en'); location.reload(); }
    return;
  }
  const here = chosen();
  if (here && here !== (user.language ?? 'en')) await api('account/language', { language:here }).catch(() => {});
  else if (!here && user.language === 'hi') {
    remember('hi');
    await showHindi().catch(() => {});
    for (const link of switches) link.outerHTML = languageLink(link.className);
  }
}
// currentUser: () => the signed-in account, if any.
export function setupLanguage(api, currentUser) {
  document.addEventListener('click', async event => {
    const link = event.target.closest('[data-language]');
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    remember(link.dataset.language);
    if (currentUser()) await api('account/language', { language:link.dataset.language }).catch(() => {});
    // Preserve open controls and unsaved input when the English source is already on the device.
    if (!servedInHindi && !document.querySelector('[data-own="legal"],[data-own="hindi"]')) {
      if (link.dataset.language === 'hi') await showHindi();
      else {
        restore?.();
        translated = text => text;
      }
      for (const item of document.querySelectorAll('[data-language]')) item.outerHTML = languageLink(item.className);
      return;
    }
    // The dashboard has no address of its own.
    if (document.querySelector('#main > .workspace')) history.replaceState(null, '', '/#dashboard');
    location.reload();
  });
}
