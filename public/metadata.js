import { services } from './services.js';

const origin = 'https://gharsahyogi.in';
const organization = {
  '@type': 'Organization', '@id': origin + '/#organization',
  name: 'GharSahyogi', url: origin + '/', logo: origin + '/brand-mark.svg'
};

export function metadata(path, info) {
  const service = services.find(item => path === '/services/' + item.id);
  const catalogue = path === '/services';
  const name = service?.name || info?.[0] || (catalogue ? 'Our services' : 'Care and cooking for your home');
  const description = service?.description || info?.[1] || (catalogue
    ? 'Compare care and cooking services, included duties and service limits before requesting an introduction.'
    : 'Explore babysitting, nanny services, cooking and non-medical elderly care with GharSahyogi.');
  const url = origin + path;
  const structured = {
    '@context': 'https://schema.org',
    '@type': service ? 'Service' : catalogue ? 'ItemList' : path === '/' ? 'WebSite' : 'WebPage',
    url, name: path === '/' ? organization.name : name, description
  };
  if (service) structured.provider = organization;
  if (path === '/') structured.publisher = organization;
  if (catalogue) structured.itemListElement = services.map((item, index) => ({
    '@type': 'ListItem', position: index + 1, name: item.name, url: origin + '/services/' + item.id
  }));
  return {title: name + ' | GharSahyogi', description, url, structured};
}
