import { readFileSync } from 'node:fs';
import { publicPage, publicPaths } from '../public-pages.mjs';
import { fail, sendPublic } from './http.mjs';

const assets = new Map([
  ['/favicon.png', ['favicon.png','image/png']],
  ['/brand-mark.svg', ['brand-mark.svg','image/svg+xml']],
  ['/components.js', ['components.js','text/javascript; charset=utf-8']],
  ['/catalogue-view.js', ['catalogue-view.js','text/javascript; charset=utf-8']],
  ['/location.js', ['location.js','text/javascript; charset=utf-8']],
  ['/areas.js', ['areas.js','text/javascript; charset=utf-8']],
  ['/time-off.js', ['time-off.js','text/javascript; charset=utf-8']],
  ['/visits.js', ['visits.js','text/javascript; charset=utf-8']],
  ['/family-view.js', ['family-view.js','text/javascript; charset=utf-8']],
  ['/operations-view.js', ['operations-view.js','text/javascript; charset=utf-8']],
  ['/logo.webp', ['logo.webp','image/webp']],
  ['/icons/baby.svg', ['icons/baby.svg','image/svg+xml']],
  ['/icons/users.svg', ['icons/users.svg','image/svg+xml']],
  ['/icons/cooking-pot.svg', ['icons/cooking-pot.svg','image/svg+xml']],
  ['/icons/heart-handshake.svg', ['icons/heart-handshake.svg','image/svg+xml']],
  ['/icons/map-pin.svg', ['icons/map-pin.svg','image/svg+xml']],
  ['/icons/search.svg', ['icons/search.svg','image/svg+xml']],
  ['/icons/smartphone.svg', ['icons/smartphone.svg','image/svg+xml']],

  ...['team','childcare','cooking','companionship','face0','face1','face2','face3'].map(name => [`/care/${name}.webp`, [`care/${name}.webp`, 'image/webp']]),
  ['/care/jakarta.ttf', ['care/jakarta.ttf','font/ttf']],
  ['/care/flower.svg', ['care/flower.svg','image/svg+xml']],
  ['/homepage.css', ['homepage.css','text/css; charset=utf-8']],
  ['/homepage.js', ['homepage.js','text/javascript; charset=utf-8']],
  ['/design-system.css', ['design-system.css','text/css; charset=utf-8']],
  ['/', ['index.html','text/html; charset=utf-8']],
  ['/app.js', ['app.js','text/javascript; charset=utf-8']],
  ['/style.css', ['style.css','text/css; charset=utf-8']],
  ['/logo.png', ['logo.png','image/png']],
  ['/marketplace/home.jpg', ['marketplace/home.jpg','image/jpeg']],
  ['/metadata.js', ['metadata.js','text/javascript; charset=utf-8']],
  ['/services.js', ['services.js','text/javascript; charset=utf-8']],
  ['/founding-100', ['founding.html','text/html; charset=utf-8']],
  ['/founding.js', ['founding.js','text/javascript; charset=utf-8']],
  ['/founding-admin.js', ['founding-admin.js','text/javascript; charset=utf-8']],
  ['/founding.css', ['founding.css','text/css; charset=utf-8']],
  ['/founding-welcome.webp', ['founding-welcome.webp','image/webp']],
  ['/founding-closing.webp', ['founding-closing.webp','image/webp']],
  ['/founding-hamper.webp', ['founding-hamper.webp','image/webp']],
  ['/founding-family-reference.png', ['founding-family-reference.png','image/png']],
  ['/api-client.js', ['api-client.js','text/javascript; charset=utf-8']],
]);
const publicFile = name => new URL('../public/' + name, import.meta.url);

// Serves robots.txt, the sitemap, server-rendered public pages and static assets.
export function servePublic(req, res, path) {
  if (req.method === 'GET' && path === '/robots.txt') {
    res.setHeader('Content-Type', 'text/plain');
    res.end('User-agent: *\nAllow: /\nSitemap: https://gharsahyogi.in/sitemap.xml\n');
    return;
  }
  if (req.method === 'GET' && path === '/sitemap.xml') {
    res.setHeader('Content-Type', 'application/xml');
    res.end('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + publicPaths.map(route => '<url><loc>https://gharsahyogi.in' + route + '</loc></url>').join('') + '</urlset>');
    return;
  }
  if (req.method === 'GET' && publicPaths.includes(path)) {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    sendPublic(req, res, () => publicPage(path, readFileSync(publicFile('index.html'), 'utf8')), path);
    return;
  }
  const asset = req.method === 'GET' && assets.get(path);
  if (!asset) fail(404, 'Page unavailable.');
  res.setHeader('Content-Type',asset[1]);
  const readAsset = () => readFileSync(publicFile(asset[0]));
  if (/^(text\/|image\/svg|font\/ttf)/.test(asset[1])) sendPublic(req, res, readAsset, path);
  else res.end(readAsset());
}
