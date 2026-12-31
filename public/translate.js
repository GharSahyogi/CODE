// Turns the site's English into Hindi at the point where it is shown, so each screen is written once.
// The server uses it for public pages, emails and notifications, and the browser for everything else.
// Lines are looked up in hindi.js. A line that is not there stays in English: nothing is guessed. What people
// typed themselves is left as they wrote it (data-own), and so is anything marked translate="no".
import { cities, days, lines, months, parts, patterns, services } from './hindi.js';

const clean = text => String(text).replace(/\s+/g, ' ').trim();
const latin = /[A-Za-z]/;
const known = { ...days, ...months, ...parts, IST:'IST' };
const together = items => items.length < 2 ? items.join('') : items.slice(0, -1).join(', ') + ' और ' + items.at(-1);

// "6:00 pm" is "शाम 6:00", and "12–5 pm" is "दोपहर 12–शाम 5".
function clock(hour, minutes = '', half) {
  const time = hour % 12 + (/p/i.test(half) ? 12 : 0);
  return `${time < 4 || time >= 20 ? 'रात' : time < 12 ? 'सुबह' : time < 16 ? 'दोपहर' : 'शाम'} ${hour}${minutes}`;
}
const times = text => text
  .replace(/\b(\d{1,2})(:\d\d)?–(\d{1,2})(:\d\d)? ?(am|pm)\b/gi, (all, from, fromMinutes, to, toMinutes, half) => `${clock(from, fromMinutes, half)}–${clock(to, toMinutes, half)}`)
  .replace(/\b(\d{1,2})(:\d\d)? ?(am|pm)\b/gi, (all, hour, minutes, half) => clock(hour, minutes, half));
// "Mon, 28 Dec, 2026, 6:00 pm – 7:30 pm IST" or "Mon, Tue (evening)": only days, months, times and numbers.
function calendar(text) {
  const spoken = times(text);
  return (spoken.match(/[A-Za-z]+/g) ?? []).every(word => Object.hasOwn(known, word)) ? spoken.replace(/[A-Za-z]+/g, word => known[word]) : null;
}
// "1 hr 30 min"
const duration = text => /^(\d+ hr)?( ?\d+ min)?$/.test(text)
  ? text.replace(/(\d+) hr/, (all, count) => `${count} ${count === '1' ? 'घंटा' : 'घंटे'}`).replace('min', 'मिनट') : null;

const everyWeek = { Mondays:'सोमवार', Tuesdays:'मंगलवार', Wednesdays:'बुधवार', Thursdays:'गुरुवार', Fridays:'शुक्रवार', Saturdays:'शनिवार', Sundays:'रविवार' };
const dayTimes = { 'in the morning':'सुबह', 'in the afternoon':'दोपहर', 'in the evening':'शाम', 'at night':'रात' };
// "on weekdays, in the evening", as whenText() in areas.js writes it.
function weekly(text) {
  const match = text.match(/^(every day|on weekdays|at weekends|on (?:[A-Z][a-z]+days(?:, | and )?)+), ((?:in the|at) .+)$/);
  if (!match) return null;
  const when = { 'every day':'हर दिन', 'on weekdays':'सोमवार से शुक्रवार', 'at weekends':'शनिवार और रविवार' }[match[1]] ??
    together(match[1].slice(3).split(/, | and /).map(day => everyWeek[day]));
  const time = match[2] === 'at any time' ? 'किसी भी समय' : together(match[2].split(/, | and /).map(part => dayTimes[part]));
  return `${when}, ${time}`;
}
// "Baner and Aundh in Pune" or "Baner, Pune". Only the city has a Hindi name here.
function place(text) {
  const match = text.match(/^(.+?)(?: in |, )([A-Z][A-Za-z ]+)$/);
  if (!match || !Object.hasOwn(cities, match[2])) return Object.hasOwn(cities, text) ? cities[text] : null;
  return `${match[1].replaceAll(' and ', ' और ')}, ${cities[match[2]]}`;
}
// "in Baner, Pune", after the name of a service.
const inside = text => /^in (?!the )[^.?!]{1,120}$/.test(text) ? `(${place(text.slice(3)) ?? text.slice(3)})` : null;
const device = text => /^(Edge|Opera|Samsung Internet|Firefox|Chrome|Safari) on (Android|iPhone|iPad|Windows|Mac|ChromeOS|Linux)$/.test(text) ? text.replace(/^(.+) on (.+)$/, '$2 पर $1') : null;

