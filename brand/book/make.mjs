// Makes the brand book: brand/GharSahyogi-brand-book.pdf, A4 on its side.
// Usage: node brand/book/make.mjs   (set CHROME_PATH to a copy of Chrome or Chromium if Chrome isn't installed)
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { art } from '../print/source/drawings.mjs';

const at = path => fileURLToPath(new URL(path, import.meta.url)), data = (path, type) => `data:${type};base64,${readFileSync(at(path)).toString('base64')}`;
const svg = path => data(path, 'image/svg+xml'), browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath:process.env.CHROME_PATH } : { channel:'chrome' });
// Pictures of finished pieces, made smaller so that the book is easy to send.
const small = await browser.newPage();
const photo = async (path, width) => { await small.setContent(`<style>*{margin:0}img{display:block;width:${width}px}</style><img src="${data(path, 'image/png')}">`); return 'data:image/jpeg;base64,' + (await small.locator('img').screenshot({ type:'jpeg', quality:88 })).toString('base64'); };
const previews = Object.fromEntries(await Promise.all(['visiting-card-front', 'visiting-card-back', 'poster-hindi', 'poster-english', 'id-card-front-EXAMPLE', 'id-card-back'].map(name => [name, name])));
for (const name in previews) previews[name] = await photo(`../print/previews/${name}.png`, 900);
const feed = [];
for (const name of ['1-one-monthly-price', '2-four-checks', '3-japa-maid', '4-babysitter', '5-zero-first', '6-elderly-care', '7-three-answers', '8-never-your-pin', '9-right-person']) feed.push(await photo(`../posts/instagram/english/${name}.png`, 420));
const status = await photo('../posts/whatsapp-status/hindi/1-one-monthly-price.png', 560);
const seal = data('../print/source/seal.png', 'image/png');

const mark = { colour:svg('../logo/mark.svg'), teal:svg('../logo/mark-on-teal.svg'), one:svg('../logo/mark-one-colour.svg') };
const logo = (kind = 'colour', size = '') => `<span class="logo ${size}"><img src="${mark[kind]}" alt="">GharSahyogi</span>`;
const hi = text => `<span lang="hi">${text}</span>`;
const rows = (list, cls = '') => `<dl class="rows ${cls}">${list.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('')}</dl>`;

const colours = [
  ['Off-white', '#FBFBF8', 'Bare paper', 'The page. Most of everything is this.'],
  ['Ink', '#1A2421', '0 0 0 100', 'Headings and text.'],
  ['Teal', '#0E4D45', '90 40 65 45', 'The name, what is chosen, anything about our checks.'],
  ['Tangerine', '#F26B2B', '0 70 90 0', 'The main button, or the one thing to notice.'],
  ['Grey-green', '#525E5A', '0 0 0 75', 'Smaller text that supports a heading.'],
  ['Stamp yellow', '#FFCB52', '0 20 78 0', 'The stamp, only on teal.'],
  ['Brass', '#D99A2B', '12 42 95 2', 'Inside drawings. Never words or buttons.'],
  ['Red', '#A32A20', '22 95 100 14', 'Cancelling, errors and calling 112.'],
  ['Logo green', '#064B32', '92 40 85 45', 'The roof in the logo, nowhere else.'],
  ['Logo orange', '#E9611B', '2 75 100 0', 'The family in the logo, nowhere else.']
];
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)).join(', ');
// Each ink with its letter, so that nobody can misread the numbers.
const inks = text => /^\d/.test(text) ? text.split(' ').map((v, i) => 'CMYK'[i] + v).join('&nbsp; ') : text;
const services = [
  ['babysitting', 'Babysitter', 'बेबीसिटर', 'cream', 'Cream', '#FFF5DC', '0 3 15 0'],
  ['japa-maid', 'Japa maid', 'जापा मेड', 'blush', 'Blush', '#FCEEE8', '0 8 7 0'],
  ['elderly-care', 'Elderly care', 'बुज़ुर्गों की देखभाल', 'mint', 'Mint', '#EAF4EE', '9 0 8 0'],
  ['cooking', 'Cooking', 'खाना बनाना', 'stone', 'Stone', '#F4F3EE', '4 3 6 0']
];
const messages = [
  ['Introduction', 'Hello Meera ji, this is GharSahyogi. We’ve found someone for your home, and all four checks are complete. See their profile, then say yes or ask for someone else.', 'नमस्ते मीरा जी, यह GharSahyogi है। आपके घर के लिए हमें एक प्रोफ़ेशनल मिले हैं और उनकी चारों जाँच पूरी हैं। उनकी प्रोफ़ाइल देखें, फिर हाँ कहें या किसी और के लिए कहें।'],
  ['Running late', 'Sunita ji will reach you at 9:30 today, not 9:00. We’re sorry for the wait.', 'सुनीता जी आज 9:00 की जगह 9:30 बजे पहुँचेंगी। इंतज़ार के लिए माफ़ करें।'],
  ['Our mistake', 'No one came this morning. That was our mistake, and we’re sorry. Would you like a visit tomorrow at the same time?', 'आज सुबह कोई नहीं आया। यह हमारी गलती थी, माफ़ करें। क्या कल इसी समय विज़िट रखें?'],
  ['Cancelling', 'Your plan will stop on 14 January. Your visits continue until then. Thank you for having us in your home.', 'आपका प्लान 14 जनवरी को बंद होगा। तब तक विज़िट चलती रहेंगी। हमें अपने घर में जगह देने के लिए धन्यवाद।'],
  ['To a professional', 'Hello Sunita ji. A family in Sector 57 would like to meet you on Monday at 10 am. Would that suit you?', 'नमस्ते सुनीता जी। सेक्टर 57 का एक परिवार सोमवार सुबह 10 बजे आपसे मिलना चाहता है। क्या यह समय आपके लिए ठीक है?']
];

