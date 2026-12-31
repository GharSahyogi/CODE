#!/usr/bin/env node
// A map of this project, read from the code each time, so it is never out of date. Nothing is saved and nothing is changed.
//   map.mjs                     every part of the project, with file names and sizes
//   map.mjs overview <part>     what each file in one part is for, such as: overview routes
//   map.mjs find <words>        where something is: names, API routes, tables, styles, page text
//   map.mjs outline <file>      what is in a file, with line numbers
//   map.mjs show <file> <name>  only the lines of one function, route, test, table or style section
//   map.mjs uses <name>         who uses a function, class, route or data attribute
//   map.mjs check               whether every file named in SKILL.md still exists
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../..');
process.chdir(root);

const skip = /^(output|\.agents|\.claude|docs\/(before|after))\/|package-lock\.json$|\.(webp|png|jpe?g|woff2|svg|pdf|ico)$|(LICENSE|OFL)(\.txt)?$/;
const vendor = /^(public\/ruido\.js|docs\/openapi\.json)$/; // On the map, but never searched.
const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { encoding:'utf8' }).split('\n').filter(file => file && !skip.test(file) && existsSync(file)).sort();
const cache = new Map();
const lines = file => { if (!cache.has(file)) cache.set(file, readFileSync(file, 'utf8').split('\n')); return cache.get(file); };
const clip = (text, size = 150) => { const line = text.trim().replace(/\s+/g, ' '); return line.length > size ? line.slice(0, size - 1) + '…' : line; };

