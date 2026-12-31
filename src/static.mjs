import { readdirSync, readFileSync, statSync } from 'node:fs';
import { notFoundPage, publicPage, publicPagePaths } from '../public-pages.mjs';
import { translatePage } from '../public/translate.js';
import { fail, prefersHindi, sendPublic } from './http.mjs';

const assets = new Map([
  ['/favicon.png', ['favicon.png','image/png']],
  ['/brand-mark.svg', ['brand-mark.svg','image/svg+xml']],
  ['/components.js', ['components.js','text/javascript; charset=utf-8']],
  ['/catalogue-view.js', ['catalogue-view.js','text/javascript; charset=utf-8']],
  ['/location.js', ['location.js','text/javascript; charset=utf-8']],
  ['/areas.js', ['areas.js','text/javascript; charset=utf-8']],
  ['/checks.js', ['checks.js','text/javascript; charset=utf-8']],
  ['/support.js', ['support.js','text/javascript; charset=utf-8']],
  ['/time-off.js', ['time-off.js','text/javascript; charset=utf-8']],
  ['/visits.js', ['visits.js','text/javascript; charset=utf-8']],
  ['/family-view.js', ['family-view.js','text/javascript; charset=utf-8']],
  ['/business-labels.js', ['business-labels.js','text/javascript; charset=utf-8']],
  ['/policy-text.js', ['policy-text.js','text/javascript; charset=utf-8']],
  ['/site-data.js', ['site-data.js','text/javascript; charset=utf-8']],
  ['/agreement-terms.js', ['agreement-terms.js','text/javascript; charset=utf-8']],
  ['/agreements-view.js', ['agreements-view.js','text/javascript; charset=utf-8']],
  ['/push.js', ['push.js','text/javascript; charset=utf-8']],
  ['/routines-view.js', ['routines-view.js','text/javascript; charset=utf-8']],
  ['/copies-view.js', ['copies-view.js','text/javascript; charset=utf-8']],
  ['/sign-in-view.js', ['sign-in-view.js','text/javascript; charset=utf-8']],
  ['/cover-view.js', ['cover-view.js','text/javascript; charset=utf-8']],
  ['/contact-view.js', ['contact-view.js','text/javascript; charset=utf-8']],
  ['/feedback-view.js', ['feedback-view.js','text/javascript; charset=utf-8']],
  ['/money-view.js', ['money-view.js','text/javascript; charset=utf-8']],
  ['/people-view.js', ['people-view.js','text/javascript; charset=utf-8']],
  ['/language.js', ['language.js','text/javascript; charset=utf-8']],
  ['/translate.js', ['translate.js','text/javascript; charset=utf-8']],
  ['/hindi.js', ['hindi.js','text/javascript; charset=utf-8']],
  ['/sw.js', ['sw.js','text/javascript; charset=utf-8']],
  ['/manifest.webmanifest', ['manifest.webmanifest','application/manifest+json']],
  ['/offline.html', ['offline.html','text/html; charset=utf-8']],
  ...['app-icon-192','app-icon-512','app-icon-maskable','apple-touch-icon','app-badge'].map(name => [`/${name}.png`, [name + '.png', 'image/png']]),
  ['/care-view.js', ['care-view.js','text/javascript; charset=utf-8']],
  ['/business-sections.js', ['business-sections.js','text/javascript; charset=utf-8']],
  ['/business-view.js', ['business-view.js','text/javascript; charset=utf-8']],
  ['/operations-view.js', ['operations-view.js','text/javascript; charset=utf-8']],
  ['/logo.webp', ['logo.webp','image/webp']],
  ['/icons/baby.svg', ['icons/baby.svg','image/svg+xml']],
  ['/icons/users.svg', ['icons/users.svg','image/svg+xml']],
  ['/icons/milk.svg', ['icons/milk.svg','image/svg+xml']],
  ['/icons/cooking-pot.svg', ['icons/cooking-pot.svg','image/svg+xml']],
  ['/icons/heart-handshake.svg', ['icons/heart-handshake.svg','image/svg+xml']],
  ['/icons/map-pin.svg', ['icons/map-pin.svg','image/svg+xml']],
  ['/icons/search.svg', ['icons/search.svg','image/svg+xml']],
  ['/icons/smartphone.svg', ['icons/smartphone.svg','image/svg+xml']],

  ...['babysitting-book','babysitting-drawing','japa-maid-wide','japa-maid','cooking-stove','cooking-rotis','companionship-wide','elderly-walk','square-babysitting','square-japa-maid','square-cooking','square-elderly-care'].map(name => [`/care/${name}.webp`, [`care/${name}.webp`, 'image/webp']]),
  ['/care/flowers.svg', ['care/flowers.svg','image/svg+xml']],
  ['/care/anek-latin.woff2', ['care/anek-latin.woff2','font/woff2']],
  ['/care/anek-rupee.woff2', ['care/anek-rupee.woff2','font/woff2']],
  ['/homepage.css', ['homepage.css','text/css; charset=utf-8']],
  ['/date-picker.js', ['date-picker.js','text/javascript; charset=utf-8']],
  ['/picker.js', ['picker.js','text/javascript; charset=utf-8']],
  ['/planner.js', ['planner.js','text/javascript; charset=utf-8']],
  ['/homepage.js', ['homepage.js','text/javascript; charset=utf-8']],
  ['/slides.js', ['slides.js','text/javascript; charset=utf-8']],
  ['/design-system.css', ['design-system.css','text/css; charset=utf-8']],
  ['/', ['index.html','text/html; charset=utf-8']],
  ['/app.js', ['app.js','text/javascript; charset=utf-8']],
  ['/style.css', ['style.css','text/css; charset=utf-8']],
  ['/logo.png', ['logo.png','image/png']],
  ['/marketplace/home.jpg', ['marketplace/home.jpg','image/jpeg']],
  ['/metadata.js', ['metadata.js','text/javascript; charset=utf-8']],
  ['/services.js', ['services.js','text/javascript; charset=utf-8']],
  ['/survey.js', ['survey.js','text/javascript; charset=utf-8']],
  ['/survey-questions.js', ['survey-questions.js','text/javascript; charset=utf-8']],
  ['/survey-second.js', ['survey-second.js','text/javascript; charset=utf-8']],
  ['/surveys.js', ['surveys.js','text/javascript; charset=utf-8']],
  ['/survey-2-qr.svg', ['survey-2-qr.svg','image/svg+xml']],
  ['/survey-2-qr.png', ['survey-2-qr.png','image/png']],
  ['/survey-earlier.js', ['survey-earlier.js','text/javascript; charset=utf-8']],
  ['/survey-view.js', ['survey-view.js','text/javascript; charset=utf-8']],
  ['/survey.css', ['survey.css','text/css; charset=utf-8']],
  ['/survey-qr.svg', ['survey-qr.svg','image/svg+xml']],
  ['/survey-qr.png', ['survey-qr.png','image/png']],
  ['/founding.js', ['founding.js','text/javascript; charset=utf-8']],
  ['/founding-admin.js', ['founding-admin.js','text/javascript; charset=utf-8']],
  ['/founding.css', ['founding.css','text/css; charset=utf-8']],
  ['/founding-welcome.webp', ['founding-welcome.webp','image/webp']],
  ['/founding-closing.webp', ['founding-closing.webp','image/webp']],
  ['/founding-hamper.webp', ['founding-hamper.webp','image/webp']],
  ['/api-client.js', ['api-client.js','text/javascript; charset=utf-8']],
]);
const week = 'public, max-age=604800';
for (const name of ['scenes','compare','experience','sounds']) assets.set('/'+name+'.js',[name+'.js','text/javascript']);
for (const name of ['fraunces','plus-jakarta-sans','hindi']) assets.set('/care/'+name+'.woff2',['care/'+name+'.woff2','font/woff2']);
const audio = '../node_modules/@anaarsonist/ruido/dist/';
for (const name of readdirSync(new URL('../public/'+audio, import.meta.url))) {
  if (/^(index|chunk-[A-Z0-9]+)\.js$/.test(name)) assets.set('/ruido/'+name,[audio+name,'text/javascript']);
}
const publicFile = name => new URL('../public/' + name, import.meta.url);

