// The menus that open from dropdowns, times and locality fields. Browsers draw their own in the system's style, so on
// a computer we open this one instead. The field itself stays: it keeps the value, the label, the checks and the form,
// and everything that listens for its change event works as before. Phones keep their own pickers, made for thumbs.
const canHover = matchMedia('(hover: hover) and (pointer: fine)');
export const ownPickers = () => canHover.matches && 'showPopover' in HTMLElement.prototype;

// Puts a panel under its field, or above it when there is more room, and never outside the window.
export function placeBeside(field, panel, {width = 0, tallest = 372} = {}) {
  const box = field.getBoundingClientRect();
  const gap = 6, edge = 12;
  const below = innerHeight - box.bottom - gap - edge, above = box.top - gap - edge;
  if (width) panel.style.width = width + 'px';
  panel.style.maxHeight = 'none';
  const wanted = Math.min(panel.scrollHeight + 2, tallest);
  const up = below < wanted && above > below;
  const height = Math.min(wanted, Math.max(120, up ? above : below));
  panel.style.maxHeight = height + 'px';
  panel.style.left = Math.max(edge, Math.min(box.left, innerWidth - panel.offsetWidth - edge)) + 'px';
  panel.style.top = Math.max(edge, up ? box.top - gap - height : box.bottom + gap) + 'px';
}
export const offScreen = field => { const box = field.getBoundingClientRect(); return !field.isConnected || box.bottom < 0 || box.top > innerHeight; };
// Inside a dialog, only what is in the dialog can be used.
export const panelHome = field => field.closest('dialog') ?? field.closest('main') ?? document.body;
export const fieldName = field => field.getAttribute('aria-label') || [...field.labels?.[0]?.childNodes ?? []].find(node => node.nodeType === Node.TEXT_NODE && node.data.trim())?.data.trim() || 'Options';
export function setField(field, value) {
  field.value = value;
  for (const type of ['input', 'change']) field.dispatchEvent(new Event(type, {bubbles:true}));
}

// field: where it opens from. entries: {text, group, selected, disabled, own}. choose: gets the entry.
// The keyboard is either in the menu (a dropdown), or stays in the field so people can keep typing (times and places).
let open = null; // {field, menu, entries, items, active, choose, typing}
const place = ({field, menu}) => placeBeside(field, menu, {width:Math.max(field.getBoundingClientRect().width, 180)});

