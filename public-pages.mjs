import { policyHtml, policyKinds } from './public/policy-text.js';
import { metadata } from './public/metadata.js';
import { contactForm } from './public/contact-view.js';
import { escape } from './public/components.js';
import { homepage } from './homepage.mjs';
import { services } from './public/services.js';
import { plansPage, serviceDirectory, servicePage } from './public/catalogue-view.js';

// What the site does today, shown until the founder publishes reviewed policies (src/business/policy-drafts.mjs).
// Only describe what the code does. Anything the founder still has to decide is named as undecided.
const privacyText = `<h2>What we collect</h2>
<ul><li><strong>Your account:</strong> your name, email and hashed password. If you sign in with Google or Apple, we store the account number and email they give us, and never see that password. If you sign in with a mobile number, we store the number.</li>
<li><strong>Families:</strong> the service, area, days, budget and duties you tell us, the address for your visits, and an optional photo, birthday and preferences.</li>
<li><strong>Professionals:</strong> your profile, the areas and times you work, your rate, time off, and the result of our checks.</li>
<li><strong>Using the service:</strong> introductions, visits, agreements, payment records and receipts, support messages, safety reports and what families tell us about how it is going.</li>
<li><strong>Messages from the Help page:</strong> your name, your email or mobile number, and what you write.</li>
<li><strong>Household survey:</strong> your answers, and your society or sector and visit ID if you give them. If you choose to leave your details, we also keep your name, where you live, and your mobile number and email if you give them, with your answers, and use them to contact you about our services. Only our team can see them.</li>
<li><strong>Founding 100 members:</strong> the name, mobile number, email, address, area and card details you give us, online or through our team.</li>
<li><strong>Your devices:</strong> the type of browser and device you sign in with, so you can see and sign out each one.</li></ul>
<p>We never ask for card numbers or a UPI PIN.</p>
<h2>Why we use it</h2>
<p>To run your account, find and introduce professionals, arrange visits, keep payment records, answer messages and keep people safe. We don’t sell your data, and the site has no advertising or tracking cookies.</p>
<h2>Who sees it</h2>
<ul><li><strong>Our team</strong>, to run the service.</li>
<li><strong>Professionals</strong> read the duties you write before they accept. Duties sent before this was added stay with our team. They see your name and address only while a visit is booked.</li>
<li><strong>Families</strong> who are signed in see a professional’s profile, and their open times, only if that professional agreed to each.</li>
<li><strong>Mobile numbers</strong> are seen only by our team, unless you choose to show yours to someone you have a booked visit with.</li>
<li><strong>Safety reports</strong> are read by you and our team. We don’t show a report to the person it’s about.</li>
<li><strong>Companies that work for us</strong> host the site, send our emails, and send sign-in codes by text.</li></ul>
<h2>Checks on professionals</h2>
<p>We record which checks our team completed, the type of document seen, the date and who checked it. We don’t store ID numbers or copies of documents. Families see that a check was completed and when, not which document was used. Deleting an account removes these records.</p>
<h2>What is kept on your device</h2>
<p>A cookie keeps you signed in, and another remembers your language. Your browser also remembers the area you chose and the days you ticked in the planner.</p>
<p>If you let your browser share your location, we use it once to fill in your area. We send the position, rounded to about 100 metres and without anything about you, to OpenStreetMap to get the area’s name. We don’t save the position with your account.</p>
<p>Notifications are off until you turn them on. Your browser’s own service delivers them, for example Google for Chrome or Apple for Safari. Each message is encrypted, so that service can’t read it, and none include names or addresses. Signing out turns them off.</p>
<h2>How long we keep it</h2>
<!-- retention -->
<p>You can delete your account from Account settings. That removes your sign-in, contact details, profile and support messages. Past subscription and visit records stay without your name. Receipts keep the name they were issued to, and safety reports are kept. Backup copies can hold older data until they are replaced.</p>
<h2>Your choices</h2>
<ul><li>Correct your details, or download a copy of your data, from Account settings.</li>
<li>Turn update emails and notifications off at any time.</li>
<li>Stop showing your profile or open times in the directory.</li>
<li>Ask us to delete a message you sent from the Help page, or your survey answers and details.</li></ul>
<h2>Questions about your data</h2>
<!-- contact -->`;
const termsText = `<h2>Subscriptions and introductions</h2>
<p>We introduce families to people who offer babysitting, japa maid care, cooking and elderly care. An introduction goes ahead only when both sides agree. We can’t promise that someone will be available.</p>
<h2>What we don’t do</h2>
<ul><li>Elderly care is non-medical. We don’t provide nursing, medicine or treatment.</li>
<li>We don’t provide emergency help. If someone is in danger, call 112.</li>
<li>Our checks reduce risk but can’t guarantee how someone will behave. Meet in person before work begins.</li></ul>
<h2>Prices and payments</h2>
<p>Choosing a plan is free. Nothing is owed until you accept terms that show the price and what they include. The site doesn’t take card or online payments. You pay the way your agreement says, our team confirms it, and you get a receipt.</p>
<h2>Changing or cancelling</h2>
<p>You can ask for a new visit time or a replacement from your schedule. A booked visit stays in place until you accept the new time. A replacement depends on who is available.</p>
<p>You can cancel from your dashboard, and your last day follows the notice in the terms you accepted.</p>
<h2>What we ask of families</h2>
<ul><li>Describe the work, your home and any risks honestly.</li>
<li>Treat professionals with respect, and give them safe conditions.</li>
<li>Don’t ask for work outside what was agreed.</li></ul>
<h2>What we ask of professionals</h2>
<ul><li>Keep your profile, documents and availability true and up to date.</li>
<li>Arrive on time, do the agreed work, and tell us at once if you can’t.</li>
<li>Never share a family’s private information.</li></ul>
<h2>Your account</h2>
<p>Keep your password to yourself. You can delete your account at any time from Account settings.</p>
<h2>What is not settled yet</h2>
<p>Our rules for refunds, guaranteed replacements and responsibility for loss or damage are pending approval. We’ll publish them here. Until then, ask us before you accept an agreement if any of these matter to you.</p>
<h2>Questions</h2>
<!-- contact -->`;