// What may fill the gaps in a pattern:
// {0} has to be translated too, {#0} is a number, {=0} is a name or someone's own words and never changes,
// and {~0} is translated when it can be, for places.
const compiled = Object.entries(patterns).map(([english, hindi]) => {
  const gaps = [];
  const source = english.split(/(\{[=~#]?\d\})/).map(piece => {
    const gap = piece.match(/^\{([=~#]?)(\d)\}$/);
    if (!gap) return piece.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    gaps.push({ kind:gap[1], index:gap[2] });
    return gap[1] === '#' ? '([\\d,.–]*\\d\\+?)' : '(.+?)';
  }).join('');
  return { match:new RegExp(`^${source}$`), gaps, hindi, weight:english.replace(/\{.+?\}/g, '').length };
}).sort((a, b) => b.weight - a.weight); // The most specific first.

function fromPattern(line, depth) {
  for (const { match, gaps, hindi } of compiled) {
    const found = line.match(match);
    if (!found) continue;
    const values = {};
    const fits = gaps.every(({ kind, index }, position) => {
      const value = found[position + 1];
      values[index] = kind === '=' || kind === '#' ? value : find(value, depth + 1) ?? (kind === '~' ? value : null);
      return values[index] !== null;
    });
    if (fits) return hindi.replace(/\{(\d)\}/g, (all, index) => values[index]);
  }
  return null;
}
// Every part of a list, or every sentence of a paragraph, or nothing.
function fromParts(pieces, depth, join) {
  if (pieces.length < 2) return null;
  const found = pieces.map(piece => find(piece, depth + 1));
  return found.every(piece => piece !== null) ? found.join(join) : null;
}
// The commas inside "Mon, 28 Dec, 2026, 6:00 pm" belong to the date, so a list is not split there.
const dateGoesOn = (before, after) => (/\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun)$/.test(before) && /^\d/.test(after)) ||
  (/\d [A-Z][a-z]{2,3}$/.test(before) && /^\d{4}\b/.test(after)) || (/\d{4}$/.test(before) && /^\d{1,2}:/.test(after));
function listOf(line) {
  const pieces = [];
  for (const piece of line.split(', ')) {
    if (pieces.length && dateGoesOn(pieces[pieces.length - 1], piece)) pieces[pieces.length - 1] += ', ' + piece;
    else pieces.push(piece);
  }
  return pieces;
}
const sentencesOf = line => line.replace(/([.?!।]) /g, '$1\n').split('\n');
function find(line, depth = 0) {
  if (!latin.test(line)) return line;
  if (Object.hasOwn(lines, line)) return lines[line];
  if (Object.hasOwn(services, line)) return services[line];
  const simple = calendar(line) ?? duration(line) ?? weekly(line) ?? inside(line) ?? device(line);
  if (simple !== null) return simple;
  // Nothing the site says is longer than this, so it must be something people wrote.
  if (line.length > 700) return null;
  if (depth > 3) return place(line);
  return fromParts(listOf(line), depth, ', ') ?? fromPattern(line, depth) ?? place(line) ??
    fromParts(sentencesOf(line), depth, ' ') ?? fromParts(line.split('; '), depth, '; ') ?? visitAt(line);
}
// "Cooking, Baner": a service and a locality as someone typed it.
function visitAt(line) {
  const [service, ...area] = line.split(', ');
  return area.length === 1 && Object.hasOwn(services, service) ? `${services[service]}, ${area[0]}` : null;
}
// The Hindi for a line, or null when there is none.
export const translate = text => find(clean(text));
// The same line in Hindi where possible. Keeps the spaces around it, which separate it from what is beside it.
export function inHindi(text) {
  const line = clean(text);
  if (line === '.') return String(text).replace('.', '।');
  const result = find(line);
  return result === null || result === line ? text : String(text).match(/^\s*/)[0] + result + String(text).match(/\s*$/)[0];
}

const attributes = ['placeholder', 'aria-label', 'title', 'alt'];
const names = { amp:'&', lt:'<', gt:'>', quot:'"', '#39':"'" };
const decode = text => text.replace(/&(amp|lt|gt|quot|#39);/g, (all, name) => names[name]);
const encode = text => text.replace(/[&<>"]/g, letter => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' })[letter]);
const encoded = text => { const plain = decode(text); const result = inHindi(plain); return result === plain ? text : encode(result); };
const single = /^<(area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr)\b|\/>$/i;

// For pages made on the server. Changes only the text and attributes that people see or hear.
export function translatePage(html) {
  let kept = 0; // How many elements deep we are inside something that stays as written.
  return html
    .replace('<html lang="en">', '<html lang="hi">')
    .replace('</head>', '<link rel="modulepreload" href="/translate.js"><link rel="modulepreload" href="/hindi.js"></head>')
    // The switch offers the other language, in its own name.
    .replace(/<a class="([^"]*)" href="\?lang=hi"[^>]*>[^<]*<\/a>/g, (all, name) => switchLink('en', name))
    // Legal wording is only in English for now, so say so.
    .replace('data-own="legal"', 'data-own lang="en"')
    .replace(/<article [^>]*data-own lang="en"/, all => `<p class="english-only">यह जानकारी अभी सिर्फ़ अंग्रेज़ी में है। कुछ समझ न आए, तो “मदद” पेज पर देखें कि हमें कैसे लिखें।</p>${all}`)
    .replace(/<option(?![^>]*\bvalue=)([^>]*)>([^<]*)/g, (all, rest, text) => `<option value="${text.trim()}"${rest}>${text}`)
    .replace(/<!--[\s\S]*?-->|<(script|style)\b[\s\S]*?<\/\1>|<[^>]+>|[^<]+/gi, piece => {
      if (!piece.startsWith('<')) return kept || !piece.trim() ? piece : encoded(piece);
      if (/^<(!|script|style)/i.test(piece)) return piece;
      const closing = piece.startsWith('</');
      if (kept) { if (!single.test(piece)) kept += closing ? -1 : 1; return piece; }
      if (closing) return piece;
      if (/ (translate="no"|data-own)/.test(piece)) { if (!single.test(piece)) kept = 1; return piece; }
      const about = /^<meta (name="description"|property="og:title")/.test(piece);
      return piece.replace(about ? / (content)="([^"]*)"/g : / (placeholder|aria-label|title|alt)="([^"]*)"/g, (all, name, value) => ` ${name}="${encoded(value)}"`);
    });
}
export const switchLink = (language, name) => `<a class="${name}" href="?lang=${language}" lang="${language}" hreflang="${language}" translate="no" data-language="${language}">${language === 'hi' ? 'हिन्दी' : 'English'}</a>`;

// Watches the page in the browser and translates whatever appears, before it is painted.
export function watchPage(root = document) {
  const skip = 'script,style,[translate="no"],[data-own]';
  const done = new WeakMap();
  const originals = new WeakMap();
  function text(node) {
    if (done.get(node) === node.data || (!latin.test(node.data) && node.data.trim() !== '.')) return;
    const parent = node.parentElement;
    // What is inside a text box was typed by someone.
    if (!parent || parent.localName === 'textarea' || parent.closest(skip)) return;
    // An option without a value sends its text, which has to stay in English.
    if (parent.localName === 'option' && !parent.hasAttribute('value')) parent.setAttribute('value', clean(node.data));
    const result = inHindi(node.data);
    done.set(node, result);
    if (result !== node.data) {
      originals.set(node, node.data);
      node.data = result;
    }
  }
  function attribute(element, name) {
    const value = element.getAttribute(name);
    if (!value || !latin.test(value) || element.closest(skip)) return;
    const result = inHindi(value);
    if (result !== value) {
      if (!originals.has(element)) originals.set(element, new Map());
      originals.get(element).set(name, [value,result]);
      element.setAttribute(name, result);
    }
  }
  function visit(node) {
    if (node.nodeType === Node.TEXT_NODE) return text(node);
    if (node.nodeType !== Node.ELEMENT_NODE || node.matches(skip)) return;
    for (const name of attributes) if (node.hasAttribute(name)) attribute(node, name);
    for (const child of node.childNodes) visit(child);
  }
  const observer = new MutationObserver(changes => {
    for (const { type, target, attributeName, addedNodes } of changes) {
      if (type === 'characterData') text(target);
      else if (type === 'attributes') attribute(target, attributeName);
      else for (const node of addedNodes) visit(node);
    }
  });
  observer.observe(root, { childList:true, subtree:true, characterData:true, attributes:true, attributeFilter:attributes });
  document.documentElement.lang = 'hi';
  visit(document.documentElement);
  return () => {
    observer.disconnect();
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const original = originals.get(node);
      if (!original) continue;
      if (node.nodeType === Node.TEXT_NODE) {
        if (node.data === done.get(node)) node.data = original;
      } else for (const [name,[value,result]] of original) {
        if (node.getAttribute(name) === result) node.setAttribute(name,value);
      }
    }
    document.documentElement.lang = 'en';
  };
}