const lines = [['Help at home, on the days you need it.', 'घर पर मदद, जिन दिनों ज़रूरत हो।', 'Small spaces: visiting cards, app stores, bios.'], ['See the full price before you choose.', 'चुनने से पहले पूरी कीमत देखें।', 'Anything about plans and money.'], ['Four checks before you meet.', 'मिलने से पहले चार जाँच।', 'Anything about safety. Always say where to read what they can’t tell you.'], ['Let’s find the right person for your home.', 'आइए, आपके घर के लिए सही व्यक्ति ढूँढें।', 'The last line, next to a button.']];
const brief = `<p>You are making something for GharSahyogi, a home help service in Gurugram, India (gharsahyogi.in). Services: babysitter, japa maid, elderly care and cooking.</p>
    <p>Idea: families know who is coming, when, and what it costs. Main line: “Regular help at home, one monthly price.” In Hindi: “${hi('घर पर नियमित मदद, एक मासिक कीमत पर।')}”</p>
    <p>Voice: calm, plain, honest, respectful. Short sentences, facts first, no exclamation marks, no emoji. Say professional, plan, visit, four checks. Never say maid (except the service name “japa maid”), package, slot, guaranteed or 100% safe. In Hindi always use ${hi('आप')}. Don’t invent prices, ratings, reviews or customer numbers. Check the website before naming a service or a price.</p>
    <p>Look: lots of empty space, one idea, at most one bright thing. Background off-white #FBFBF8, or a soft colour: babysitter #FFF5DC, japa maid #FCEEE8, elderly care #EAF4EE, cooking #F4F3EE. Teal #0E4D45 for checks and safety, with off-white text. Text #1A2421, smaller text #525E5A. Tangerine #F26B2B only for the main button, with dark text. No shadows, gradients, glow or frames.</p>
    <p>Type: Fraunces, weight 420, for headings. Plus Jakarta Sans for everything else. Noto Sans Devanagari for Hindi.</p>
    <p>Pictures: one hand-inked drawing of a household object, with flat colour slipping slightly off the line. No people, no stock photos, no cartoon faces. Use the attached logo as it is.</p><p>What I need:</p>`;
const fromFile = 'To copy Hindi, use GharSahyogi-brand-text.txt. Hindi copied from a PDF can break.';

