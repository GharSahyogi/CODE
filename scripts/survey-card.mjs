// Makes the printed survey card in output/pdf: node scripts/survey-card.mjs
// A single 89 × 51 mm card for a print shop, ten to an A4 sheet with lines to cut along, and one full page with a large code.
import { mkdir, readFile } from 'node:fs/promises';
import { launch } from './browser.mjs';

const file = path => readFile(new URL('../public/' + path, import.meta.url));
const data = async (path, type) => `data:${type};base64,${(await file(path)).toString('base64')}`;
const [font, logo, code] = await Promise.all([data('care/anek-latin.woff2', 'font/woff2'), data('brand-mark.svg', 'image/svg+xml'), data('survey-qr.svg', 'image/svg+xml')]);
const card = `<article><div class="words">
  <p class="brand"><img src="${logo}" alt="">GharSahyogi</p>
  <h1>How does your home manage?</h1>
  <p>Scan and answer a short survey.<br><span lang="hi">स्कैन करें और छोटे सर्वे का जवाब दें।</span></p>
  <p class="visit">Visit ID <i></i></p></div>
  <div class="code"><img src="${code}" alt=""><p>gharsahyogi.in/survey</p></div></article>`;
const style = `@font-face { font-family:Anek; src:url("${font}"); font-weight:400 800; font-stretch:75% 100%; }
  * { box-sizing:border-box; margin:0; padding:0; } body { font:400 8pt/1.35 Anek, "Kohinoor Devanagari", "Noto Sans Devanagari", sans-serif; color:#201620; }
  article { display:grid; grid-template-columns:1fr 36mm; gap:2mm; width:89mm; height:51mm; padding:5mm 4mm 5mm 5mm; overflow:hidden; break-inside:avoid; }
  .words { display:flex; flex-direction:column; } .brand { display:flex; align-items:center; gap:1.5mm; font-size:11pt; font-weight:750; font-stretch:80%; line-height:1; } .brand img { width:7mm; height:7mm; }
  h1 { margin:3mm 0 1.5mm; color:#572145; font-size:15pt; font-weight:800; font-stretch:78%; line-height:1.02; }
  .visit { display:flex; align-items:end; gap:1.5mm; margin-top:auto; font-weight:650; } .visit i { flex:1; border-bottom:.3mm solid #201620; }
  .code { align-self:center; text-align:center; font-weight:650; } .code img { display:block; width:36mm; height:36mm; }`;
const sheet = `main { display:grid; grid-template-columns:89mm 89mm; justify-content:center; margin-top:21mm; } article { outline:.1mm dashed #9a9198; }`;

const poster = `<section><p class="brand"><img src="${logo}" alt="">GharSahyogi</p><h1>How does your home manage?</h1>
  <p>Scan and answer a short survey.<br><span lang="hi">स्कैन करें और छोटे सर्वे का जवाब दें।</span></p><img class="big" src="${code}" alt=""><p class="address">gharsahyogi.in/survey</p></section>`;
const page4 = `section { display:flex; flex-direction:column; align-items:center; justify-content:center; height:296mm; padding:15mm; text-align:center; font-size:18pt; }
  section .brand { gap:3mm; font-size:26pt; } section .brand img { width:17mm; height:17mm; } section h1 { margin:9mm 0 3mm; font-size:44pt; } .big { width:150mm; height:150mm; } .address { font-size:22pt; font-weight:650; }`;

const out = new URL('../output/pdf/', import.meta.url);
await mkdir(out, { recursive:true });
const browser = await launch();
try {
  const page = await browser.newPage();
  const print = async (name, body, extra, size) => {
    await page.setContent(`<!doctype html><meta charset="utf-8"><style>@page { margin:0 } ${style}${extra}</style><main>${body}</main>`);
    await page.evaluate(() => document.fonts.ready);
    await page.pdf({ path:new URL(name, out).pathname, printBackground:true, ...size });
  };
  await print('GharSahyogi-Survey-Card.pdf', card, '', { width:'89mm', height:'51mm' });
  await print('GharSahyogi-Survey-QR.pdf', poster, page4, { format:'A4' });
  await print('GharSahyogi-Survey-Cards-A4.pdf', card.repeat(10), sheet, { format:'A4' });
} finally { await browser.close(); }
