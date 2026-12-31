// The ink drawings as clean SVG, from the print shapes. Used by the posts and the brand book.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const work = mkdtempSync(tmpdir() + '/drawings-');
execFileSync('node', [fileURLToPath(new URL('shapes.mjs', import.meta.url)), work]);
const { drawings } = JSON.parse(readFileSync(work + '/shapes.json', 'utf8'));
let ids = 0;
export const art = name => {
  const { box, ops } = drawings[name], defs = [];
  const body = ops.map(op => {
    const paint = `fill="${op.fill || 'none'}"${op.rule ? ' fill-rule="evenodd"' : ''}${op.stroke ? ` stroke="${op.stroke}" stroke-width="${op.width}"${op.round ? ' stroke-linecap="round" stroke-linejoin="round"' : ''}${op.dash.length ? ` stroke-dasharray="${op.dash.join(' ')}"` : ''}` : ''}`;
    return op.clip.reduce((inside, d) => { const id = 'c' + ids++; defs.push(`<clipPath id="${id}"><path d="${d}"/></clipPath>`); return `<g clip-path="url(#${id})">${inside}</g>`; }, `<path d="${op.d}" ${paint}/>`);
  }).join('');
  return `<svg class="art ${name}" viewBox="${box.join(' ')}"><defs>${defs.join('')}</defs>${body}</svg>`;
};