const pilotInformation = {
  '/how-it-works': ['How it works', 'From choosing a plan to your first visit, and how to stop.', '<ol class="step-list"><li><h2>Choose a plan</h2><p>Pick a service and a plan. The price, visits and notice are on it. Tell us your days, area and the duties you need help with.</p></li><li><h2>We find your professional</h2><p>Our team looks for someone who serves your area and is free on your days. You can also browse professionals and choose one yourself.</p></li><li><h2>You approve them</h2><p>See their completed checks, then say yes or ask for someone else.</p></li><li><h2>Start your month</h2><p>Accept the terms, then the professional sets regular days and you accept once. Add your address, which only our team and that professional can see.</p></li></ol><h2>Changing or stopping</h2><p>From your schedule, you can ask for a new time or a replacement. To stop, choose Cancel subscription on your dashboard. You’ll see your last day before you confirm.</p><p class="pilot-note">Before an introduction, our team sees the professional’s original photo ID, confirms their address, contacts two references and sees a police verification document. Checks can’t guarantee how someone will behave, so meet in person before work begins.</p><a class="btn btn-primary" href="/plans">Choose a plan</a>'],
  '/join': ['Join as a professional', 'Share your caregiving or cooking experience and set your own availability.', '<h2>Share your experience and availability</h2><p>Create a profile for babysitting, japa maid care, cooking or non-medical elderly care. You choose whether to be considered for introductions and whether families can see your approved profile in the directory.</p><h2>What we need to check</h2><fieldset class="join-list"><legend class="visually-hidden">Our checks</legend>' + ['Photo ID','Home address','Two references','Police verification'].map(label=>`<label><input type="checkbox">${label}</label>`).join('') + '</fieldset><p>Before your first introduction, our team will ask to see your original photo ID, proof of where you live and a police verification document from the last 12 months. We’ll also contact two references. We don’t keep copies or ID numbers.</p><button class="btn btn-primary" data-action="professional">Create professional account</button>'],
  '/help': ['Help and contact', 'Write to us, with or without an account.', '<p class="emergency">We don’t monitor messages for emergencies. If someone is in danger, call 112.</p><h2>Send us a message</h2><p>You don’t need an account.</p>' + contactForm() + '<details class="help-question"><summary>Check your subscription</summary><p>Sign in to see your visits, payments and anything that needs your decision.</p></details><details class="help-question"><summary>Cancel your subscription</summary><p>Open your dashboard and choose Cancel subscription. You’ll see your last day before you confirm.</p></details><details class="help-question"><summary>If you have an account</summary><p>Families and professionals can message us from the Support section of their dashboard, about a visit, attendance or anything else. Replies appear there and in Updates.</p></details><details class="help-question"><summary>Report a safety concern</summary><p>Use Safety on your dashboard, or the link on any visit. Only our team can read it.</p></details><button class="btn btn-primary" data-action="login">Sign in to your account</button>'],
  '/privacy': ['Privacy information', 'What we collect, why, who sees it and the choices you have.', privacyText],
  '/terms': ['Service terms', 'What you can expect from us, and what we ask of you.', termsText]
};
export const publicPaths = ['/', '/plans', '/services', ...services.map(s => '/services/' + s.id), ...Object.keys(pilotInformation)];
// Policies the founder has published replace the pilot wording, or add a page.
const published = site => Object.fromEntries(Object.entries(site.policies ?? {}).map(([kind, policy]) => {
  const { title, path, lead } = policyKinds[kind];
  const since = new Intl.DateTimeFormat('en-IN', { dateStyle:'long', timeZone:'Asia/Kolkata' }).format(policy.published_at);
  // The team's own Hindi, for readers who chose it. Nothing in it is translated again.
  if (policy.hindi) return [path, [title, lead, `<p class="muted">लागू: ${new Intl.DateTimeFormat('hi-IN', { dateStyle:'long', timeZone:'Asia/Kolkata' }).format(policy.published_at)}</p>${policyHtml(policy.hindi)}`]];
  return [path, [title, lead, `<p class="muted">In effect since ${since}.</p>${policyHtml(policy.body)}`]];
}));
const inHindi = (site, path) => Object.entries(site.policies ?? {}).some(([kind, policy]) => policyKinds[kind].path === path && policy.hindi);
export const publicPagePaths = (site = {}) => [...new Set([...publicPaths, ...Object.keys(published(site))])];