// [name in the contents, background, page]
const pages = [
  ['', 'page', `<div class="cover"><div>${logo('colour', 'big')}<h1>Brand book</h1><p class="lead">How we speak, how we look, and how people should feel about us.</p><p class="date">January 2027</p></div>${art('tea')}</div>`],
  ['The brand on one page', 'page', `<h2>The brand on one page</h2><div class="one">
    <div><h3>Our idea</h3><p class="say">You know who is coming, when, and what it costs.</p><h3>Our main line</h3><p class="say">Regular help at home, one monthly price.</p><p class="say-hi" lang="hi">घर पर नियमित मदद, एक मासिक कीमत पर।</p></div>
    <div><h3>We are</h3><p>Calm, plain, honest and respectful.</p><h3>We say</h3><p>Professional, plan, visit, four checks. Never maid, package, slot or “100% safe”.</p><h3>We look</h3><p>Mostly empty off-white. One idea, one ink drawing, one bright thing. No shadows, no stock families, no cartoon people.</p></div>
    <div><h3>Colours</h3><div class="dots">${[0, 1, 2, 3].map(i => `<span><i style="background:${colours[i][1]}"></i>${colours[i][0]}<br><b>${colours[i][1]}</b></span>`).join('')}</div><h3>Type</h3><p><span class="f">Fraunces</span> for headings.<br>Plus Jakarta Sans for the rest.<br>Noto Sans Devanagari for ${hi('हिन्दी')}.</p></div></div>`],
  ['The idea', 'stone', `<div class="two mid"><div class="name"><p lang="hi">घर</p><span>Ghar. Home.</span><p lang="hi">सहयोगी</p><span>Sahyogi. Someone who works alongside you.</span></div>
    <div><h2>Our name already says it</h2><p class="lead">A sahyogi is a partner in the work. So the person who comes is a professional, and the family gets a straight answer to three questions.</p><br>
    ${rows([['Who is coming', 'You see their completed checks, meet them and approve them.'], ['When they come', 'Regular days and times, agreed once and shown in your dashboard.'], ['What it costs', 'One price on the plan, before you choose. Nothing is due until you’ve approved your professional and accepted the terms.']], 'serif')}
    <p class="note">If a page, post or message doesn’t help with one of these three, it probably isn’t needed.</p></div></div>`],
  ['The brand image', 'page', `<h2>The brand image: a calm, well-run home</h2><p class="lead">What we want people to think after meeting us. These are targets. Nobody has said them yet, so never print them as reviews.</p>
    <div class="hopes"><p class="cream">“I knew the price and the person before I paid anything.”<span>A family</span></p><p class="mint">“They speak to me with respect, and my days are fixed.”<span>A professional</span></p><p class="blush">“They told me what their checks can’t tell me. So I believed the rest.”<span>A neighbour</span></p></div>
    <div class="worry">${[['Who will turn up?', 'Someone you have met and approved.'], ['What will it really cost?', 'The full price is on the plan.'], ['Can I trust them?', 'Four checks, and what each one can’t tell you.'], ['What if I want to stop?', 'You cancel from your dashboard and see your last day first.']].map(([a, b]) => `<p>${a}<b>${b}</b></p>`).join('')}</div>`],
  ['Personality', 'teal', `<h2>If GharSahyogi were a person</h2><div class="traits">${[['Calm', 'Says one thing at a time and leaves space around it. Never rushes you or counts down.'], ['Plain', 'Uses the words you would use at home. Gives the number, the day and the name.'], ['Honest', 'Says what isn’t included as clearly as what is. Admits what a check can’t promise.'], ['Respectful', 'Speaks to the family and the professional in the same way. Says “aap” to both.']].map(([a, b]) => `<div><h3>${a}</h3><p>${b}</p></div>`).join('')}</div>`],
  ['How we speak', 'page', `<h2>How we speak</h2><p class="lead">Short sentences. Facts first. One full stop does more than three exclamation marks.</p>
    <div class="table swap"><p><span>Not like this</span><span>Like this</span></p>${[['100% verified, fully safe maids!', 'We see their photo ID, home address, two references and police verification.'], ['Hurry, only 2 slots left!', 'Tell us your days, and we’ll look for someone who is free on them.'], ['Affordable packages for every budget', 'See the full price before you choose.'], ['Your maid has been assigned', 'We’ve found someone. Would you like to go ahead?'], ['Are you sure you want to leave us?', 'You’ll see your last day before you confirm.']].map(([a, b]) => `<p><s>${a}</s><b>${b}</b></p>`).join('')}</div>`],
  ['Our words', 'page', `<div class="two"><div><h2>Our words</h2><p class="lead">“Japa maid” stays as the name of the service, because that is what families call it. The person who comes is always “your professional”.</p><h3 class="gap">Promises we never make</h3><p>That someone is “100% safe”, “guaranteed” or “the best”. That help is instant. Ratings, customer numbers or reviews that we can’t show are true.</p></div>
    <div class="table words"><p><span>We say</span><span>We don’t say</span></p>${[['professional', 'maid, servant, bai, resource'], ['plan', 'package, deal, offer'], ['visit', 'slot, job'], ['ask for someone else', 'reject, return'], ['four checks', '100% safe, trusted, guaranteed'], ['older adult, parent', 'old people, patient'], ['choose a plan', 'raise a request, enquire now'], ['babysitter', 'nanny, ayah'], ['continence care', 'diaper duty, extra charge']].map(([a, b]) => `<p><b>${a}</b><span>${b}</span></p>`).join('')}</div></div>`],
  ['Our lines', 'stone', `<h2>Lines to use as they are</h2><p class="note">${fromFile}</p><div class="lines"><p class="main">Regular help at home,<br>one monthly price.<span lang="hi">घर पर नियमित मदद, एक मासिक कीमत पर।</span><small>The main line. Posters, leaflets and the first post.</small></p>
    ${lines.map(([a, b, c]) => `<p>${a}<span lang="hi">${b}</span><small>${c}</small></p>`).join('')}</div>`],
  ['Writing in Hindi', 'page', `<div class="two"><div><h2>Hindi is a first language here</h2></div>${rows([['Write it fresh', 'Start from what you want to say. Don’t translate the English word by word.'], ['Always ' + hi('आप'), `Never ${hi('तुम')}, for families and professionals. Add ${hi('जी')} after a first name.`], ['Everyday words', `Keep the English words people already say: ${hi('प्लान, विज़िट, प्रोफ़ेशनल')}.`], ['Our name', 'Stays in English letters: GharSahyogi. One word, capital G and S.'], ['One language each', 'Make a Hindi piece and an English piece. Don’t squeeze both onto one poster.'], ['A second reader', 'Someone who speaks Hindi at home reads it before it goes out.']])}</div>`],
  ['Messages', 'mint', `<h2>The same voice in a message</h2><p class="note">Ready to adapt. Names, times and places are made up. ${fromFile}</p><div class="table msgs">${messages.map(([a, b, c]) => `<p><b>${a}</b><span>${b}</span><span lang="hi">${c}</span></p>`).join('')}</div>`],
  ['The logo', 'page', `<h2>The logo</h2><p class="lead">A roof, two people and a hand that holds them both. The mark sits to the left of the name.</p><div class="clear"><div>${logo('colour', 'huge')}</div></div><p class="note centre">Keep half the height of the mark clear on every side. Smallest size: 24 px high on screen, 5 mm in print.</p>`],
  ['Logo versions', 'page', `<h2>Which logo to use</h2><div class="logos"><div class="stone">${logo('colour', 'mid')}<p>Colour. On off-white and all soft colours.</p></div><div class="teal">${logo('teal', 'mid')}<p>On teal. The roof and name turn off-white.</p></div><div class="mint">${logo('one', 'mid')}<p>One colour. Rubber stamps, bills, embroidery.</p></div><div class="cream"><img src="${mark.colour}" alt=""><p>Mark alone. Profile pictures and the app icon.</p></div><div class="teal"><img src="${seal}" alt=""><p>The stamp. Only beside our four checks, on teal.</p></div>
    <div class="plain"><h3>Please don’t</h3><p>Stretch, tilt, outline or recolour it.</p><p>Add a shadow or a glow.</p><p>Put it on tangerine or on a photo.</p><p>Type the name in another font.</p><p>Use the older logo with rounder lettering.</p></div></div>`],
  ['Colour', 'page', `<div class="two wide"><div><h2>One bright thing on a quiet page</h2><p class="lead">Mostly off-white. Teal for weight. Tangerine once.</p><div class="amounts"><i></i><i><u></u><u></u><u></u></i><i></i><i></i></div><p class="note">Roughly: 60 parts off-white, 22 soft colours, 13 teal, 5 tangerine.</p></div>
    <div class="table cols"><p><span></span><span>Screen</span><span>RGB</span><span>Print, CMYK</span></p>${colours.map(([name, hex, cmyk, job]) => `<p><span><i style="background:${hex}"></i><span><b>${name}</b><small>${job}</small></span></span><span>${hex}</span><span>${rgb(hex)}</span><span>${inks(cmyk)}</span></p>`).join('')}</div></div>`],
  ['Service colours', 'page', `<h2>Each service has its own soft colour</h2><div class="services">${services.map(([id, name, hindi, cls, colour, hex, cmyk]) => `<div class="${cls}">${art(id)}<h3>${name}</h3><p lang="hi">${hindi}</p><p>${colour}<br>${hex}<br>RGB ${rgb(hex)}<br>${inks(cmyk)}</p></div>`).join('')}</div>
    <div class="pairs"><p class="ok">Dark words on tangerine: easy to read, 5.2 to 1.</p><p class="no">White words on tangerine: too faint, 3.0 to 1.</p><p class="teal">Off-white words on teal: very clear, 9.5 to 1.</p></div>`],
  ['Type', 'stone', `<h2>Two typefaces, and one for Hindi</h2><div class="faces"><div><p class="f1">Four kinds of help for your home</p><p><b>Fraunces</b>, regular weight (420). Headings only. Close letters, lines 1.05 to 1.1 apart, never all capitals.</p></div><div><p class="f2">You pay nothing until you’ve approved your professional. ₹0</p><p><b>Plus Jakarta Sans</b>, medium (500) for text, bold (650 to 750) for the name or number that matters. Text, buttons, prices and the logo.</p></div><div><p class="f3" lang="hi">मिलने से पहले चार जाँच</p><p><b>Noto Sans Devanagari</b>, medium (500). All Hindi. Headings about four fifths of the English size, lines 1.4 to 1.6 apart.</p></div></div><p class="note">All three are free, for print too, at fonts.google.com. If a tool has none of them, use Georgia for headings and Arial for text.</p>`],
  ['Drawings', 'cream', `<div class="two mid flip"><div>${art('cooking')}</div><div><h2>Ink drawings of things found at home</h2><p class="lead">This is what people will remember us by. We draw the shawl on the bench, and leave the person to your imagination.</p><ul><li><b>One dark ink line</b>, slightly shaky, as if drawn by hand.</li><li><b>Flat colour that slips</b> a little outside its line, like an old printed matchbox.</li><li><b>Slanted ink strokes</b> for shade, on the right side.</li><li><b>A few flat strokes</b> below, so it stands on something.</li><li><b>Real objects from Indian homes.</b> Brass, cane, glass tumblers, cotton.</li><li><b>One drawing in a space.</b> Large, with nothing beside it.</li></ul></div></div>`],
  ['The set of drawings', 'page', `<h2>The seven we have</h2><div class="set">${[['babysitting', 'Babysitter'], ['japa-maid', 'Japa maid'], ['elderly-care', 'Elderly care, and the main line'], ['cooking', 'Cooking'], ['tea', 'Welcome and help'], ['key', 'Trust, closing pages, joining us']].map(([id, name]) => `<div>${art(id)}<p>${name}</p></div>`).join('')}<div><span class="teal"><img src="${seal}" alt=""></span><p>Our four checks</p></div></div>
    <div class="two brief"><div><h3>Asking for a new one</h3><p>Send this text with two of our drawings.</p><h3 class="gap">Photos</h3><p>Only to show a real professional, with their written permission. No stock families, no faces made by AI.</p></div><p>One household object or a small group, standing alone, no people and no background. Hand-inked outline in #16211E, slightly uneven. Flat fills in brass #D99A2B, yellow #F6C65B, tangerine #F26B2B, teal #0E4D45, sage #8FBFAB and off-white #FCFBF7, printed a little off the line to the upper right. Slanted ink strokes for shade on the right side. Four or five flat strokes underneath as the ground. No gradients, no shadows, no glow. SVG, square, 600 by 600.</p></div>`],
  ['Space, shape and sound', 'page', `<div class="two"><div><h2>Space, shape, movement and sound</h2></div>${rows([['Space', 'One idea in each space. If it feels full, take something out before making it smaller.'], ['Shape', 'Large panels have soft corners, 24 px. Buttons are fully round. No shadows, and no boxes inside boxes.'], ['Lines', 'Very faint, and only between rows. Never a frame around a block.'], ['Movement', 'Quick and quiet, under a third of a second. Nothing bounces, flashes or plays by itself.'], ['Sound', 'Small wooden taps, like a block set on a table. Use the same sound in videos.']], 'serif')}</div>`],
  ['In print', 'stone', `<h2>In print</h2><div class="print"><div class="cards"><img src="${previews['visiting-card-front']}" alt=""><img src="${previews['visiting-card-back']}" alt=""><p><b>Visiting card</b>, 89 × 51 mm. Logo and one line in front. A person’s card has their name first, then role and contacts.</p></div><div><img src="${previews['poster-hindi']}" alt=""><p><b>Poster</b>, A4 or A3. One line, one drawing, one QR code.</p></div><div class="ids"><span><img src="${previews['id-card-front-EXAMPLE']}" alt=""><img src="${previews['id-card-back']}" alt=""></span><p><b>ID card</b>, 54 × 85.6 mm. Only for people whose four checks are complete. The name here is made up.</p></div></div>`],
  ['Instagram and WhatsApp', 'page', `<div class="social"><div><h2>On Instagram and WhatsApp</h2><p class="lead">One sentence and one drawing.</p><ul><li><b>Rhythm.</b> Follow a soft colour with teal, then a plain one.</li><li><b>Logo</b> small, at the bottom centre.</li><li><b>Two languages.</b> English picture first, Hindi second.</li><li><b>Captions.</b> Two or three short sentences, then the link. Three hashtags at most.</li><li><b>Prices.</b> Not in pictures. They can change.</li><li><b>Only what is on sale.</b> If the website says “Prices coming soon”, don’t advertise it.</li></ul></div><div class="feed">${feed.map(f => `<img src="${f}" alt="">`).join('')}</div><img class="status" src="${status}" alt=""></div>`],
  ['Making something new', 'page', `<div class="two"><div><h2>Making something new</h2><ol><li>Choose one of the three: who, when or how much.</li><li>Write it in one sentence. Try our lines first.</li><li>Pick the background: the service’s soft colour, teal for checks and safety, off-white for the rest.</li><li>Add one drawing, or none.</li><li>Add the logo, and one bright thing if something must be pressed.</li><li>Take one thing out.</li></ol></div>
    <div class="table sizes"><p><span>Piece</span><span>Size</span><span>Heading size</span></p>${[['Instagram post', '1080 × 1350 px', '116 px, Hindi 94'], ['Status or story', '1080 × 1920 px', '116 px, Hindi 94'], ['Visiting card', '89 × 51 mm', '17 pt, a name 22 pt'], ['Poster', 'A4 or A3', '60 pt on A4, Hindi 56'], ['ID card', '54 × 85.6 mm', '19 pt for the name'], ['Website heading', 'Up to 1120 px wide', '42 to 82 px']].map(r => `<p><b>${r[0]}</b><span>${r[1]}</span><span>${r[2]}</span></p>`).join('')}<div class="note">For print: CMYK, letters turned into shapes, 3 mm extra on every side, and a paper proof first. On a status, keep words out of the top 250 px and bottom 330 px.</div></div></div>`],
  ['A brief to paste', 'mint', `<h2>A brief to paste</h2><p class="lead">Paste this for a designer or an AI tool, then add what you need at the end. Copy it from GharSahyogi-brand-text.txt, because Hindi copied from a PDF can break.</p><div class="paste">${brief}</div>`],
  ['Before anything goes out', 'page', `<div class="end">${art('key')}<h2>Before anything goes out</h2><p>Does it say who, when or how much?</p><p>Is every claim true today?</p><p>Would the professional be happy to read it?</p><p>Is there only one bright thing?</p><p>Can you take something out?</p></div>`]
];
const contents = `<div class="two"><div><h2>What’s inside</h2><p class="lead">These are the rules for everything we make. For services and prices, always check gharsahyogi.in first.</p></div><div class="contents">${pages.map(([name], i) => name ? `<a href="#p${i + 2}"><span>${name}</span><b>${i + 2}</b></a>` : '').join('')}</div></div>`;
pages.splice(1, 0, ['Contents', 'page', contents]);

