// Reads the ink drawings and writes them as plain shapes, with the hand-drawn wobble applied to the shapes themselves,
// so they print sharply at any size. Also makes the QR codes. Usage: node shapes.mjs <output folder>
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const out = process.argv[2], here = new URL('.', import.meta.url);
const QRCode = createRequire(import.meta.url)('qrcode');

// The noise from the SVG standard (feTurbulence), fourth channel, as the browser draws it.
function noise(seed) {
  const size = 256, lattice = new Array(size * 2 + 2), grad = [0, 1, 2, 3].map(() => []);
  let first = seed;
  const random = () => { first = 16807 * (first % 127773) - 2836 * Math.floor(first / 127773); if (first <= 0) first += 2147483647; return first; };
  for (let k = 0; k < 4; k++) for (let i = 0; i < size; i++) {
    lattice[i] = i;
    const g = [0, 1].map(() => (random() % (2 * size) - size) / size), s = Math.hypot(...g);
    grad[k][i] = g.map(v => v / s);
  }
  for (let i = size - 1; i > 0; i--) { const j = random() % size; [lattice[i], lattice[j]] = [lattice[j], lattice[i]]; }
  for (let i = 0; i < size + 2; i++) { lattice[size + i] = lattice[i]; for (let k = 0; k < 4; k++) grad[k][size + i] = grad[k][i]; }
  const curve = t => t * t * (3 - 2 * t), mix = (t, a, b) => a + t * (b - a);
  return (x, y, k = 3) => {
    const tx = x + 4096, ty = y + 4096, bx0 = Math.floor(tx) & 255, by0 = Math.floor(ty) & 255, bx1 = (bx0 + 1) & 255, by1 = (by0 + 1) & 255;
    const rx0 = tx - Math.floor(tx), ry0 = ty - Math.floor(ty), rx1 = rx0 - 1, ry1 = ry0 - 1, i = lattice[bx0], j = lattice[bx1];
    const at = (n, a, b) => a * grad[k][n][0] + b * grad[k][n][1], sx = curve(rx0), sy = curve(ry0);
    return mix(sy, mix(sx, at(lattice[i + by0], rx0, ry0), at(lattice[j + by0], rx1, ry0)), mix(sx, at(lattice[i + by1], rx0, ry1), at(lattice[j + by1], rx1, ry1)));
  };
}

const times = (m, n) => [m[0]*n[0]+m[2]*n[1], m[1]*n[0]+m[3]*n[1], m[0]*n[2]+m[2]*n[3], m[1]*n[2]+m[3]*n[3], m[0]*n[4]+m[2]*n[5]+m[4], m[1]*n[4]+m[3]*n[5]+m[5]];
function matrix(text = '') {
  let m = [1, 0, 0, 1, 0, 0];
  for (const [, name, args] of text.matchAll(/(\w+)\(([^)]*)\)/g)) {
    const a = args.split(/[\s,]+/).filter(Boolean).map(Number), r = a[0] * Math.PI / 180;
    if (name === 'translate') m = times(m, [1, 0, 0, 1, a[0], a[1] ?? 0]);
    else if (name === 'scale') m = times(m, [a[0], 0, 0, a[1] ?? a[0], 0, 0]);
    else if (name === 'matrix') m = times(m, a);
    else if (name === 'rotate') { if (a.length > 1) m = times(m, [1, 0, 0, 1, a[1], a[2]]); m = times(m, [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0]); if (a.length > 1) m = times(m, [1, 0, 0, 1, -a[1], -a[2]]); }
    else throw new Error('transform ' + name);
  }
  return m;
}