function activate(index) {
  const {field, menu, items, typing} = open;
  items[open.active]?.removeAttribute('data-active');
  open.active = index;
  items[index].setAttribute('data-active', '');
  (typing ? field : menu).setAttribute('aria-activedescendant', items[index].id);
  reveal(menu, items[index]);
}
// Scrolls the menu alone. scrollIntoView could move the page as well.
function reveal(menu, item, middle = false) {
  const list = menu.getBoundingClientRect(), box = item.getBoundingClientRect();
  if (middle) menu.scrollTop += box.top - list.top - (list.height - box.height) / 2;
  else if (box.top < list.top + 6) menu.scrollTop += box.top - list.top - 6;
  else if (box.bottom > list.bottom - 6) menu.scrollTop += box.bottom - list.bottom + 6;
}
// The next entry that can be chosen, or the same one at either end.
function step(from, by) {
  for (let index = from + by; index >= 0 && index < open.entries.length; index += by) if (!open.entries[index].disabled) return index;
  return from;
}
function close(focus = false) {
  if (!open) return;
  const {field, menu, typing} = open;
  open = null;
  menu.remove();
  field.removeAttribute('data-open');
  if (typing) { field.removeAttribute('aria-activedescendant'); if (field.hasAttribute('data-suggest')) field.setAttribute('aria-expanded', 'false'); }
  if (focus) field.focus({preventScroll:true});
}
function choose(index) {
  const {entries, choose:done} = open;
  if (entries[index].disabled) return;
  close(true);
  done(entries[index]);
}
function show(field, entries, done, {typing = false} = {}) {
  close();
  if (!entries.length) return;
  const menu = document.createElement('div');
  menu.className = 'picker';
  menu.id = 'picker';
  menu.popover = 'manual';
  menu.tabIndex = 0;
  menu.setAttribute('role', 'listbox');
  menu.setAttribute('aria-label', fieldName(field));
  let group = null;
  const items = entries.map((entry, index) => {
    if (entry.group !== group?.name) {
      group = entry.group ? {name:entry.group, element:document.createElement('div')} : null;
      if (group) {
        group.element.setAttribute('role', 'group');
        group.element.setAttribute('aria-label', entry.group);
        const title = Object.assign(document.createElement('p'), {textContent:entry.group});
        title.setAttribute('aria-hidden', 'true');
        group.element.append(title);
        menu.append(group.element);
      }
    }
    const item = Object.assign(document.createElement('div'), {id:'picker-' + index, textContent:entry.text});
    item.setAttribute('role', 'option');
    item.setAttribute('aria-selected', String(Boolean(entry.selected)));
    if (entry.own) item.dataset.own = '';
    if (entry.disabled) item.setAttribute('aria-disabled', 'true');
    (group?.element ?? menu).append(item);
    return item;
  });
  panelHome(field).append(menu);
  open = {field, menu, entries, items, active:-1, choose:done, typing};
  field.setAttribute('data-open', '');
  menu.showPopover();
  place(open);
  const chosen = entries.findIndex(entry => entry.selected || entry.near);
  if (!typing) { menu.focus({preventScroll:true}); activate(Math.max(0, chosen)); }
  else if (chosen >= 0) { activate(chosen); reveal(menu, items[chosen], true); }
  const indexOf = event => items.indexOf(event.target.closest('[role=option]'));
  if (typing) menu.addEventListener('mousedown', event => event.preventDefault()); // Typing carries on in the field.
  menu.addEventListener('pointermove', event => {
    const index = indexOf(event);
    if (index >= 0 && index !== open?.active && !entries[index].disabled) activate(index);
  });
  menu.addEventListener('click', event => { const index = indexOf(event); if (index >= 0) choose(index); });
  if (!typing) menu.addEventListener('focusout', event => { if (!menu.contains(event.relatedTarget)) close(); });
}

// ---------- Dropdowns
const usable = select => select && !select.disabled && !select.multiple && select.size <= 1 && ownPickers();
const showSelect = select => show(select, [...select.options].filter(option => !option.hidden).map(option => ({
  text:option.textContent, group:option.parentElement.localName === 'optgroup' ? option.parentElement.label : null,
  selected:option.selected, disabled:option.disabled, own:Boolean(option.closest('[data-own]')), option
})), ({option}) => {
  if (option.selected) return;
  option.selected = true;
  for (const type of ['input', 'change']) select.dispatchEvent(new Event(type, {bubbles:true}));
});

// ---------- Times: every half hour. Any other time can still be typed.
export const halfHours = Array.from({length:48}, (_, index) => `${String(index / 2 | 0).padStart(2, '0')}:${index % 2 ? '30' : '00'}`);
export const timeName = time => { const [hour, minute] = time.split(':').map(Number); return `${hour % 12 || 12}:${String(minute).padStart(2, '0')} ${hour < 12 ? 'am' : 'pm'}`; };
function showTimes(input) {
  const near = halfHours.findLast(time => time <= (input.value || '09:00'));
  show(input, halfHours.map(time => ({text:timeName(time), selected:time === input.value, near:time === near && !halfHours.includes(input.value),
    disabled:Boolean((input.min && time < input.min) || (input.max && time > input.max)), time})), ({time}) => setField(input, time), {typing:true});
}

// ---------- Localities other people already use, while someone types. A field for several completes the last one.
export function suggest(input) {
  if (document.activeElement !== input) return;
  const names = [...document.getElementById(input.dataset.suggest)?.options ?? []].map(option => option.value);
  const several = input.name === 'localities';
  const pieces = several ? input.value.split(',') : [input.value];
  const wanted = pieces.at(-1).trim().toLocaleLowerCase('en-IN');
  const used = new Set(pieces.slice(0, -1).map(piece => piece.trim().toLocaleLowerCase('en-IN')));
  const found = names.filter(name => { const plain = name.toLocaleLowerCase('en-IN'); return plain.includes(wanted) && plain !== wanted && !used.has(plain); }).slice(0, 8);
  if (!found.length) { if (open?.field === input) close(); return; }
  show(input, found.map(name => ({text:name, own:true, name})), ({name}) =>
    setField(input, several ? [...pieces.slice(0, -1).map(piece => piece.trim()), name].join(', ') : name), {typing:true});
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-controls', 'picker');
  input.setAttribute('aria-expanded', 'true');
}

