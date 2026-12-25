// Messages from people who aren't signed in: the form on the Help page, and the team's list (src/business/contact.mjs).
import { at, quickForm } from './business-view.js';
import { empty, escape, facts, field, form, own, panel, phoneLink, privacyLink, row } from './components.js';

export const contactForm = () => form('contact/send', field('Your name', 'name', '', 'text', 'required maxlength="80" autocomplete="name"') +
  field('Email or mobile number', 'contact', '', 'text', 'required maxlength="254" autocapitalize="none" spellcheck="false"') +
  `<label>How can we help?<textarea name="message" required maxlength="2000" rows="4"></textarea></label>
  <small>We use these details only to answer you. Never send passwords or payment details.</small>${privacyLink}`, 'Send message', 'Message sent.');
export const contactSent = '<p class="contact-sent" tabindex="-1"><strong>Thank you. We’ve got your message.</strong> Our team will reply to the email or number you gave.</p>';

const reach = contact => contact.includes('@') ? `<a href="mailto:${escape(encodeURIComponent(contact).replace('%40', '@'))}">${escape(contact)}</a>` : phoneLink(contact);
function contactSection({items, filter, nextBefore}) {
  return panel('Messages from the Help page', `<p class="muted">From people who weren’t signed in. Reply by email or phone, then mark the message as answered.</p>
    <div class="filter-chips" role="group" aria-label="Messages">${[['open', 'To answer'], ['all', 'All']].map(([value, label]) => `<button type="button" class="btn btn-secondary" data-business-filter="${value}" aria-pressed="${value === filter}">${label}</button>`).join('')}</div>
    ${items.map(item => row(`<div class="entry-header"><h3>${escape(item.name)}</h3><span class="status" data-status="${item.handled_at ? 'active' : 'pending'}">${item.handled_at ? 'Answered' : 'To answer'}</span></div>
      <p class="note-text">${own(item.message)}</p>
      ${facts([['Reply to', reach(item.contact)], ['Sent', at(item.created_at)], ['Answered by', item.handled_at ? `${escape(item.handled_by)}, ${at(item.handled_at)}` : '']])}
      <div class="actions">${item.handled_at ? '' : quickForm('admin/contact/done', {id:item.id}, 'Mark as answered', 'Marked as answered.')}
        ${quickForm('admin/contact/delete', {id:item.id}, 'Delete', 'Message deleted.', {variant:'danger', confirm:'Delete this message? This can’t be undone.'})}</div>`)).join('') || empty(filter === 'open' ? 'Nobody is waiting for an answer.' : 'No messages yet.')}
    ${nextBefore ? `<button type="button" class="btn btn-secondary" data-business-before="${nextBefore}">Older messages</button>` : ''}`);
}
export const contactSections = {'Help messages': {path:'admin/contact', render:contactSection}};
