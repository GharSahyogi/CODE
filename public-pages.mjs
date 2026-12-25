import { policyHtml, policyKinds } from './public/policy-text.js';
import { metadata } from './public/metadata.js';
import { escape } from './public/components.js';
import { homepage } from './homepage.mjs';
import { services } from './public/services.js';
import { plansPage, serviceDirectory, servicePage } from './public/catalogue-view.js';

const pilotInformation = {
  '/how-it-works': ['How it works', 'From choosing a plan to your first visit, and how to stop.', '<ol class="step-list"><li><h2>Choose a plan</h2><p>Pick a service and a plan. The price, visits and notice are on it. Tell us your days, area and the duties you need help with.</p></li><li><h2>We find your professional</h2><p>Our team looks for someone who serves your area and is free on your days. You can also browse professionals and choose one yourself.</p></li><li><h2>You approve them</h2><p>See their completed checks, then say yes or ask for someone else.</p></li><li><h2>Start your month</h2><p>Accept the terms, then the professional sets regular days and you accept once. Add your address, which only our team and that professional can see.</p></li></ol><h2>Changing or stopping</h2><p>From your schedule, you can ask for a new time or a replacement. To stop, choose Cancel subscription on your dashboard. You’ll see your last day before you confirm.</p><p class="pilot-note">Before an introduction, our team sees the professional’s original photo ID, confirms their address, contacts two references and sees a police verification document. Checks can’t guarantee how someone will behave, so meet in person before work begins.</p><a class="btn btn-primary" href="/plans">Choose a plan</a>'],
  '/join': ['Join as a professional', 'Share your caregiving or cooking experience and set your own availability.', '<h2>Share your experience and availability</h2><p>Create a profile for babysitting, nanny services, cooking or non-medical elderly care. You choose whether to be considered for introductions and whether families can see your approved profile in the directory.</p><h2>What we need to check</h2><p>Before your first introduction, our team will ask to see your original photo ID, proof of where you live and a police verification document from the last 12 months. We’ll also contact two references. We don’t keep copies or ID numbers.</p><button class="btn btn-primary" data-action="professional">Create professional account</button>'],
  '/help': ['Help and contact', 'Check your subscription, or write privately to our support team.', '<h2>Check your subscription</h2><p>Sign in to see your visits, payments and anything that needs your decision.</p><h2>Cancel your subscription</h2><p>Open your dashboard and choose Cancel subscription. You’ll see your last day before you confirm.</p><h2>Write to our support team</h2><p>Families and professionals can message us from the Support section of their dashboard, about a visit, attendance or anything else. Replies appear there and in Updates.</p><h2>Report a safety concern</h2><p>Use Safety on your dashboard, or the link on any visit. Only our team can read it.</p><p class="pilot-note">We don’t monitor messages for emergencies. If someone is in danger, call 112.</p><button class="btn btn-primary" data-action="login">Sign in to your account</button>'],
  '/privacy': ['Privacy information', 'How GharSahyogi handles account, subscription, and directory publication consent.', '<h2>Account and subscription data</h2><p>Accounts store your name, email and hashed password. If you sign in with Google or Apple, we store the account number and email they give us, and never see that password. If you sign in with a mobile number, we store the number, and the company that sends our texts receives it with the code. Subscriptions and profiles store the details you submit. The duties you write are read by our team and by the professionals you choose or are introduced to, before they accept. Duties sent before this was added stay with our team. Your optional family photo, birthday and preferences are saved to your account and are private. The language you choose is kept in your account and in a cookie on your device. If you add a mobile number, only our team sees it unless you choose to show it to someone you have a booked visit with. The address you give for a visit is seen by our team, and by the professional, with your name, only while that visit is booked. Support messages, safety reports and what you tell us about how it is going can be read by you and our team. We don’t show a safety report to the person it’s about. Publishing a professional directory profile requires separate consent, and so does sharing open times.</p><h2>Agreements and payments</h2><p>If you accept an agreement, we keep its terms, the payments we record and your receipts. We never ask for card numbers or a UPI PIN.</p><h2>Checks on professionals</h2><p>We record which checks our team completed, the type of document seen, the date and who checked it. We don’t store ID numbers or copies of documents. Families see that a check was completed and when, not which document was used. Deleting an account removes these records.</p><h2>Notifications on your device</h2><p>They are off until you turn them on. Your browser’s own service delivers them, for example Google for Chrome or Apple for Safari. Each message is encrypted, so that service can’t read it, and none include names or addresses. Signing out turns them off.</p><h2>Retention and deletion</h2><p>You can delete your account from Account settings. That removes your sign-in, contact details, profile and support messages. Past subscription and visit records stay without your name. Receipts keep the name they were issued to, and safety reports are kept. You can download a copy of your data from Account settings first. Backup copies can hold older data until they expire.</p><p>Retention periods and the privacy contact are pending approval.</p>'],
  '/terms': ['Service terms', 'Current boundaries for subscriptions, introductions, and non-medical care.', '<h2>Subscriptions and introductions</h2><p>Our team coordinates introductions with consent from both sides. Elderly care is non-medical.</p><h2>Bookings and payments</h2><p>Choosing a plan is free. Nothing is owed until you accept terms that show the price and what they include. You can cancel from your dashboard, and your last day follows the notice in those terms. The site doesn’t take card or online payments. Refund and replacement rules remain pending approval.</p>']
};
export const publicPaths = ['/', '/plans', '/services', ...services.map(s => '/services/' + s.id), ...Object.keys(pilotInformation)];
// Policies the founder has published replace the pilot wording, or add a page.
const published = site => Object.fromEntries(Object.entries(site.policies ?? {}).map(([kind, policy]) => {
  const { title, path, lead } = policyKinds[kind];
  const since = new Intl.DateTimeFormat('en-IN', { dateStyle:'long', timeZone:'Asia/Kolkata' }).format(policy.published_at);
  return [path, [title, lead, `<p class="muted">In effect since ${since}.</p>${policyHtml(policy.body)}`]];
}));
export const publicPagePaths = (site = {}) => [...new Set([...publicPaths, ...Object.keys(published(site))])];