const areas = [
  ['Start and server', /^(server|founding|founding-benefits)\.mjs$/],
  ['Pages made on the server', /^(homepage|information|public-pages)\.mjs$/],
  ['API routes', /^src\/routes\//],
  ['Running the business (team side)', /^src\/business\//],
  ['Server building blocks', /^src\//],
  ['Browser: styles and page shells', /^public\/.*\.(css|html|webmanifest)$/],
  ['Browser: code', /^public\/.*\.js$/],
  ['Browser checks and tools', /^scripts\//],
  ['Unit tests', /\.test\.mjs$/],
  ['Documents and settings', /./]
];

// The first comment near the top that says what a file is for.
function purpose(file) {
  if (!/\.(mjs|js|css)$/.test(file)) return '';
  const found = lines(file).slice(0, 14).find(line => /^(\/\/|\/\*) ?\S/.test(line) && !/-{4,}/.test(line));
  return found ? found.replace(/^(\/\/|\/\*) ?/, '').replace(/\*\/$/, '') : '';
}

// The parts of a file: {name, kind, from, to}. A part ends where the next begins, without the comment above that one.
const kinds = {
  js:[
    [/^(?:export )?(?:default )?(?:async )?(?:function\*?|class|const|let) \[?\{?\s*([\w$]+)/, 'code'],
    [/^(\w+(?:\.\w+)?\??\.addEventListener\('\w+')/, 'event'],
    [/^\s*'((?:GET|POST) \/api\/[^']+)'/, 'route'],
    [/\bCREATE TABLE (?:IF NOT EXISTS )?(\w+)/, 'table'],
    [/^test\((['"`])(.+?)\1,/, 'test', 2]
  ],
  css:[[/^\/\* -+ (.+?) -+ \*\//, 'section']],
  md:[[/^#{1,3} (.+)/, 'heading']]
};
function parts(file) {
  const rules = kinds[/\.m?js$/.test(file) ? 'js' : file.split('.').pop()] ?? [];
  const text = lines(file), found = [];
  text.forEach((line, index) => {
    for (const [pattern, kind, group = 1] of rules) {
      const match = line.match(pattern);
      if (match) { found.push({ name:match[group].replace(/\??\.addEventListener\(/, ' on ').replaceAll("'", ''), kind, from:index + 1 }); break; }
    }
  });
  found.forEach((part, index) => {
    let to = (found[index + 1]?.from ?? text.length + 1) - 1;
    while (to > part.from && (!text[to - 1].trim() || /^\s*(\/\/|\/\*)/.test(text[to - 1]))) to--;
    part.to = to;
  });
  return found;
}
const range = part => part.from === part.to ? `${part.from}` : `${part.from}-${part.to}`;
const print = (rows, limit, more) => { for (const row of rows.slice(0, limit)) console.log(row); if (rows.length > limit) console.log(`… ${rows.length - limit} more. ${more}`); };

// Without a word: names and sizes only. With one, such as "routes" or "business": what each file in that part is for.
function overview(words = []) {
  const wanted = words.join(' ').toLowerCase();
  const left = new Set(files);
  let shown = 0;
  for (const [title, pattern] of areas) {
    const inside = [...left].filter(file => pattern.test(file));
    for (const file of inside) left.delete(file);
    if (!inside.length || !title.toLowerCase().includes(wanted)) continue;
    shown++;
    console.log(`\n${title}`);
    if (title === 'Unit tests') { console.log('  *.test.mjs: ' + inside.map(file => file.replace('.test.mjs', '')).join(' ')); continue; }
    if (!wanted) {
      const folder = inside.every(file => dirname(file) === dirname(inside[0])) ? dirname(inside[0]) + '/' : '';
      console.log(`  ${folder === './' ? '' : folder}: `.replace(/^  : /, '  ') + inside.map(file => `${file.slice(folder === './' ? 0 : folder.length)} ${lines(file).length}`).join(', '));
      continue;
    }
    for (const file of inside) {
      const routes = parts(file).filter(part => part.kind === 'route').map(part => part.name.replace(/^(GET|POST) \/api\//, ''));
      console.log(`  ${file} ${lines(file).length}${purpose(file) ? '  ' + clip(purpose(file), 110) : ''}${routes.length ? `\n      ${clip(routes.join(', '), 400)}` : ''}`);
    }
  }
  if (!shown) { console.log(`No part called “${wanted}”. The parts are: ${areas.map(([title]) => title).join('; ')}.`); process.exitCode = 1; }
  else if (!wanted) console.log('\nThe number is the lines in each file. For what the files are for: map.mjs overview <part of a title>');
}

function find(words) {
  const wanted = words.join(' ').toLowerCase().split(/\s+/);
  const has = text => wanted.every(word => text.toLowerCase().includes(word));
  const named = files.flatMap(file => vendor.test(file) ? [] : parts(file).filter(part => has(part.name) || has(`${file} ${part.name}`) && wanted.some(word => part.name.toLowerCase().includes(word)))
    .map(part => ({ rank:part.kind === 'test' ? 2 : part.name.toLowerCase() === words.join(' ').toLowerCase() ? 0 : 1, row:`${file}:${range(part)}  ${part.kind} ${clip(part.name, 90)}` })));
  print(named.sort((a, b) => a.rank - b.rank).map(item => item.row), 25, 'Add a word to narrow it.');
  const shown = new Set(named.map(item => item.row.split('  ')[0].replace(/-\d+$/, '')));
  const text = files.filter(file => !vendor.test(file)).flatMap(file => lines(file).flatMap((line, index) => {
    if (!has(line) || shown.has(`${file}:${index + 1}`)) return [];
    // Long lines are common here, so show the part around the first word.
    const at = Math.max(0, line.toLowerCase().indexOf(wanted[0]) - 50);
    return [`${file}:${index + 1}  ${at ? '…' : ''}${clip(line.slice(at), 130)}`];
  }));
  if (text.length) console.log('\nIn the text:');
  // Code first, then the Hindi for the same words, then tests and documents.
  const later = row => /\.(test\.mjs|md):|^scripts\//.test(row) ? 2 : row.startsWith('public/hindi.js') ? 1 : 0;
  print(text.sort((a, b) => later(a) - later(b)), 14, 'Add a word to narrow it.');
  if (!named.length && !text.length) { console.log('Nothing found.'); process.exitCode = 1; }
}

function known(file) {
  if (files.includes(file)) return file;
  const close = files.filter(item => item.endsWith('/' + file) || item.includes(file));
  if (close.length === 1) return close[0];
  console.log(close.length ? `Which one?\n${close.join('\n')}` : `No file called ${file}.`);
  process.exit(1);
}
function outline(name) {
  const file = known(name);
  console.log(`${file}, ${lines(file).length} lines${purpose(file) ? ': ' + clip(purpose(file)) : ''}`);
  for (const part of parts(file)) console.log(`${range(part)}  ${part.kind === 'code' ? '' : part.kind + ' '}${clip(part.name, 100)}`);
}
function show(name, words) {
  const file = known(name), wanted = words.join(' ').toLowerCase(), all = parts(file);
  const chosen = all.filter(part => part.name.toLowerCase() === wanted);
  const found = chosen.length ? chosen : all.filter(part => part.name.toLowerCase().includes(wanted));
  if (!found.length) { console.log(`Nothing called “${wanted}” in ${file}. Try: outline ${file}`); process.exitCode = 1; return; }
  if (found.length > 3) { console.log('Which one?'); for (const part of found) console.log(`${range(part)}  ${part.name}`); return; }
  for (const part of found) {
    console.log(`${file}:${range(part)}`);
    lines(file).slice(part.from - 1, part.to).forEach((line, index) => console.log(`${part.from + index}\t${line}`));
  }
}

function uses(name) {
  // The browser calls 'plans/save' where the server says 'POST /api/plans/save'.
  const route = name.replace(/^(GET|POST) /, '').replace(/^\/api\/(v1\/)?/, '');
  const pattern = new RegExp(`(?<![\\w$-])${route.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w$-])`);
  const rows = files.filter(file => !vendor.test(file)).flatMap(file => {
    const inside = parts(file), hits = [];
    lines(file).forEach((line, index) => { if (pattern.test(line)) hits.push(index + 1); });
    if (!hits.length) return [];
    const where = [...new Set(hits.map(hit => inside.findLast(part => part.from <= hit && part.to >= hit)?.name ?? 'top'))];
    return [`${file}:${hits.slice(0, 6).join(',')}${hits.length > 6 ? '…' : ''}  in ${clip(where.join('; '), 110)}`];
  });
  print(rows, 40, 'The name is very common.');
  if (!rows.length) { console.log('Nobody uses it.'); process.exitCode = 1; }
}

function check() {
  const named = [...readFileSync(resolve(here, 'SKILL.md'), 'utf8').matchAll(/`((?:[\w.-]+\/)*[\w-]+(?:\.[\w-]+)*\.(?:m?js|css|html|md))`/g)].map(match => match[1]);
  const gone = [...new Set(named)].filter(file => !existsSync(file) && !['map.mjs', 'SKILL.md'].includes(file));
  console.log(gone.length ? `Named in SKILL.md but gone: ${gone.join(', ')}` : `All ${new Set(named).size} files named in SKILL.md exist.`);
  process.exitCode = gone.length ? 1 : 0;
}

const [command = 'overview', ...rest] = process.argv.slice(2);
const commands = { overview:() => overview(rest), find:() => find(rest), outline:() => outline(rest[0]), show:() => show(rest[0], rest.slice(1)), uses:() => uses(rest.join(' ')), check };
if (!commands[command] || (['find', 'outline', 'uses'].includes(command) && !rest.length) || (command === 'show' && rest.length < 2)) {
  console.log('Use: map.mjs [overview <part> | find <words> | outline <file> | show <file> <name> | uses <name> | check]');
  process.exit(1);
}
commands[command]();