const css = `
@font-face{font-family:Fraunces;src:url(${data('../fonts/fraunces.woff2', 'font/woff2')});font-weight:300 700}
@font-face{font-family:Jakarta;src:url(${data('../fonts/jakarta.woff2', 'font/woff2')});font-weight:400 800}
@font-face{font-family:Jakarta;src:url(${data('../fonts/jakarta-rupee.woff2', 'font/woff2')});font-weight:400 800;unicode-range:U+20B9}
@font-face{font-family:Devanagari;src:url(${data('../fonts/devanagari.woff2', 'font/woff2')});font-weight:400 750;unicode-range:U+0900-097F,U+200C-200D}
@page{size:1123px 794px;margin:0}
*{box-sizing:border-box;margin:0;padding:0}
body{color:#1a2421;font:500 16px/1.55 Jakarta,Devanagari;-webkit-print-color-adjust:exact}
section{position:relative;width:1123px;height:794px;padding:62px 72px 66px;overflow:hidden;break-after:page;display:flex;flex-direction:column}
section>footer{position:absolute;left:72px;right:72px;bottom:28px;display:flex;justify-content:space-between;color:#525e5a;font-size:12px}
.page{background:#fbfbf8}.cream{background:#fff5dc}.mint{background:#eaf4ee}.blush{background:#fceee8}.stone{background:#f4f3ee}.teal{background:#0e4d45;color:#fdfdfb}
section.teal>footer{color:#d5e4de}
h1,h2,h3{font-family:Fraunces,Devanagari;font-weight:420;letter-spacing:-.022em}
h1{font-size:92px;line-height:1.05}h2{font-size:45px;line-height:1.1;text-wrap:balance}h3{font-size:22px;line-height:1.25;letter-spacing:-.012em}
[lang=hi]{font-family:Devanagari,Jakarta;letter-spacing:0;word-spacing:.05em}
.lead{margin-top:14px;max-width:680px;color:#525e5a;font-size:17.5px;line-height:1.55;text-wrap:pretty}
.note{margin-top:18px;color:#525e5a}.centre{text-align:center}.gap{margin-top:34px}
ul,ol{list-style:none}
.logo{display:inline-flex;align-items:center;gap:.35em;color:#0e4d45;font:750 20px/1 Jakarta;letter-spacing:-.01em;white-space:nowrap}.logo img{width:1.5em}
.teal .logo{color:#fdfdfb}.logo.big{font-size:34px}.logo.mid{font-size:29px}.logo.huge{font-size:84px}
.two{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,7fr);gap:72px;flex:1;align-items:start}.two.mid{align-items:center}.two.flip{grid-template-columns:minmax(0,6fr) minmax(0,6fr);gap:52px}.two.wide{grid-template-columns:minmax(0,3.4fr) minmax(0,7fr);gap:44px}
.art{display:block;width:100%;height:auto}
.rows>div{padding:17px 0;border-top:1px solid rgb(26 36 33/10%)}.rows>div:first-child{border:0}.rows dt{font-weight:700;font-size:18px}.rows dd{color:#525e5a;font-size:17px}.rows.serif dt{font:420 24px/1.3 Fraunces;letter-spacing:-.015em}
.cover{flex:1;display:grid;grid-template-columns:1fr 1fr;gap:30px;align-items:center}.cover h1{margin-top:64px}.cover .date{margin-top:40px;color:#525e5a}
.contents{columns:2;column-gap:48px}.contents a{display:flex;justify-content:space-between;gap:16px;break-inside:avoid;padding:11px 0;color:inherit;text-decoration:none;font-size:16px}.contents b{color:#0e4d45}
.one{display:grid;grid-template-columns:1.25fr 1.1fr 1fr;gap:56px;margin-top:40px}.one h3{margin:0 0 6px;font:600 14px/1.4 Jakarta;letter-spacing:0;color:#525e5a}.one p+h3,.one div+h3{margin-top:30px}.one p{font-size:16px}.one .say{font:420 31px/1.18 Fraunces;letter-spacing:-.018em;text-wrap:balance}.one .say-hi{text-wrap:balance;margin-top:12px;font-size:21px;line-height:1.5;color:#0e4d45}.f{font:420 21px/1 Fraunces}
.dots{display:grid;grid-template-columns:1fr 1fr;gap:18px 12px;margin-top:10px;font-size:13.5px;line-height:1.45}.dots i{display:block;width:44px;height:44px;margin-bottom:8px;border-radius:50%}.dots span:first-child i{box-shadow:inset 0 0 0 1px #d9d9d1}
.name p{font-size:104px;font-weight:500;line-height:1.35;color:#0e4d45}.name span{display:block;margin-bottom:22px;color:#525e5a;font-size:16px}
.hopes{display:grid;grid-template-columns:1.15fr 1fr 1.25fr;gap:14px;margin-top:34px}.hopes p{display:flex;flex-direction:column;justify-content:space-between;gap:36px;padding:30px;border-radius:24px;font:420 26px/1.22 Fraunces;letter-spacing:-.014em}.hopes span{font:500 14px/1 Jakarta;letter-spacing:0;color:#525e5a}
.worry{display:grid;grid-template-columns:repeat(4,1fr);gap:30px;margin-top:42px}.worry p{color:#525e5a}.worry b{display:block;margin-top:4px;color:#1a2421}
.traits{flex:1;display:grid;grid-template-columns:1fr 1fr;gap:40px 96px;align-content:space-evenly;padding-bottom:20px}.traits h3{font-size:54px;letter-spacing:-.02em}.traits p{margin-top:8px;max-width:400px;color:#d5e4de;font-size:19px}
.table>p{display:grid;gap:0 28px;padding:11px 0;border-top:1px solid rgb(26 36 33/10%);align-items:start}.table>p:first-child{border:0;color:#525e5a}
.swap{margin-top:30px}.swap>p{grid-template-columns:4fr 7fr;padding:16px 0}.swap s{color:#525e5a;font-size:16px}.swap b{font:440 21px/1.35 Fraunces;letter-spacing:-.01em}
.words>p{grid-template-columns:1fr 1.25fr;font-size:17px;padding:14px 0}.words p span{color:#525e5a}
.lines{display:grid;grid-template-columns:1fr 1fr;gap:28px 72px;margin-top:26px}.lines p{font:440 24px/1.25 Fraunces;letter-spacing:-.014em}.lines span{display:block;margin-top:6px;font-size:18px;line-height:1.5;color:#0e4d45}.lines small{display:block;margin-top:6px;color:#525e5a;font:500 14.5px/1.5 Jakarta;letter-spacing:0}.lines .main{grid-column:1/-1;font-size:58px;font-weight:420;line-height:1.05;letter-spacing:-.026em}.main span{font-size:31px;margin-top:14px}
.msgs{margin-top:10px}.msgs>p{grid-template-columns:130px 1fr 1fr;padding:17px 0;font-size:16px;line-height:1.5}.msgs>p:first-child{color:inherit}.msgs [lang=hi]{line-height:1.65}
.clear{flex:1;display:grid;place-items:center;margin:26px 0 0;border-radius:24px;background:#f4f3ee}.clear>div{padding:57px;background:repeating-linear-gradient(-45deg,rgb(14 77 69/16%) 0 1.5px,transparent 1.5px 10px)}.clear .logo{background:#f4f3ee}
.logos{flex:1;display:grid;grid-template-columns:repeat(3,1fr);grid-template-rows:1fr 1fr;gap:14px;margin-top:26px}.logos>div{display:grid;grid-template-rows:1fr auto;place-items:center;padding:24px;border-radius:24px;text-align:center;font-size:14px}.logos>div>img{width:112px}.logos .teal>img{width:128px}.logos p{text-wrap:balance}.logos .plain{display:block;text-align:left;padding:22px 26px;font-size:15px}.logos .plain>*{width:100%;text-align:left}.plain p{margin-top:7px}
.amounts{display:grid;grid-template-columns:60fr 22fr 13fr 5fr;height:210px;margin-top:30px;border-radius:20px;overflow:hidden;border:1px solid #e4e4dc}.amounts i{display:grid;background:#fbfbf8}.amounts i:nth-child(3){background:#0e4d45}.amounts i:nth-child(4){background:#f26b2b}.amounts u:nth-child(1){background:#fff5dc}.amounts u:nth-child(2){background:#fceee8}.amounts u:nth-child(3){background:#eaf4ee}
.cols>p{grid-template-columns:1fr 72px 96px 136px;gap:0 12px;padding:8px 0;font-size:13.5px;align-items:center}.cols>p>span:first-child{display:flex;align-items:center;gap:14px}.cols i{flex:none;width:36px;height:36px;border-radius:50%}.cols>p:nth-child(2) i{box-shadow:inset 0 0 0 1px #d9d9d1}.cols b{display:block;font-size:15px;line-height:1.3}.cols small{display:block;font-size:12.5px;line-height:1.35;color:#525e5a}
.services{display:grid;grid-template-columns:repeat(4,1fr);margin-top:30px;border-radius:24px;overflow:hidden}.services>div{padding:22px 24px 24px;font-size:14px}.services h3{margin-top:12px}.services [lang=hi]{margin-bottom:8px;color:#0e4d45}
.pairs{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin-top:16px}.pairs p{padding:18px 22px;border-radius:18px;font-weight:600}.ok,.no{background:#f26b2b}.no{color:#fff}
.faces{flex:1;display:grid;align-content:space-evenly}.faces p:last-child{margin-top:6px;color:#525e5a}.faces p b{color:#1a2421}.f1{font:420 74px/1.05 Fraunces;letter-spacing:-.03em;white-space:nowrap}.f2{font-size:33px;line-height:1.3;letter-spacing:-.012em}.f3{font-size:54px;line-height:1.4}
section ul{margin-top:20px}ul li{margin-top:10px;font-size:15.5px}
.set{display:grid;grid-template-columns:repeat(7,1fr);gap:16px;margin-top:26px;text-align:center;font-size:13px;line-height:1.4}.set>div{display:grid;grid-template-rows:132px auto;align-items:center}.set>div>p{margin-top:8px;align-self:start}.set span{display:grid;place-items:center;height:124px;border-radius:18px}.set img{width:92px}
.brief{flex:none;margin-top:42px}.brief>p{font-size:16.5px;line-height:1.65}
.print{flex:1;display:grid;grid-template-columns:1.12fr 1fr 1.36fr;gap:44px;margin-top:56px;align-items:start}.print img{display:block;width:100%}.print p{margin-top:14px;font-size:14px;color:#525e5a}.print b{color:#1a2421}.cards img{border-radius:8px}.cards img+img{margin-top:14px}.ids span{display:grid;grid-template-columns:1fr 1fr;gap:14px}.ids img{border-radius:11px}
.social{flex:1;display:grid;grid-template-columns:1fr 396px 208px;gap:32px;align-items:center}.social h2{font-size:38px}.social li{font-size:14.5px;margin-top:9px}.feed{display:grid;grid-template-columns:repeat(3,1fr);gap:5px}.feed img,.status{display:block;width:100%}.feed img{outline:1px solid #ecece5}.status{border-radius:16px;outline:1px solid #e4e4dc}
ol{margin-top:26px;counter-reset:n}ol li{position:relative;padding:0 0 14px 34px;font-size:16px;counter-increment:n}ol li::before{content:counter(n);position:absolute;left:0;font:420 22px/1.1 Fraunces;color:#0e4d45}
.sizes>p{grid-template-columns:1.05fr 1fr 1.15fr;padding:17px 0}
.paste{margin-top:22px;padding:26px 34px;border-radius:24px;background:#fdfdfb;font-size:15px;line-height:1.5}.paste p+p{margin-top:10px}
.end{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center}.end .art{width:300px}.end h2{margin:26px 0 20px}.end p{font:440 21px/1.75 Fraunces}`;
const book = `<!DOCTYPE html><html lang="en-IN"><head><meta charset="utf-8"><title>GharSahyogi brand book</title><style>${css}</style></head><body>${pages.map(([name, ground, body], i) => `<section class="${ground}" id="p${i + 1}">${body}${i ? `<footer><span>GharSahyogi brand book</span><span>${i + 1}</span></footer>` : ''}</section>`).join('')}</body></html>`;
const page = await browser.newPage({ viewport:{ width:1123, height:794 } });
await page.setContent(book);
await page.evaluate(() => document.fonts.ready);
const over = await page.evaluate(() => [...document.querySelectorAll('section')].flatMap(s => { const b = s.getBoundingClientRect(); return [...s.querySelectorAll('*:not(svg *):not(footer):not(footer *)')].filter(e => { const r = e.getBoundingClientRect(); return r.right > b.right - 60 || r.bottom > b.bottom - 50 || e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).display !== 'inline'; }).slice(0, 3).map(e => `${s.id} ${e.tagName}.${e.className} ${Math.round(e.getBoundingClientRect().bottom - b.top)}`); }));
if (over.length) console.log('Too big:', over.join(' | '));
await page.pdf({ path:at('../GharSahyogi-brand-book.pdf'), width:'1123px', height:'794px', printBackground:true, preferCSSPageSize:true, tagged:true, outline:true });
console.log(pages.length + ' pages');