// Business details, policy links and the published data every page needs.
function withSite(html, site) {
  const { business = {}, policies = {}, plans = [], areas = [], direct = false, phone = false } = site;
  const contact = [business.legal_name, business.address, [business.phone, business.email].filter(Boolean).join(', '), business.support_hours,
    business.registration && `Registration number ${business.registration}`, business.tax_number && `GST number ${business.tax_number}`].filter(Boolean);
  if (contact.length) html = html.replace('One Platform.</p></div>', () => `One Platform.</p><address>${contact.map(line => `<span>${escape(line)}</span>`).join('')}</address></div>`);
  const extra = Object.keys(policies).map(kind => policyKinds[kind]).filter(({ path }) => !publicPaths.includes(path));
  if (extra.length) html = html.replace('<a href="/terms">Terms</a></nav>', () => `<a href="/terms">Terms</a>${extra.map(({ path, title }) => `<a href="${path}">${title}</a>`).join('')}</nav>`);
  return html.replace('</head>', () => `<script type="application/json" id="site-data">${JSON.stringify({ plans, areas, ...(extra.length ? { pages: extra } : {}), ...(direct ? { direct } : {}), ...(phone ? { phone } : {}) }).replaceAll('<', '\\u003c')}</script></head>`);
}

export function publicPage(path, template, site = {}) {
  if (!publicPagePaths(site).includes(path)) return null;
  const information = { ...pilotInformation, ...published(site) };
  const { business = {} } = site;
  if (path === '/help' && (business.phone || business.email)) {
    const [heading, lead, text] = information[path];
    information[path] = [heading, lead, `<h2>Contact us</h2><p>${[business.phone, business.email].filter(Boolean).map(escape).join(' or ')}${business.support_hours ? `. ${escape(business.support_hours)}` : ''}</p>${text}`];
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
        <article class="editorial-prose"${legal ? ' data-own="legal"' : ''}>${text}</article>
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
