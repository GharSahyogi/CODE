// Draws the survey's QR code: node scripts/survey-qr.mjs
import { writeFile } from 'node:fs/promises';
import QRCode from 'qrcode';

const link = 'https://gharsahyogi.in/survey';
const look = { errorCorrectionLevel:'Q', margin:4 };
await writeFile(new URL('../public/survey-qr.svg', import.meta.url), await QRCode.toString(link, { ...look, type:'svg', width:300 }));
await writeFile(new URL('../public/survey-qr.png', import.meta.url), await QRCode.toBuffer(link, { ...look, width:1200 }));