// A path as absolute curves: ['M', x, y], ['C', x1, y1, x2, y2, x, y] and ['Z']. Straight lines become curves too.
function curves(d) {
  const t = d.match(/[a-zA-Z]|-?(?:\d*\.\d+|\d+\.?)(?:e[-+]?\d+)?/gi), list = [];
  let i = 0, c = '', x = 0, y = 0, sx = 0, sy = 0, px = 0, py = 0, last = '';
  const n = () => Number(t[i++]);
  const line = (a, b) => { list.push(['C', x+(a-x)/3, y+(b-y)/3, x+(a-x)*2/3, y+(b-y)*2/3, a, b]); x = a; y = b; };
  while (i < t.length) {
    if (/[a-z]/i.test(t[i])) c = t[i++];
    const rel = c === c.toLowerCase(), ox = rel ? x : 0, oy = rel ? y : 0, C = c.toUpperCase();
    if (C === 'Z') { list.push(['Z']); x = sx; y = sy; }
    else if (C === 'M') { x = n() + ox; y = n() + oy; sx = x; sy = y; list.push(['M', x, y]); c = rel ? 'l' : 'L'; }
    else if (C === 'L') { const a = n() + ox, b = n() + oy; line(a, b); }
    else if (C === 'H') line(n() + ox, y);
    else if (C === 'V') line(x, n() + oy);
    else if (C === 'C' || C === 'S') {
      let a, b; if (C === 'C') { a = n() + ox; b = n() + oy; } else [a, b] = /[CS]/.test(last) ? [2*x-px, 2*y-py] : [x, y];
      const e = n() + ox, f = n() + oy, g = n() + ox, h = n() + oy; list.push(['C', a, b, e, f, g, h]); px = e; py = f; x = g; y = h;
    } else if (C === 'Q' || C === 'T') {
      let a, b; if (C === 'Q') { a = n() + ox; b = n() + oy; } else [a, b] = /[QT]/.test(last) ? [2*x-px, 2*y-py] : [x, y];
      const g = n() + ox, h = n() + oy; list.push(['C', x+(a-x)*2/3, y+(b-y)*2/3, g+(a-g)*2/3, h+(b-h)*2/3, g, h]); px = a; py = b; x = g; y = h;
    } else if (C === 'A') {
      let rx = Math.abs(n()), ry = Math.abs(n()); const f = n() * Math.PI / 180, large = n(), sweep = n(), g = n() + ox, h = n() + oy;
      const cos = Math.cos(f), sin = Math.sin(f), dx = (x-g)/2, dy = (y-h)/2, u = cos*dx+sin*dy, v = -sin*dx+cos*dy;
      const big = u*u/(rx*rx)+v*v/(ry*ry); if (big > 1) { rx *= Math.sqrt(big); ry *= Math.sqrt(big); }
      const k = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, (rx*rx*ry*ry-rx*rx*v*v-ry*ry*u*u)/(rx*rx*v*v+ry*ry*u*u)));
      const cu = k*rx*v/ry, cv = -k*ry*u/rx, cx = cos*cu-sin*cv+(x+g)/2, cy = sin*cu+cos*cv+(y+h)/2;
      const a1 = Math.atan2((v-cv)/ry, (u-cu)/rx); let da = Math.atan2((-v-cv)/ry, (-u-cu)/rx) - a1;
      if (sweep && da < 0) da += 2*Math.PI; if (!sweep && da > 0) da -= 2*Math.PI;
      const parts = Math.ceil(Math.abs(da) / (Math.PI/4)), s = da/parts, q = 4/3*Math.tan(s/4), P = (a, b) => [cx+cos*rx*a-sin*ry*b, cy+sin*rx*a+cos*ry*b];
      for (let j = 0; j < parts; j++) { const a = a1+j*s, b = a+s; list.push(['C', ...P(Math.cos(a)-q*Math.sin(a), Math.sin(a)+q*Math.cos(a)), ...P(Math.cos(b)+q*Math.sin(b), Math.sin(b)-q*Math.cos(b)), ...P(Math.cos(b), Math.sin(b))]); }
      x = g; y = h;
    } else throw new Error('path ' + c);
    last = C;
  }
  return list;
}

