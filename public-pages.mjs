import { homepage } from './homepage.mjs';
import {services} from './public/services.js';
import { serviceDirectory, servicePage } from './public/catalogue-view.js';

const information = {
  '/how-it-works': ['How it works', '<h2>Share what you need</h2><p>Choose a service and tell us your locality, schedule and the duties you need help with.</p><h2>Review the introduction</h2><p>Our team reviews matching profiles. The professional and family each decide whether to connect.</p><p class="pilot-note">Internal review does not verify identity or run background checks. No payment is collected for a request.</p><a class="btn btn-primary" href="/services">See the services</a>'],
  '/join': ['Join as a professional', '<h2>Share your experience and availability</h2><p>Create a profile for babysitting, nanny services, cooking or non-medical elderly care. You choose whether to be considered for introductions and whether families can see your reviewed profile in the directory.</p><p class="pilot-note">Profile review is internal. It does not verify identity or run background checks.</p><button class="btn btn-primary" data-action="professional">Create professional account</button>'],
  '/help': ['Help and contact', '<h2>Check an existing request</h2><p>Sign in to see its latest status and any introduction that needs your decision. A public support contact has yet to be published.</p><button class="btn btn-primary" data-action="login">Sign in to your account</button>'],
  '/privacy': ['Privacy information', '<h2>Account and request data</h2><p>Accounts store your name, email and hashed password. Requests and profiles store the details you submit. Directory publication requires separate consent.</p><h2>Retention and deletion</h2><p>Retention periods, deletion procedures and the privacy contact are pending approval.</p>'],
  '/terms': ['Service terms', '<h2>Requests and introductions</h2><p>Our team coordinates introductions with consent from both sides. Elderly care is non-medical.</p><h2>Bookings and payments</h2><p>Subscription booking and payments are unavailable. Commercial terms, cancellation and replacement rules remain pending approval.</p>']
};
export const publicPaths = ['/', '/services', ...services.map(s => '/services/' + s.id), ...Object.keys(information)];
export function publicPage(path, template) {
  if (!publicPaths.includes(path)) return null;
  const service = services.find(s => path === '/services/' + s.id);
  const title = service?.name || information[path]?.[0] || 'Care and cooking for your home';
  let html = template.replace(/<title>.*?<\/title>/, `<title>${title} | GharSahyogi</title>`);
  html = html.replace('</head>', `<meta property="og:title" content="${title} | GharSahyogi"><meta property="og:type" content="website"><meta property="og:url" content="https://gharsahyogi.in${path}"><link rel="canonical" href="https://gharsahyogi.in${path}"></head>`);
  if (path === '/') return html.replace('<!-- homepage -->', homepage());
  let body = service ? servicePage(service) : serviceDirectory('h1');
  if (information[path]) {
    const [heading, text] = information[path];
    body = `<article class="workspace editorial-page"><div class="page-hero"><nav class="breadcrumb" aria-label="Breadcrumb"><a href="/">Home</a><span aria-hidden="true">/</span><span aria-current="page">${heading}</span></nav><h1>${heading}</h1></div><div class="editorial-prose">${text}</div></article>`;
  }
  return html.replace(/<main id="main">[\s\S]*?<\/main>/, `<main id="main">${body}</main>`);
}
