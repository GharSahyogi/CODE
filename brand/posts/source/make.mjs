// Makes every post as a picture: Instagram (1080 x 1350) and WhatsApp status or Instagram story (1080 x 1920), English and Hindi.
// Usage: node brand/posts/source/make.mjs   (set CHROME_PATH to a copy of Chrome or Chromium if Chrome isn't installed)
import { mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { art } from '../../print/source/drawings.mjs';
import { posts } from './posts.mjs';

const at = path => fileURLToPath(new URL(path, import.meta.url)), data = (path, type) => `data:${type};base64,${readFileSync(at(path)).toString('base64')}`;
const css = `
@font-face{font-family:Fraunces;src:url(${data('../../fonts/fraunces.woff2', 'font/woff2')});font-weight:300 700}
@font-face{font-family:Fraunces;src:url(${data('../../fonts/fraunces-rupee.woff2', 'font/woff2')});font-weight:300 700;unicode-range:U+20B9}
@font-face{font-family:Jakarta;src:url(${data('../../fonts/jakarta.woff2', 'font/woff2')});font-weight:400 800}
@font-face{font-family:Jakarta;src:url(${data('../../fonts/jakarta-rupee.woff2', 'font/woff2')});font-weight:400 800;unicode-range:U+20B9}
@font-face{font-family:Devanagari;src:url(${data('../../fonts/devanagari.woff2', 'font/woff2')});font-weight:400 750;unicode-range:U+0900-097F,U+200C-200D}
*{box-sizing:border-box;margin:0;padding:0}
body{width:1080px;height:1350px;display:flex;flex-direction:column;align-items:center;padding:104px 92px 74px;text-align:center;color:#1a2421;font-family:Jakarta,Devanagari;-webkit-font-smoothing:antialiased}
body.tall{height:1920px;padding:270px 92px 330px}
.page{background:#fbfbf8}.cream{background:#fff5dc}.mint{background:#eaf4ee}.blush{background:#fceee8}.stone{background:#f4f3ee}.teal{background:#0e4d45;color:#fdfdfb}
h1{margin-inline:-32px;font:420 116px/1.05 Fraunces,Devanagari;letter-spacing:-.026em;word-spacing:.05em;text-wrap:balance}
p{margin-top:32px;max-width:840px;font-size:44px;font-weight:500;line-height:1.4;color:#525e5a;text-wrap:balance}
.teal p{color:#d5e4de}
.middle{flex:1;min-height:0;width:100%;display:flex;flex-direction:column;align-items:center;justify-content:center}
.art{flex:1;min-height:0;width:100%}
img.seal{flex:none;width:470px;height:470px}.tall img.seal{width:560px;height:560px}
svg.key{flex:none;width:800px}
.big{font:600 430px/1 Jakarta;letter-spacing:-.05em}.big+p{margin-top:48px;color:#1a2421;font-size:50px}
.words h1{font-size:112px}
ul{list-style:none;margin-top:64px;font:420 124px/1.32 Fraunces,Devanagari;letter-spacing:-.028em}
.list p{font-size:48px;margin:0;max-width:none;white-space:nowrap;color:#525e5a}
.logo{flex:none;display:flex;align-items:center;gap:17px;margin-top:30px;color:#0e4d45;font-weight:750;font-size:44px;line-height:1;letter-spacing:-.01em}
.teal .logo{color:#fdfdfb}.logo img{width:66px}
[lang=hi] :is(h1,ul){font-family:Devanagari,Jakarta}[lang=hi] :is(h1,p,ul){word-spacing:.06em}
[lang=hi] h1{font-size:94px;font-weight:500;line-height:1.38;letter-spacing:0}
[lang=hi] p{line-height:1.6}[lang=hi] ul{font-size:112px;font-weight:500;line-height:1.55;letter-spacing:0;margin-top:44px}
[lang=hi] .words h1{font-size:92px}`;
const html = (post, lang, tall) => {
  const { title, text, list } = post[lang], teal = post.ground === 'teal', p = text ? `<p>${text}</p>` : '';
  const logo = `<div class="logo" lang="en"><img src="${data(`../../logo/${teal ? 'mark-on-teal' : 'mark'}.svg`, 'image/svg+xml')}">GharSahyogi</div>`;
  const picture = post.art === 'seal' ? `<img class="seal" src="${data('../../print/source/seal.png', 'image/png')}">` : post.art ? art(post.art) : '';
  const body = post.big ? `<div class="middle"><div class="big">${post.big}</div>${p}</div>`
    : list ? `<div class="middle list">${p}<ul>${list.map(item => `<li>${item}</li>`).join('')}</ul></div>`
    : picture ? `<h1>${title}</h1>${p}<div class="middle">${picture}</div>`
    : `<div class="middle words"><h1>${title}</h1>${p}</div>`;
  return `<!DOCTYPE html><html lang="${lang}"><meta charset="utf-8"><style>${css}</style><body class="${post.ground}${tall ? ' tall' : ''}">${body}${logo}</body></html>`;
};

const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath:process.env.CHROME_PATH } : { channel:'chrome' });
const page = await browser.newPage();
for (const tall of [false, true]) for (const lang of ['en', 'hi']) {
  const folder = at(`../${tall ? 'whatsapp-status' : 'instagram'}/${lang === 'en' ? 'english' : 'hindi'}/`);
  mkdirSync(folder, { recursive:true });
  await page.setViewportSize({ width:1080, height:tall ? 1920 : 1350 });
  for (const post of posts) {
    await page.setContent(html(post, lang, tall));
    await page.evaluate(() => document.fonts.ready);
    const wrong = await page.evaluate(() => [...document.querySelectorAll('h1,p,li,.logo,.middle,.big')].filter(e => { const r = e.getBoundingClientRect(); return r.left < 60 || r.right > 1020 || r.bottom > innerHeight - 60 || e.scrollWidth > e.clientWidth + 1; }).map(e => e.className || e.tagName));
    if (wrong.length || await page.evaluate(() => document.documentElement.scrollHeight > innerHeight)) console.log('Check', post.id, lang, tall ? 'tall' : '', wrong.join(' '));
    await page.screenshot({ path:`${folder}${post.id}.png` });
  }
}
await browser.close();