const attributes = text => Object.fromEntries([...text.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, k, v]) => [k, v]));
function drawing(file) {
  const svg = readFileSync(new URL('../../drawings/' + file + '.svg', here), 'utf8');
  const box = svg.match(/viewBox="([^"]+)"/)[1].split(' ').map(Number);
  const turbulence = noise(Number(svg.match(/seed="(\d+)"/)[1])), scale = Number(svg.match(/scale="([\d.]+)"/)[1]), f = Number(svg.match(/baseFrequency="([\d.]+)"/)[1]);
  const wobble = (x, y) => { const d = scale * turbulence(x * f, y * f) / 2; return [x - d, y - d]; };
  // Cut into short pieces, bend every point, and leave out what lies far outside `keep`.
  const shape = (d, m, keep) => {
    const to = (x, y) => [m[0]*x+m[2]*y+m[4], m[1]*x+m[3]*y+m[5]], text = [], r = v => v.toFixed(2);
    let at = [0, 0], start = [0, 0], open = false;
    for (const [c, ...a] of curves(d)) {
      if (c === 'Z') { if (open) text.push('Z'); at = start; continue; }
      if (c === 'M') { at = start = to(...a); text.push('M ' + wobble(...at).map(r).join(' ')); open = true; continue; }
      let P = [at, to(a[0], a[1]), to(a[2], a[3]), to(a[4], a[5])]; at = P[3];
      const pieces = Math.max(1, Math.ceil((Math.hypot(P[1][0]-P[0][0], P[1][1]-P[0][1]) + Math.hypot(P[2][0]-P[1][0], P[2][1]-P[1][1]) + Math.hypot(P[3][0]-P[2][0], P[3][1]-P[2][1])) / 12));
      const mid = (p, q, t) => [p[0]+(q[0]-p[0])*t, p[1]+(q[1]-p[1])*t];
      for (let left = pieces; left > 0; left--) {
        const t = 1 / left, A = mid(P[0], P[1], t), B = mid(P[1], P[2], t), C = mid(P[2], P[3], t), D = mid(A, B, t), E = mid(B, C, t), F = mid(D, E, t);
        const outside = keep && [P[0], F].every(p => p[0] < keep[0]-15 || p[0] > keep[2]+15 || p[1] < keep[1]-15 || p[1] > keep[3]+15);
        if (outside) open = false;
        else { if (!open) { text.push('M ' + wobble(...P[0]).map(r).join(' ')); open = true; } text.push('C ' + [A, D, F].flatMap(p => wobble(...p)).map(r).join(' ')); }
        P = [F, E, C, P[3]];
      }
    }
    return text.join(' ');
  };
  const bounds = (d, m) => { const p = curves(d).flatMap(([, ...a]) => a.reduce((l, v, i) => (i % 2 ? l[l.length-1].push(v) : l.push([v]), l), [])).map(([x, y]) => [m[0]*x+m[2]*y+m[4], m[1]*x+m[3]*y+m[5]]); return [Math.min(...p.map(q => q[0])), Math.min(...p.map(q => q[1])), Math.max(...p.map(q => q[0])), Math.max(...p.map(q => q[1]))]; };
  const clips = Object.fromEntries([...svg.matchAll(/<clipPath id="([^"]+)">(.*?)<\/clipPath>/gs)].map(([, id, inner]) => [id, inner.match(/ d="([^"]+)"/)[1]]));
  const body = svg.replace(/<filter.*?<\/filter>/gs, '').replace(/<clipPath.*?<\/clipPath>/gs, ''), ops = [], stack = [{ m:[1,0,0,1,0,0], clip:[], keep:null }];
  for (const [, close, tag, rest] of body.matchAll(/<(\/?)(\w+)([^>]*)>/g)) {
    if (tag === 'svg') continue;
    if (tag === 'g') {
      if (close) { stack.pop(); continue; }
      const a = attributes(rest), up = stack.at(-1), now = { m:times(up.m, matrix(a.transform)), clip:up.clip, keep:up.keep };
      if (a['clip-path']) { const d = clips[a['clip-path'].match(/#([^)]+)/)[1]]; now.clip = [...up.clip, shape(d, now.m)]; now.keep = bounds(d, now.m); }
      if (Object.keys(a).some(k => !['transform', 'clip-path', 'filter', 'fill', 'stroke', 'stroke-width'].includes(k))) throw new Error(rest);
      now.paint = { ...up.paint, ...a }; stack.push(now); continue;
    }
    if (tag !== 'path') { if (!close) throw new Error('tag ' + tag); continue; }
    if (close) continue;
    const up = stack.at(-1), a = { ...up.paint, ...attributes(rest) }, own = attributes(rest), m = times(up.m, matrix(own.transform)), s = Math.sqrt(Math.abs(m[0]*m[3]-m[1]*m[2]));
    const colour = v => !v || v === 'none' ? '' : v.toUpperCase();
    ops.push({ clip:up.clip, d:shape(own.d, m, up.keep), rule:a['fill-rule'] === 'evenodd', fill:a.fill === undefined ? '#000000' : colour(a.fill), stroke:colour(a.stroke), width:Number(a['stroke-width'] ?? 1) * s, round:a['stroke-linecap'] === 'round', dash:(a['stroke-dasharray'] ?? '').split(/[\s,]+/).filter(Boolean).map(v => Number(v) * s) });
  }
  return { box, ops };
}
const qr = text => { const { size, data } = QRCode.create(text, { errorCorrectionLevel:'M' }).modules; return { size, data:[...data].map(Number).join('') }; };
// The mark: a roof, and the family in the hand. Straight from the logo file, without any wobble.
function mark() {
  const svg = readFileSync(new URL('../../logo/mark.svg', here), 'utf8'), text = list => list.map(([c, ...a]) => [c, ...a.map(v => v.toFixed(3))].join(' ')).join(' ');
  const family = svg.slice(svg.indexOf('<g '));
  const circles = [...family.matchAll(/<circle cx="([\d.]+)" cy="([\d.]+)" r="([\d.]+)"/g)].map(([, x, y, r]) => `M${x - r} ${y} A${r} ${r} 0 1 0 ${+x + +r} ${y} A${r} ${r} 0 1 0 ${x - r} ${y}Z`);
  return { roof:text(curves(svg.match(/fill="#064b32" d="([^"]+)"/)[1])), family:text([...circles, ...[...family.matchAll(/ d="([^"]+)"/g)].map(m => m[1])].flatMap(curves)) };
}
writeFileSync(out + '/shapes.json', JSON.stringify({
  mark:mark(),
  drawings:Object.fromEntries(['babysitting', 'cooking', 'elderly-care', 'japa-maid', 'key', 'tea'].map(name => [name, drawing(name)])),
  qr:{ en:qr('https://gharsahyogi.in/'), hi:qr('https://gharsahyogi.in/?lang=hi') }
}));
