import { services } from './services.js';
import { escape } from './components.js';

const serviceIcons = {
  babysitting:'baby', nanny:'users', cooking:'cooking-pot', 'elderly-care':'heart-handshake'
};

export const serviceUrl = id => '/services/' + id;
export const serviceIcon = id => `<img src="/icons/${serviceIcons[id]}.svg" width="24" height="24" alt="">`;

export function findServices(query) {
  const term = query.trim().toLocaleLowerCase('en-IN');
  return services.filter(service =>
    `${service.name} ${service.summary} ${service.keywords}`.toLocaleLowerCase('en-IN').includes(term));
}

export function serviceDirectory(heading = 'h2') {
  const serviceHeading = heading === 'h1' ? 'h2' : 'h3';
  return `<section class="service-directory shell" id="services">
    <div class="page-hero"><nav class="breadcrumb"><a href="/">Home</a><span>/ Services</span></nav><${heading}>Our services</${heading}><p>Find childcare, home cooking and everyday companionship around your family’s routine.</p><form action="/services" role="search"><input name="q" type="search" placeholder="Search services" aria-label="Filter services"><button class="btn btn-primary">Search</button></form></div>
    <div class="scope-ledger" data-service-grid>
      ${services.map(service => `<article data-service="${service.id}">
        <div class="scope-service">${serviceIcon(service.id)}<div><${serviceHeading}><a href="${serviceUrl(service.id)}">${escape(service.name)}</a></${serviceHeading}><p>${escape(service.summary)}</p></div></div>
        <div><strong>What’s included</strong><p>${escape(service.includes[0])}</p></div>
        <div><strong>Outside scope</strong><p>${escape(service.excludes[0])}</p></div>
        <a class="btn btn-secondary" href="${serviceUrl(service.id)}">View scope<span class="visually-hidden"> for ${escape(service.name)}</span></a>
      </article>`).join('')}
    </div>
    <p role="status" data-no-services hidden>No services match your search.</p>
  </section>`;
}

export function servicePage(service) {
  return `<section class="workspace editorial-page">
    <div class="page-hero"><nav class="breadcrumb" aria-label="Breadcrumb"><a href="/services">Services</a><span aria-hidden="true">/</span><span aria-current="page">${escape(service.name)}</span></nav>
    <span class="detail-icon">${serviceIcon(service.id)}</span><h1>${escape(service.name)}</h1>
    <p class="service-lead">${escape(service.description)}</p>
    <div class="highlight-chips"><span>Team-reviewed profiles</span><span>Mutual consent</span><span>₹0 request fee</span></div></div><div class="service-detail-grid">
      <div class="scope-comparison">
        <section><h2>What support can include</h2><ul>${service.includes.map(duty => `<li>${escape(duty)}</li>`).join('')}</ul></section>
        <section><h2>Outside this service</h2><ul>${service.excludes.map(duty => `<li>${escape(duty)}</li>`).join('')}</ul></section>
        <section><h2>Before you get started</h2><p>${escape(service.prepare)}</p></section>
      </div>
      <aside class="service-next"><h2>Request an introduction</h2><button class="btn btn-secondary request-area" type="button" data-request-area>Choose your request area</button><p>Tell us your locality, schedule and duties. Our team confirms availability, and both sides decide whether to connect.</p>
        <button class="btn btn-primary" type="button" data-action="family" data-category="${escape(service.name)}">Request ${escape(service.name.toLowerCase())}</button>
      </aside>
    </div><nav class="related-services" aria-label="Explore other care services">${services.filter(item => item.id !== service.id).map(item => `<a class="btn btn-secondary" href="${serviceUrl(item.id)}">${escape(item.name)}</a>`).join('')}</nav>
  </section>`;
}
