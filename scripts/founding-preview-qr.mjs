import QRCode from 'qrcode';
import {mkdir,writeFile} from 'node:fs/promises';
const url='https://gharsahyogi.in/founding-100';
await mkdir('output/founding',{recursive:true});
await QRCode.toFile('output/founding/founding-100-preview-qr.png',url,{width:1200,margin:4,errorCorrectionLevel:'Q'});
await writeFile('output/founding/founding-100-preview-qr.svg',await QRCode.toString(url,{type:'svg',margin:4,errorCorrectionLevel:'Q'}));
console.log('Generated campaign PREVIEW QR. This is not a household invitation. Target: '+url);