// The words again as plain text, because Hindi copied from a PDF loses letters.
const plain = html => html.replace(/<\/p>\s*/g, '\n\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim();
writeFileSync(at('../GharSahyogi-brand-text.txt'), `GHARSAHYOGI BRAND TEXT
The words from the brand book, safe to copy in English and Hindi.


A BRIEF TO PASTE
For a designer or an AI tool. Add what you need at the end, and attach the logo.

${plain(brief)}


OUR LINES

Regular help at home, one monthly price.
घर पर नियमित मदद, एक मासिक कीमत पर।
Use: the main line. Posters, leaflets and the first post.

${lines.map(([a, b, c]) => `${a}\n${b}\nUse: ${c}`).join('\n\n')}


MESSAGES
Names, times and places are made up.

${messages.map(([a, b, c]) => `${a}\n${b}\n${c}`).join('\n\n')}


COLOURS

${colours.map(([name, hex, cmyk, job]) => `${name}: ${hex}, RGB ${rgb(hex)}, ${plain(inks(cmyk))}. ${job}`).join('\n')}
${services.map(([, name, , , colour, hex, cmyk]) => `${colour}: ${hex}, RGB ${rgb(hex)}, ${plain(inks(cmyk))}. ${name}.`).join('\n')}
`);
await browser.close();
