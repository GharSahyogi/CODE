import { metadata } from './public/metadata.js';
import { escape } from './public/components.js';
import { homepage } from './homepage.mjs';
import { services } from './public/services.js';
import { serviceDirectory, servicePage } from './public/catalogue-view.js';

const information = {
  '/how-it-works': ['How it works', 'How consent-first introductions work from request to connection.', '<h2>Share what you need</h2><p>Choose a service and tell us your locality, schedule and the duties you need help with.</p><h2>Review the introduction</h2><p>Our team reviews matching profiles. The professional and family each decide whether to connect.</p><p class="pilot-note">Internal review does not verify identity or run background checks. No payment is collected for a request.</p><a class="btn btn-primary" href="/services">Explore care services</a>'],
  '/join': ['Join as a professional', 'Share your caregiving or cooking experience and set your own availability.', '<h2>Share your experience and availability</h2><p>Create a profile for babysitting, nanny services, cooking or non-medical elderly care. You choose whether to be considered for introductions and whether families can see your reviewed profile in the directory.</p><p class="pilot-note">Profile review is internal. It does not verify identity or run background checks.</p><button class="btn btn-primary" data-action="professional">Create professional account</button>'],
  '/help': ['Help and contact', 'Check the status of an existing family request or introduction.', '<h2>Check an existing request</h2><p>Sign in to see its latest status and any introduction that needs your decision. A public support contact has yet to be published.</p><button class="btn btn-primary" data-action="login">Sign in to your account</button>'],
  '/privacy': ['Privacy information', 'How GharSahyogi handles account, request, and directory publication consent.', '<h2>Account and request data</h2><p>Accounts store your name, email and hashed password. Requests and profiles store the details you submit. Your optional family photo, birthday and preferences are saved to your account and are private. Publishing a professional directory profile requires separate consent.</p><h2>Retention and deletion</h2><p>Retention periods, deletion procedures and the privacy contact are pending approval.</p>'],
  '/terms': ['Service terms', 'Current boundaries for pilot requests, introductions, and non-medical care.', '<h2>Requests and introductions</h2><p>Our team coordinates introductions with consent from both sides. Elderly care is non-medical.</p><h2>Bookings and payments</h2><p>Subscription booking and payments are unavailable. Commercial terms, cancellation and replacement rules remain pending approval.</p>']
};
export const publicPaths = ['/', '/services', ...services.map(s => '/services/' + s.id), ...Object.keys(information)];
export function publicPage(path, template) {
  if (!publicPaths.includes(path)) return null;
  const service = services.find(s => path === '/services/' + s.id);
  const {title, description, url, structured} = metadata(path, information[path]);
  let html = template.replace(/<title>.*?<\/title>/, `<title>${escape(title)}</title>`)
    .replace(/<meta name="description"[^>]*>/, `<meta name="description" content="${escape(description)}">`)
    .replace('</head>', `<meta property="og:title" content="${escape(title)}">
  <meta property="og:type" content="website"><meta property="og:url" content="${url}">
  <link rel="canonical" href="${url}">
  <script type="application/ld+json">${JSON.stringify(structured).replaceAll('<', '\\u003c')}</script></head>`);
  if (path === '/') return html.replace('<!-- homepage -->', homepage());
  let body = service ? servicePage(service) : serviceDirectory('h1');
  if (information[path]) {
    const [heading, lead, text] = information[path];
    body = `<section class="subpage-hero">
      <div class="shell">
        <nav class="breadcrumb" aria-label="Breadcrumb"><a href="/">Home</a><span aria-hidden="true">/</span><span aria-current="page">${heading}</span></nav>
        <h1>${heading}</h1>
        <p class="service-lead">${lead}</p>
      </div>
    </section>
    <section class="editorial-body">
      <div class="shell">
        <article class="editorial-card"><div class="editorial-prose">${text}</div></article>
      </div>
    </section>`;
  }
  return html.replace(/<main id="main">[\s\S]*?<\/main>/, `<main id="main">${body}</main>`);
}