// Business details, policy links and the published data every page needs.
function withSite(html, site) {
  const { business = {}, policies = {}, plans = [], areas = [], limited = false, direct = false, phone = false } = site;
  const contact = [business.legal_name, business.address, [business.phone, business.email].filter(Boolean).join(', '), business.support_hours,
    business.registration && `Registration number ${business.registration}`, business.tax_number && `GST number ${business.tax_number}`].filter(Boolean);
  if (contact.length) html = html.replace('One Platform.</p></div>', () => `One Platform.</p><address>${contact.map(line => `<span>${escape(line)}</span>`).join('')}</address></div>`);
  const extra = Object.keys(policies).map(kind => policyKinds[kind]).filter(({ path }) => !publicPaths.includes(path));
  if (extra.length) html = html.replace('<a href="/terms">Terms</a></nav>', () => `<a href="/terms">Terms</a>${extra.map(({ path, title }) => `<a href="${path}">${title}</a>`).join('')}</nav>`);
  return html.replace('</head>', () => `<script type="application/json" id="site-data">${JSON.stringify({ plans, areas, ...(limited ? { limited } : {}), ...(extra.length ? { pages: extra } : {}), ...(direct ? { direct } : {}), ...(phone ? { phone } : {}) }).replaceAll('<', '\\u003c')}</script></head>`);
}