// Pages come in the language chosen on this device. A link such as /services?lang=hi chooses it, so a Hindi page
// can be shared.
function pageLanguage(req, res) {
  const asked = req.url.match(/[?&]lang=(hi|en)(?:&|$)/)?.[1];
  if (!asked) return prefersHindi(req) ? 'hi' : 'en';
  res.setHeader('Set-Cookie', `lang=${asked}; Path=/; Max-Age=31536000; SameSite=Lax${process.env.COOKIE_SECURE === '1' ? '; Secure' : ''}`);
  return asked;
}
let missing = {}; // The Hindi "page not found", kept so that broken links cost nothing.

// Serves robots.txt, the sitemap, server-rendered public pages and static assets.
export function servePublic(req, res, path, site = () => ({})) {
  // Nanny services joined babysitting, so saved links and search results still work.
  if (req.method === 'GET' && path === '/services/nanny') {
    res.writeHead(301, {Location:'/services/babysitting' + new URL(req.url, 'http://localhost').search});
    res.end();
    return;
  }
  if (req.method === 'GET' && path === '/robots.txt') {
    res.setHeader('Content-Type', 'text/plain');
    res.end('User-agent: *\nAllow: /\nSitemap: https://gharsahyogi.in/sitemap.xml\n');
    return;
  }
  if (req.method === 'GET' && path === '/sitemap.xml') {
    res.setHeader('Content-Type', 'application/xml');
    res.end('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + publicPagePaths(site()).map(route => '<url><loc>https://gharsahyogi.in' + route + '</loc></url>').join('') + '</urlset>');
    return;
  }
  const template = publicFile('index.html');
  const html = {version:() => statSync(template).mtimeMs, read:() => readFileSync(template, 'utf8')};
  const details = req.method === 'GET' && !assets.has(path) || path === '/' ? site() : null;
  if (req.method === 'GET' && details && publicPagePaths(details).includes(path)) {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    const hindi = pageLanguage(req, res) === 'hi';
    const shown = hindi ? site(true) : details;
    const page = () => publicPage(path, html.read(), shown);
    sendPublic(req, res, {key:path + (hindi ? ' hi' : ''), version:html.version() + JSON.stringify(shown), vary:'Cookie', content:() => hindi ? translatePage(page()) : page()});
    return;
  }
  if (req.method === 'GET' && ['/survey', '/survey-2', '/founding-100'].includes(path)) {
    const file = publicFile(path === '/founding-100' ? 'founding.html' : path.slice(1) + '.html');
    const hindi = pageLanguage(req, res) === 'hi';
    const page = () => readFileSync(file, 'utf8');
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    sendPublic(req, res, {key:path + (hindi ? ' hi' : ''), version:statSync(file).mtimeMs, vary:'Cookie', content:() => hindi ? translatePage(page()) : page()});
    return;
  }
  const asset = req.method === 'GET' && assets.get(path);
  if (!asset) {
    // People following a broken link get a page; everything else keeps the JSON error.
    if (req.method !== 'GET' || !req.headers.accept?.includes('text/html')) fail(404, 'Page unavailable.');
    res.statusCode = 404;
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    const page = notFoundPage(html.read(), details ?? {});
    if (pageLanguage(req, res) !== 'hi') return res.end(page);
    if (missing.page !== page) missing = { page, hindi:translatePage(page) };
    res.end(missing.hindi);
    return;
  }
  const [name, type] = asset;
  const file = publicFile(name);
  res.setHeader('Content-Type', type);
  // Code and pages revalidate on every visit so a deploy shows up at once. Fonts and images are kept for a week.
  sendPublic(req, res, {key:path, version:statSync(file).mtimeMs, content:() => readFileSync(file),
    compress:/^(text\/|image\/svg)/.test(type), cacheControl:/^(font|image)\//.test(type) ? week : 'no-cache'});
}
