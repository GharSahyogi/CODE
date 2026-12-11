import {services} from './public/services.js';

const information = {
  '/how-it-works': ['How it works', 'Explore the four services, share your needs and check local coverage. Direct subscription booking is in development. Existing requests use a team-coordinated introduction with consent from both sides.'],
  '/join': ['Join as a professional', 'Create a professional account to submit your skills, experience and availability for internal review. Profile review does not establish identity or background verification.'],
  '/help': ['Help and contact', 'For an existing request, sign in to see its current status. A public support contact and response hours will be published after the support team is assigned.'],
  '/privacy': ['Privacy information', 'Accounts store your name, email and hashed password. Requests and profiles store the information you submit. Directory publication requires separate consent. Retention periods, deletion procedures and the privacy contact are pending approval. This service is in development.'],
  '/terms': ['Service terms', 'Subscription booking and payments are not open. Available prototype features support requests and consent-based introductions. Commercial terms, cancellation and replacement rules remain pending approval. Elderly care is non-medical.']
};
export const publicPaths = ['/', '/services', ...services.map(s => '/services/' + s.id), ...Object.keys(information)];
export function publicPage(path, template) {
  if (!publicPaths.includes(path)) return null;
  const service = services.find(s => path === '/services/' + s.id);
  const title = service?.name || information[path]?.[0] || 'Care and cooking for your home';
  let html = template.replace(/<title>.*?<\/title>/, `<title>${title} | GharSahyogi</title>`);
  html = html.replace('</head>', `<meta property="og:title" content="${title} | GharSahyogi"><meta property="og:type" content="website"><meta property="og:url" content="https://gharsahyogi.in${path}"><link rel="canonical" href="https://gharsahyogi.in${path}"></head>`);
  if (path === '/services') {
    const catalogue = template.match(/<section class="services"[\s\S]*?<\/section>/)[0];
    html = html.replace(/<main id="main">[\s\S]*?<\/main>/, `<main id="main">${catalogue.replace('<h2>Compare services</h2>', '<h1>Our services</h1>')}</main>`);
  }
  if (service) {
    html = html.replace(/<main id="main">[\s\S]*?<\/main>/, `<main id="main"><section class="workspace"><h1>${service.name}</h1><p>${service.description}</p><h2>Included duties</h2><ul>${service.includes.map(duty => `<li>${duty}</li>`).join('')}</ul><a href="/services">All services</a></section></main>`);
  }
  if (information[path]) {
    const [heading, text] = information[path];
    html = html.replace(/<main id="main">[\s\S]*?<\/main>/, `<main id="main"><section class="workspace"><h1>${heading}</h1><p>${text}</p>${path === '/join' ? '<button data-action="professional">Create professional account</button>' : ''}</section></main>`);
  }
  return html;
}
