// Draws each survey's QR code: node scripts/survey-qr.mjs
import { writeFile } from 'node:fs/promises';
import QRCode from 'qrcode';
import { surveys } from '../public/surveys.js';

const look = { errorCorrectionLevel:'Q', margin:4 };
for (const { path, code } of surveys) {
  const link = 'https://gharsahyogi.in' + path;
  await writeFile(new URL(`../public/${code}.svg`, import.meta.url), await QRCode.toString(link, { ...look, type:'svg', width:300 }));
  await writeFile(new URL(`../public/${code}.png`, import.meta.url), await QRCode.toBuffer(link, { ...look, width:1200 }));
}