const emailLink = email => `<a href="mailto:${escape(email)}">${escape(email)}</a>`;
const reachUs = ({ phone, email }) => [phone && `<a href="tel:${escape(phone.replace(/[^\d+]/g, ''))}">${escape(phone)}</a>`, email && emailLink(email)].filter(Boolean).join(' or ');
const monthsText = count => `${count} ${count === 1 ? 'month' : 'months'}`;
// The parts of the starting policies that follow the founder's settings.
function fillInformation(text, { business = {}, retention = {} }) {
  const kept = [retention.requests && `We clear what was written in a closed subscription, and its address, after ${monthsText(retention.requests)}.`,
    retention.support && `We clear answered messages after ${monthsText(retention.support)}.`].filter(Boolean);
  const person = [business.complaints_name && escape(business.complaints_name), business.complaints_email && emailLink(business.complaints_email)].filter(Boolean).join(', ');
  return text
    .replace('<!-- retention -->', () => `<p>${kept.length ? kept.join(' ') : 'Retention periods are pending approval. Until they are set, we keep your records while your account is open.'}</p>`)
    .replace('<!-- contact -->', () => `<p>Write to us from the <a href="/help">Help page</a>. You don’t need an account.${reachUs(business) ? ` You can also reach us at ${reachUs(business)}.` : ''}${person ? ` Complaints are handled by ${person}.` : ''}</p>`);
}

export function publicPage(path, template, site = {}) {
  if (!publicPagePaths(site).includes(path)) return null;
  const information = { ...pilotInformation, ...published(site) };
  const { business = {} } = site;
  if (['/privacy', '/terms'].includes(path) && !Object.hasOwn(published(site), path)) information[path] = information[path].map(text => fillInformation(text, site));
  if (path === '/help' && (business.phone || business.email)) {
    const [heading, lead, text] = information[path];
    information[path] = [heading, lead, `<h2>Contact us</h2><p>${reachUs(business)}${business.support_hours ? `. ${escape(business.support_hours)}` : ''}</p>${text}`];
  }
  if (path === '/how-it-works' && site.direct) {
    const [heading, lead, text] = information[path];
    information[path] = [heading, lead, text.replace('choose one yourself.', 'choose one yourself: we ask them straight away, and you’re matched when they accept.')];
  }
  const service = services.find(s => path === '/services/' + s.id);
  const {title, description, url, structured} = metadata(path, information[path]);
  let html = withSite(template, site).replace(/<title>.*?<\/title>/, `<title>${escape(title)}</title>`)
    .replace(/<meta name="description"[^>]*>/, `<meta name="description" content="${escape(description)}">`)
    .replace('</head>', `<meta property="og:title" content="${escape(title)}">
  <meta property="og:type" content="website"><meta property="og:url" content="${url}">
  <link rel="canonical" href="${url}">
  <script type="application/ld+json">${JSON.stringify(structured).replaceAll('<', '\\u003c')}</script></head>`);
  if (path === '/') return html.replace('<!-- homepage -->', () => homepage(site));
  let body = service ? servicePage(service, site) : path === '/plans' ? plansPage(site) : serviceDirectory('h1');
  if (information[path]) {
    const [heading, lead, text] = information[path];
    const legal = ['/privacy', '/terms'].includes(path) || Object.hasOwn(published(site), path);
    body = `<section class="subpage-hero">
      <div class="shell">
        <nav class="breadcrumb" aria-label="Breadcrumb"><a href="/">Home</a><span aria-hidden="true">/</span><span aria-current="page">${heading}</span></nav>
        <h1>${heading}</h1>
        <p class="service-lead">${lead}</p>
      </div>
    </section>
    <section class="editorial-body">
      <div class="shell">
        <article class="editorial-prose"${inHindi(site, path) ? ' data-own="hindi" lang="hi"' : legal ? ' data-own="legal"' : ''}>${text}</article>
      </div>
    </section>`;
  }
  return html.replace(/<main id="main">[\s\S]*?<\/main>/, () => `<main id="main">${body}</main>`);
}

export function notFoundPage(template, site = {}) {
  return withSite(template, site).replace(/<title>.*?<\/title>/, '<title>Page not found | GharSahyogi</title>')
    .replace('</head>', '<meta name="robots" content="noindex"></head>')
    .replace(/<main id="main">[\s\S]*?<\/main>/, `<main id="main"><section class="subpage-hero"><div class="shell">
      <h1>We can’t find that page</h1><p class="service-lead">The link may be old or mistyped.</p>
      <div class="actions"><a class="btn btn-primary" href="/plans">See our plans</a><a class="btn btn-secondary" href="/">Go to the homepage</a></div>
    </div></section></main>`);
}