let typed = '', typedAt = 0;
function typeTo(letter, now) {
  typed = now - typedAt > 700 ? letter : typed + letter;
  typedAt = now;
  const wanted = typed.toLocaleLowerCase('en-IN');
  // The same letter again moves to the next match.
  const again = [...wanted].every(each => each === wanted[0]);
  const names = open.items.map((item, index) => open.entries[index].disabled ? '' : item.textContent.trim().toLocaleLowerCase('en-IN'));
  const from = again ? open.active + 1 : open.active;
  for (let turn = 0; turn < names.length; turn++) {
    const index = (from + turn) % names.length;
    if (names[index].startsWith(again ? wanted[0] : wanted)) return activate(index);
  }
}
const moves = {ArrowDown:() => step(open.active, 1), ArrowUp:() => step(open.active, -1), Home:() => step(-1, 1), End:() => step(open.entries.length, -1),
  PageDown:() => step(Math.min(open.entries.length, open.active + 8) - 1, 1), PageUp:() => step(Math.max(-1, open.active - 8) + 1, -1)};

function keydown(event) {
  if (event.ctrlKey || event.metaKey) return;
  const {key, target} = event;
  const stop = () => { event.preventDefault(); event.stopPropagation(); };
  if (!open) {
    if (target.matches?.('select') && ['Enter', ' ', 'ArrowDown', 'ArrowUp'].includes(key) && usable(target)) { stop(); showSelect(target); }
    else if (target.matches?.('input[type=time]') && key === 'ArrowDown' && event.altKey && ownPickers()) { stop(); showTimes(target); }
    return;
  }
  if (key === 'Tab') return close(true); // Tab then carries on from the field.
  if (key === 'Escape') { stop(); return close(true); }
  if (open.typing) {
    // The arrows change a time inside its own field, so there they need Alt.
    if (['ArrowDown', 'ArrowUp'].includes(key) && (open.field.hasAttribute('data-suggest') || event.altKey)) { stop(); activate(open.active < 0 && key === 'ArrowUp' ? step(open.entries.length, -1) : moves[key]()); open.moved = true; }
    else if (key === 'Enter' && open.moved) { stop(); choose(open.active); }
    else if (!open.field.hasAttribute('data-suggest')) close();
    return;
  }
  if (key === 'Enter' || (key === ' ' && event.timeStamp - typedAt > 700)) { stop(); choose(open.active); }
  else if (moves[key]) { stop(); activate(moves[key]()); }
  else if (key.length === 1 && !event.altKey) { stop(); typeTo(key, event.timeStamp); }
}

export function setupPickers() {
  document.addEventListener('mousedown', event => {
    const select = event.target.closest?.('select');
    if (open && !open.menu.contains(event.target)) {
      const same = select && select === open.field;
      if (open.field !== event.target || same) close();
      if (same) { event.preventDefault(); select.focus({preventScroll:true}); return; }
    }
    if (event.button !== 0 || !usable(select)) return;
    event.preventDefault(); // Stops the browser's own menu.
    showSelect(select);
  });
  document.addEventListener('click', event => {
    if (!event.target.matches?.('input[type=time]') || event.target.disabled || event.target.readOnly || !ownPickers()) return;
    event.preventDefault();
    if (open?.field !== event.target) showTimes(event.target);
  }, true);
  document.addEventListener('keydown', keydown, true);
  for (const type of ['focusin', 'input']) document.addEventListener(type, event => {
    if (event.target.matches?.('[data-suggest]') && (type === 'focusin' || event.isTrusted)) suggest(event.target);
  });
  document.addEventListener('focusout', event => { if (open?.typing && event.target === open.field) close(); });
  // The menu stays with its field, and closes if the field goes away.
  const follow = event => { if (open && !(event?.target instanceof Node && open.menu.contains(event.target))) offScreen(open.field) ? close() : place(open); };
  addEventListener('scroll', follow, {capture:true, passive:true});
  addEventListener('resize', follow);
  addEventListener('blur', () => close());
}
