// Policies are written as plain text: "## " starts a heading, "- " starts a list item, a blank line starts a paragraph.
// Shared by the server, which renders the public page, and the administrator's preview.
import { escape } from './components.js';

export const policyKinds = {
  privacy: {title:'Privacy notice', path:'/privacy', lead:'What we collect, why, and the choices you have.'},
  terms: {title:'Terms of service', path:'/terms', lead:'What you can expect from us, and what we ask of you.'},
  cancellation: {title:'Cancellations and refunds', path:'/cancellation', lead:'How to change or stop a service, and what happens to money you’ve paid.'},
  complaints: {title:'Complaints', path:'/complaints', lead:'How to tell us something is wrong, and what happens next.'}
};

export function policyHtml(text) {
  return String(text).replace(/\r/g, '').split(/\n{2,}/).map(block => block.trim()).filter(Boolean).map(block => {
    const lines = block.split('\n').map(line => line.trim());
    let html = '';
    let items = [];
    let words = [];
    const flush = () => {
      if (items.length) html += `<ul>${items.map(item => `<li>${escape(item)}</li>`).join('')}</ul>`;
      if (words.length) html += `<p>${escape(words.join(' '))}</p>`;
      items = [];
      words = [];
    };
    for (const line of lines) {
      if (line.startsWith('## ')) { flush(); html += `<h2>${escape(line.slice(3))}</h2>`; }
      else if (line.startsWith('- ')) { if (words.length) flush(); items.push(line.slice(2)); }
      else { if (items.length) flush(); words.push(line); }
    }
    flush();
    return html;
  }).join('');
}

// Details filled in from the business settings when a policy is published.
export const policyDetails = {
  '{business}':'legal_name', '{address}':'address', '{phone}':'phone', '{email}':'email', '{support hours}':'support_hours',
  '{complaints person}':'complaints_name', '{complaints email}':'complaints_email', '{complaints phone}':'complaints_phone'
};
export const fillPolicy = (text, business) => Object.entries(policyDetails)
  .reduce((result, [mark, key]) => business[key] ? result.replaceAll(mark, () => business[key]) : result, String(text));
// What still has to be decided or filled in before a policy can be published.
export const policyGaps = (text, business) => [
  ...[...new Set(fillPolicy(text, business).match(/\{[^{}]*\}/g) ?? [])],
  ...[...new Set(String(text).match(/\[Decide:[^\]]*\]/g) ?? [])]
];
