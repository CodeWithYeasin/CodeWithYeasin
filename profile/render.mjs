// Draws every profile card twice (light and dark) into profile/cards/ and writes two parts
// of README.md: the cards at the top (between the SQUARES markers) and the Quest Log table
// (between the QUESTS markers). In the rest of README.md it only refreshes the ?v= of card links.
//
//   node profile/render.mjs            all cards, needs profile/data/github.json from fetch.mjs
//   node profile/render.mjs header     only the named cards
//
// GitHub shows README images through a proxy that strips scripts, so each card is a
// plain SVG that animates itself with CSS keyframes and carries its own subset font.
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import sharp from 'sharp';
import subsetFont from 'subset-font';
import * as simpleIcons from 'simple-icons';

const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const cardsDir = join(here, 'cards');

const config = JSON.parse(await readFile(join(here, 'config.json'), 'utf8'));
const sample = JSON.parse(await readFile(join(here, 'sample.json'), 'utf8'));
const dataPath = join(here, 'data', 'github.json');
const live = existsSync(dataPath) ? JSON.parse(await readFile(dataPath, 'utf8')) : null;
const isSample = !live;
const only = process.argv.slice(2);
// Made-up numbers must never reach the public README, so without real data there is nothing to draw.
const NEEDS_DATA = ['stats', 'languages', 'streak', 'projects', 'more', 'footer'];
if (isSample && (!only.length || only.some((n) => NEEDS_DATA.includes(n) || /^(project|paper)-/.test(n)))) {
  console.error('render: profile/data/github.json is missing. Run fetch.mjs with GITHUB_TOKEN first. README.md was not touched.');
  process.exit(1);
}

const W = 1280; // full width
const HW = 630; // half width
const PAD = 48;

// ---------------------------------------------------------------- helpers
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const r2 = (n) => Math.round(n * 100) / 100;
const fmt = (n) => n.toLocaleString('en-US');
const hash = (s) => createHash('sha1').update(s).digest('hex');
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function rng(seedText) {
  let h = parseInt(hash(seedText).slice(0, 8), 16) || 1;
  return () => {
    h ^= h << 13; h >>>= 0;
    h ^= h >>> 17;
    h ^= h << 5; h >>>= 0;
    return h / 4294967296;
  };
}

const hexToRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const rgbToHex = (c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase();
const mix = (a, b, t) => rgbToHex(hexToRgb(a).map((v, i) => v + (hexToRgb(b)[i] - v) * t));
function ramp(stops, n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const p = (i / (n - 1)) * (stops.length - 1);
    const k = Math.min(Math.floor(p), stops.length - 2);
    out.push(mix(stops[k], stops[k + 1], p - k));
  }
  return out;
}

// JetBrains Mono: every glyph is 0.6em wide
const textWidth = (s, size) => s.length * size * 0.6;
function clip(s, size, maxW) {
  const max = Math.floor(maxW / (size * 0.6));
  return s.length <= max ? s : s.slice(0, Math.max(1, max - 1)) + '…';
}
function wrap(s, size, maxW, lines) {
  const max = Math.floor(maxW / (size * 0.6));
  const words = s.split(/\s+/).filter(Boolean);
  const out = [];
  let cur = '';
  for (const w of words) {
    if (!cur) cur = w;
    else if ((cur + ' ' + w).length <= max) cur += ' ' + w;
    else { out.push(cur); cur = w; }
  }
  if (cur) out.push(cur);
  if (out.length > lines) {
    const kept = out.slice(0, lines);
    kept[lines - 1] = clip(kept[lines - 1] + ' ' + out.slice(lines).join(' '), size, maxW);
    return kept;
  }
  return out.map((l) => clip(l, size, maxW));
}

// ---------------------------------------------------------------- fonts
const fontFiles = join(dirname(require.resolve('@fontsource/jetbrains-mono/package.json')), 'files');
const font400 = await readFile(join(fontFiles, 'jetbrains-mono-latin-400-normal.woff2'));
const font700 = await readFile(join(fontFiles, 'jetbrains-mono-latin-700-normal.woff2'));

async function fontCss(svgBody) {
  const chars = new Set();
  for (const m of svgBody.matchAll(/<(?:text|tspan)[^>]*>([^<]*)</g)) {
    for (const ch of m[1].replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')) chars.add(ch);
  }
  if (!chars.size) return '';
  const text = [...chars].join('');
  const [a, b] = await Promise.all([
    subsetFont(font400, text, { targetFormat: 'woff2' }),
    subsetFont(font700, text, { targetFormat: 'woff2' }),
  ]);
  return (
    `@font-face{font-family:JBM;font-weight:400;src:url(data:font/woff2;base64,${a.toString('base64')}) format("woff2")}` +
    `@font-face{font-family:JBM;font-weight:700;src:url(data:font/woff2;base64,${b.toString('base64')}) format("woff2")}`
  );
}

// ---------------------------------------------------------------- icons
function iconPath(slugName) {
  const key = 'si' + slugName.charAt(0).toUpperCase() + slugName.slice(1);
  return simpleIcons[key]?.path ?? null;
}
// simple line icons (24x24) for anything simple-icons doesn't carry
const lineIcons = {
  linkedin: '<rect x="2.5" y="2.5" width="19" height="19" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M7.5 10v7M7.5 7v.01M11.5 17v-7M11.5 13.2c0-2 1.3-3.2 2.8-3.2s2.7 1 2.7 3.2V17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  email: '<rect x="2.5" y="5" width="19" height="14" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3 6.5l9 6.5 9-6.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  globe: '<g fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><ellipse cx="12" cy="12" rx="4.4" ry="10"/><path d="M2.6 8.6h18.8M2.6 15.4h18.8"/></g>',
  paper: '<path d="M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>',
  play: '<path d="M7 4.5v15l12-7.5z" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
  log: '<path d="M5 6h14M5 12h14M5 18h9" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
  box: '<rect x="4" y="4" width="16" height="16" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 12h8M12 8v8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
};
const linkIconSlug = { scholar: 'googlescholar', orcid: 'orcid', instagram: 'instagram', github: 'github', email: 'gmail', x: 'x', youtube: 'youtube', facebook: 'facebook', medium: 'medium', behance: 'behance' };

// draws an icon of `size` px with its top-left at x,y, coloured by the given class
function icon(slugName, x, y, size, cls, fallback = 'box') {
  const p = slugName ? iconPath(slugName) : null;
  const s = size / 24;
  if (p) return `<path class="${cls}" transform="translate(${r2(x)} ${r2(y)}) scale(${r2(s)})" d="${p}"/>`;
  return `<g class="${cls}" transform="translate(${r2(x)} ${r2(y)}) scale(${r2(s)})">${lineIcons[fallback] ?? lineIcons.box}</g>`;
}

// ---------------------------------------------------------------- 5x7 pixel font
const PIX = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01111', '10000', '10000', '10000', '10000', '10000', '01111'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01111', '10000', '10000', '10011', '10001', '10001', '01111'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
  J: ['00111', '00010', '00010', '00010', '00010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '10101', '01010'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  0: ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  1: ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  2: ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
  3: ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  4: ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  5: ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  6: ['01110', '10000', '10000', '11110', '10001', '10001', '01110'],
  7: ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  8: ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  9: ['01110', '10001', '10001', '01111', '00001', '00001', '01110'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  '.': ['00000', '00000', '00000', '00000', '00000', '01100', '01100'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
};

function nameLines(name) {
  const words = name.toUpperCase().split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? cur + ' ' + w : w;
    if (next.length <= 8) cur = next;
    else { if (cur) lines.push(cur); cur = w.slice(0, 8); }
  }
  if (cur) lines.push(cur);
  return lines.slice(0, 2);
}

// ---------------------------------------------------------------- data
function streaks(days) {
  const today = days.at(-1)?.date;
  let longest = { len: 0, start: null, end: null };
  let run = { len: 0, start: null };
  for (const d of days) {
    if (d.count > 0) {
      if (!run.len) run.start = d.date;
      run.len++;
      if (run.len > longest.len) longest = { len: run.len, start: run.start, end: d.date };
    } else run = { len: 0, start: null };
  }
  // current streak: ends today, or yesterday if today has nothing yet
  let i = days.length - 1;
  if (i >= 0 && days[i].count === 0) i--;
  let cur = { len: 0, start: null, end: null };
  if (i >= 0 && days[i].count > 0) {
    cur.end = days[i].date;
    while (i >= 0 && days[i].count > 0) { cur.len++; cur.start = days[i].date; i--; }
  }
  return { longest, current: cur, today };
}

function sampleCalendar() {
  const rand = rng('calendar' + config.username);
  const end = new Date();
  end.setUTCHours(0, 0, 0, 0);
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - 364 - start.getUTCDay());
  const weeks = [];
  let total = 0;
  for (let d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
    if (d.getUTCDay() === 0 || !weeks.length) weeks.push([]);
    const active = rand() < 0.55;
    const count = active ? 1 + Math.floor(rand() ** 2 * 12) : 0;
    total += count;
    const level = count === 0 ? 0 : count < 3 ? 1 : count < 6 ? 2 : count < 9 ? 3 : 4;
    weeks.at(-1).push({ date: d.toISOString().slice(0, 10), count, level });
  }
  return { total, weeks };
}

const data = {
  stats: live?.stats ?? sample.stats,
  calendar: live?.calendar ?? sampleCalendar(),
  languages: (live?.languages ?? sample.languages).filter((l) => l.size > 0),
  repos: live?.repos ?? sample.repos,
  papers: [...(live?.papers ?? []), ...(config.papers?.extra ?? [])],
};

// ---------------------------------------------------------------- theme + svg frame
const theme = (mode) => {
  const c = config.colors[mode];
  return { mode, ...c, sq: c.squares };
};

function baseCss(t) {
  const sq = t.sq.map((c, i) => `.l${i}{fill:${c}}`).join('');
  return (
    `.card{fill:${t.card};stroke:${t.border}}` +
    `text{font-family:JBM,ui-monospace,SFMono-Regular,Menlo,monospace;fill:${t.text}}` +
    `.t2{fill:${t.text2}}.tx{fill:${t.text}}.ac{fill:${t.sq[3]}}.ic{fill:${t.text};color:${t.text}}.b{font-weight:700}` +
    `.bd{fill:${t.border}}` +
    sq +
    `@media (prefers-reduced-motion:reduce){*{animation:none!important}}`
  );
}

// keyframes that loop over T seconds: build, hold, clear.
function popCss(name, T, { inAt = 0, inLen = 4, outAt = 86, outLen = 6, from = 'opacity:0;transform:scale(.2)', to = 'opacity:1;transform:none' } = {}) {
  const a = inAt, b = inAt + inLen, c = outAt, d = outAt + outLen;
  const pre = a > 0 ? `0%,${a}%{${from}}` : `0%{${from}}`;
  return (
    `@keyframes ${name}{${pre}${b}%,${c}%{${to}}${d}%,100%{${from}}}` +
    `.${name}{transform-box:fill-box;transform-origin:center;animation:${name} ${T}s cubic-bezier(.2,.9,.3,1.25) infinite both}`
  );
}
const dl = (s) => `style="animation-delay:${r2(s)}s"`;

function sampleTag(w, t) {
  if (!isSample) return '';
  const label = 'Sample data';
  const tw = textWidth(label, 13) + 20;
  return `<g><rect x="${w - tw - 18}" y="16" width="${tw}" height="24" rx="6" class="l1"/><text x="${w - tw / 2 - 18}" y="32.5" font-size="13" text-anchor="middle" class="tx">${label}</text></g>`;
}

async function svgDoc({ w, h, t, css = '', body, label, sampleData = false, frame = true }) {
  const full = body + (sampleData ? sampleTag(w, t) : '');
  const fonts = await fontCss(full);
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}">` +
    `<title>${esc(label)}</title><style>${fonts}${baseCss(t)}${css}</style>` +
    (frame ? `<rect class="card" x="0.5" y="0.5" width="${w - 1}" height="${h - 1}" rx="16"/>` : '') +
    full +
    `</svg>`
  );
}

function title(x, y, main, sub) {
  return (
    `<text x="${x}" y="${y}" font-size="26" class="b">${esc(main)}</text>` +
    (sub ? `<text x="${x + textWidth(main, 26) + 16}" y="${y}" font-size="15" class="t2">${esc(sub)}</text>` : '')
  );
}

// ---------------------------------------------------------------- 1. header
// The portrait, one pixel per square. profile/portrait.png is a ready-made sprite (grey = shade,
// transparent = empty square). Delete it to fall back to an automatic 40x40 version of avatar.jpg.
const SHADES = 9;
async function faceGrid() {
  const sprite = join(here, 'portrait.png');
  if (existsSync(sprite)) {
    const { data: px, info } = await sharp(sprite).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const levels = new Int8Array(info.width * info.width);
    for (let i = 0; i < levels.length; i++) {
      const o = i * info.channels;
      levels[i] = px[o + info.channels - 1] < 128 ? -1 : Math.min(SHADES - 1, Math.floor((px[o] / 256) * SHADES));
    }
    return { N: info.width, levels };
  }
  const N = 40;
  const crop = config.avatar?.crop ?? { x: 0, y: 0, size: 1 };
  const meta = await sharp(join(here, 'avatar.jpg')).metadata();
  const side = Math.min(meta.width, meta.height);
  const size = Math.max(8, Math.round(side * crop.size));
  const left = Math.min(meta.width - size, Math.max(0, Math.round(meta.width * crop.x)));
  const top = Math.min(meta.height - size, Math.max(0, Math.round(meta.height * crop.y)));
  const px = await sharp(join(here, 'avatar.jpg'))
    .flatten({ background: '#ffffff' })
    .extract({ left, top, width: size, height: size })
    .resize(N, N, { kernel: 'lanczos3' })
    .removeAlpha()
    .raw()
    .toBuffer();
  const lum = new Float32Array(N * N);
  const flat = new Uint8Array(N * N);
  for (let i = 0; i < N * N; i++) {
    const [r, g, b] = [px[i * 3], px[i * 3 + 1], px[i * 3 + 2]];
    lum[i] = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    flat[i] = Math.max(r, g, b) - Math.min(r, g, b) < 34 ? 1 : 0;
  }
  // the plain light background, found by flooding in from the edges
  const bg = new Uint8Array(N * N);
  const q = [];
  const isBg = (i) => lum[i] > 0.8 && flat[i];
  for (let k = 0; k < N; k++) for (const i of [k, (N - 1) * N + k, k * N, k * N + N - 1]) if (isBg(i) && !bg[i]) { bg[i] = 1; q.push(i); }
  while (q.length) {
    const i = q.pop();
    const x = i % N, y = (i / N) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue;
      const j = ny * N + nx;
      if (!bg[j] && isBg(j)) { bg[j] = 1; q.push(j); }
    }
  }
  const vals = [];
  for (let i = 0; i < N * N; i++) if (!bg[i]) vals.push(lum[i]);
  vals.sort((a, b) => a - b);
  const lo = vals[Math.floor(vals.length * 0.03)] ?? 0;
  const hi = vals[Math.floor(vals.length * 0.97)] ?? 1;
  const levels = new Int8Array(N * N);
  for (let i = 0; i < N * N; i++) {
    if (bg[i]) { levels[i] = -1; continue; }
    const v = Math.min(1, Math.max(0, (lum[i] - lo) / Math.max(0.05, hi - lo)));
    levels[i] = Math.min(SHADES - 1, Math.floor(v * SHADES)); // 0 = darkest
  }
  return { N, levels };
}

async function header(t, face) {
  const h = 464;
  const T = 13;
  // shadows to highlights, with one extra step past the deepest and the brightest red
  const shades = t.mode === 'light'
    ? ramp([mix(t.sq[4], t.text, 0.45), t.sq[4], t.sq[3], t.sq[2], mix(t.sq[1], t.card, 0.2)], SHADES)
    : ramp([t.sq[1], t.sq[2], t.sq[3], t.sq[4], mix(t.sq[4], t.text, 0.5)], SHADES);
  let css = '.fp{stroke-width:1.2;stroke-linejoin:round}';
  css += [...shades.map((c, i) => [`f${i}`, c]), ['fe', t.sq[0]]].map(([k, c]) => `.${k}{fill:${c};stroke:${c}}`).join('');
  css += popCss('pp', T);
  css += popCss('rc', T, { inLen: 3, outAt: 34, outLen: 8, to: 'opacity:1;transform:none' }) + '.rc{opacity:0}';
  css += popCss('nm', T, { inAt: 36, inLen: 5 });
  css += `@keyframes sw{0%,48%{transform:translateX(-260px);opacity:0}50%{opacity:.85}64%{transform:translateX(900px);opacity:.85}66%,100%{transform:translateX(900px);opacity:0}}.sw{animation:sw ${T}s ease-in-out infinite both;opacity:0}`;
  css += popCss('fd', T, { inAt: 40, inLen: 6, from: 'opacity:0;transform:translateY(8px)', to: 'opacity:1;transform:none' });

  let body = '';
  // face: squares are drawn as one path per shade, in small blocks that pop in from the centre
  const { N, levels } = face;
  const box = 384, B = 4;
  const P = box / N, S = P * 0.86 - 1.2, fx = PAD, fy = (h - box) / 2;
  for (let by = 0; by < N; by += B) for (let bx = 0; bx < N; bx += B) {
    const paths = {};
    for (let y = by; y < Math.min(N, by + B); y++) for (let x = bx; x < Math.min(N, bx + B); x++) {
      const lv = levels[y * N + x];
      const cls = lv < 0 ? 'fe' : `f${lv}`;
      paths[cls] = (paths[cls] ?? '') + `M${r2(fx + x * P + 0.6)} ${r2(fy + y * P + 0.6)}h${r2(S)}v${r2(S)}h-${r2(S)}z`;
    }
    const dist = Math.hypot(bx + B / 2 - N / 2, by + B / 2 - N / 2) / (N / 2);
    body += `<g class="pp fp" ${dl(dist * 1.6)}>${Object.entries(paths).map(([c, d]) => `<path class="${c}" d="${d}"/>`).join('')}</g>`;
  }

  // name grid
  const lines = nameLines(config.name);
  const cols = 50;
  const rows = lines.length === 2 ? 17 : 11;
  const GP = 15, GS = 12.4;
  const gx = W - PAD - cols * GP + (GP - GS);
  const roles = config.role.split('\n'), roleGap = 33;          // "\n" in config.json starts a second line
  const gy = Math.round((h - rows * GP - 80 - (roles.length - 1) * roleGap) / 2);
  const lit = new Set();
  lines.forEach((line, li) => {
    const lineCols = line.length * 6 - 1;
    const ox = Math.floor((cols - lineCols) / 2);
    const oy = lines.length === 2 ? 1 + li * 8 : 2;
    [...line].forEach((ch, ci) => {
      const g = PIX[ch] ?? PIX[' '];
      g.forEach((row, ry) => [...row].forEach((bit, rx) => { if (bit === '1') lit.add(`${ox + ci * 6 + rx},${oy + ry}`); }));
    });
  });
  const rand = rng('name' + config.name);
  let names = '';
  let clipRects = '';
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const X = r2(gx + x * GP), Y = r2(gy + y * GP);
    const d = x * 0.022 + rand() * 0.25;
    body += `<rect class="pp l0" x="${X}" y="${Y}" width="${GS}" height="${GS}" rx="2.4" ${dl(d)}/>`;
    const lv = rand() < 0.6 ? 1 + Math.floor(rand() * 4) : 0;
    if (lv) body += `<rect class="rc l${lv}" x="${X}" y="${Y}" width="${GS}" height="${GS}" rx="2.4" ${dl(d)}/>`;
    if (lit.has(`${x},${y}`)) {
      names += `<rect class="nm ${t.mode === 'light' ? 'l4' : 'l4'}" x="${X}" y="${Y}" width="${GS}" height="${GS}" rx="2.4" ${dl(x * 0.045)}/>`;
      clipRects += `<rect x="${X}" y="${Y}" width="${GS}" height="${GS}" rx="2.4"/>`;
    }
  }
  body += names;
  body +=
    `<defs><clipPath id="nameclip">${clipRects}</clipPath>` +
    `<linearGradient id="sweep" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".75"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>` +
    `<g clip-path="url(#nameclip)"><rect class="sw" x="${gx}" y="${gy}" width="220" height="${rows * GP}" fill="url(#sweep)" transform="skewX(-18)"/></g>`;

  const tx = gx;
  const ty0 = gy + rows * GP + 46, ty = ty0 + (roles.length - 1) * roleGap;
  roles.forEach((line, i) => { body += `<g class="fd" ${dl(0.4 + i * 0.15)}><text x="${tx}" y="${ty0 + i * roleGap}" font-size="24" class="b">${esc(line)}</text></g>`; });
  body += `<g class="fd" ${dl(0.7)}><rect x="${tx}" y="${ty + 20}" width="12" height="12" rx="2.5" class="l3"/><text x="${tx + 22}" y="${ty + 31}" font-size="17" class="t2">${esc(config.location)}  ·  @${esc(config.username)}</text></g>`;

  return svgDoc({ w: W, h, t, css, body, label: `${config.name}: ${roles.join(', ')}, ${config.location}` });
}

// ---------------------------------------------------------------- 2. about (git log)
async function about(t) {
  const items = config.about ?? [];
  const rowH = 62;
  const top = 118;
  const h = top + items.length * rowH + 20;
  const T = 12;
  let css = popCss('pp', T) + popCss('fd', T, { from: 'opacity:0;transform:translateX(-14px)', to: 'opacity:1;transform:none' });
  const x0 = PAD + 26;
  const y0 = top;
  const y1 = top + (items.length - 1) * rowH;
  const len = Math.max(1, y1 - y0);
  css += `@keyframes ln{0%{stroke-dashoffset:${len}}${r2(((items.length - 1) * 0.35 / T) * 100)}%,86%{stroke-dashoffset:0}92%,100%{stroke-dashoffset:${len}}}.ln{stroke-dasharray:${len};animation:ln ${T}s linear infinite both}`;
  let body = title(PAD, 62, 'About', '$ git log --graph --oneline');
  body += `<line class="ln" x1="${x0}" y1="${y0}" x2="${x0}" y2="${y1}" stroke="${t.sq[3]}" stroke-width="3" stroke-linecap="round"/>`;
  items.forEach((it, i) => {
    const y = top + i * rowH;
    const d = i * 0.35;
    const h7 = hash(it.message).slice(0, 7);
    body += `<rect class="pp ${i === 0 ? 'l4' : 'l3'}" x="${x0 - 9}" y="${y - 9}" width="18" height="18" rx="4" ${dl(d)}/>`;
    const tx = x0 + 34;
    const head = i === 0 ? '(HEAD -> main) ' : '';
    const dateW = textWidth(it.when, 17);
    const msgMax = W - PAD - dateW - 40 - (tx + textWidth(h7 + ' ' + head, 19));
    body +=
      `<g class="fd" ${dl(d + 0.15)}><text x="${tx}" y="${y + 7}" font-size="19">` +
      `<tspan class="ac b">${h7}</tspan> ` +
      (head ? `<tspan class="ac">${esc(head)}</tspan>` : '') +
      `<tspan class="tx">${esc(clip(it.message, 19, msgMax))}</tspan></text>` +
      `<text x="${W - PAD}" y="${y + 7}" font-size="17" text-anchor="end" class="t2">${esc(it.when)}</text></g>`;
  });
  return svgDoc({ w: W, h, t, css, body, label: 'About: ' + items.map((i) => `${i.message} (${i.when})`).join('; ') });
}

// ---------------------------------------------------------------- 3. stack
async function stack(t) {
  const items = (config.stack ?? []).slice(0, 24);
  const perRow = 8, gap = 14;
  const tw = (W - PAD * 2 - gap * (perRow - 1)) / perRow;
  const th = 122;
  const top = 92;
  const rows = Math.ceil(items.length / perRow);
  const h = top + rows * (th + gap) + 30;
  const T = 12;
  const css =
    `@keyframes fl{0%{transform:scaleX(0);opacity:0}4%{transform:scaleX(1);opacity:1}86%{transform:scaleX(1);opacity:1}91%,100%{transform:scaleX(0);opacity:0}}` +
    `.fl{transform-box:fill-box;transform-origin:center;animation:fl ${T}s cubic-bezier(.3,.9,.3,1.2) infinite both}`;
  let body = title(PAD, 62, 'Stack', `${items.length} tools I reach for`);
  items.forEach((it, i) => {
    const x = PAD + (i % perRow) * (tw + gap);
    const y = top + Math.floor(i / perRow) * (th + gap);
    const lvl = 1 + (i % 3);
    body +=
      `<g class="fl" ${dl(i * 0.12)}>` +
      `<rect x="${r2(x)}" y="${y}" width="${r2(tw)}" height="${th}" rx="12" class="l0"/>` +
      `<rect x="${r2(x + tw - 20)}" y="${y + 10}" width="10" height="10" rx="2" class="l${lvl + 1}"/>` +
      icon(it.icon, x + tw / 2 - 22, y + 22, 44, 'ic') +
      `<text x="${r2(x + tw / 2)}" y="${y + th - 18}" font-size="14" text-anchor="middle" class="tx">${esc(clip(it.name, 14, tw - 12))}</text>` +
      `</g>`;
  });
  return svgDoc({ w: W, h, t, css, body, label: 'Stack: ' + items.map((i) => i.name).join(', ') });
}

// ---------------------------------------------------------------- 4. stats (half)
async function stats(t) {
  const h = 400;
  const T = 12;
  const s = data.stats;
  const items = [
    ['commits', s.commits, '12 mo'],
    ['PRs', s.pullRequests, ''],
    ['issues', s.issues, ''],
    ['stars', s.stars, ''],
    ['repos', s.repos, ''],
  ];
  let css = popCss('dr', T, { inLen: 4, from: 'opacity:0;transform:translateY(-70px)', to: 'opacity:1;transform:none' });
  css += popCss('fd', T, { inLen: 5, from: 'opacity:0;transform:translateY(6px)', to: 'opacity:1;transform:none' });
  let body = title(PAD, 62, 'Stats', 'log scale');
  const base = 334;
  const B = 20, BP = 24, cols = 3;
  const slot = (HW - PAD * 2) / items.length;
  items.forEach(([label, n, note], i) => {
    const levels = n > 0 ? Math.min(9, Math.max(1, Math.round(1 + Math.log10(n + 1) * 2.6))) : 0;
    const cx = PAD + slot * i + slot / 2;
    const x0 = cx - (cols * BP - (BP - B)) / 2;
    let k = 0;
    for (let lv = 0; lv < Math.max(1, levels); lv++) {
      for (let c = 0; c < cols; c++) {
        const cls = levels === 0 ? 'l0' : `l${Math.min(4, 2 + Math.floor((lv / Math.max(1, levels - 1)) * 2.99))}`;
        body += `<rect class="dr ${cls}" x="${r2(x0 + c * BP)}" y="${base - (lv + 1) * BP}" width="${B}" height="${B}" rx="3.5" ${dl(i * 0.3 + k++ * 0.045)}/>`;
      }
    }
    const topY = base - Math.max(1, levels) * BP - 14;
    const after = i * 0.3 + k * 0.045 + 0.1;
    body += `<g class="fd" ${dl(after)}><text x="${r2(cx)}" y="${topY}" font-size="22" text-anchor="middle" class="b">${fmt(n)}</text></g>`;
    body += `<text x="${r2(cx)}" y="${base + 28}" font-size="15" text-anchor="middle" class="t2">${esc(label)}</text>`;
    if (note) body += `<text x="${r2(cx)}" y="${base + 48}" font-size="12" text-anchor="middle" class="t2">${esc(note)}</text>`;
  });
  return svgDoc({
    w: HW, h, t, css, body, sampleData: isSample,
    label: `Stats: ${fmt(s.commits)} commits in the last year, ${fmt(s.pullRequests)} pull requests, ${fmt(s.issues)} issues, ${fmt(s.stars)} stars, ${fmt(s.repos)} public repos`,
  });
}

// ---------------------------------------------------------------- 5. languages (half)
function percentSplit(langs, keep = 5) {
  const total = langs.reduce((a, l) => a + l.size, 0) || 1;
  const top = langs.slice(0, keep).map((l) => ({ name: l.name, v: (l.size / total) * 100 }));
  const rest = langs.slice(keep).reduce((a, l) => a + l.size, 0);
  if (rest > 0) top.push({ name: 'Other', v: (rest / total) * 100 });
  // largest remainder so the squares add up to exactly 100
  const floors = top.map((x) => Math.floor(x.v));
  let left = 100 - floors.reduce((a, b) => a + b, 0);
  top.map((x, i) => [x.v - floors[i], i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (left > 0) { floors[i]++; left--; } });
  return top.map((x, i) => ({ name: x.name, pct: floors[i] })).filter((x) => x.pct > 0);
}

async function languages(t) {
  const h = 400;
  const T = 13;
  const split = percentSplit(data.languages);
  const palette = t.mode === 'light'
    ? ['#9A0B10', '#E1141A', '#F08A80', '#F7C6BF', '#C49A93', '#E3CFC9']
    : ['#FF5A5E', '#E1141A', '#9A1218', '#FFA3A5', '#5A0D12', '#3A2527'];
  let css = palette.map((c, i) => `.g${i}{fill:${c}}`).join('');
  css += popCss('pp', T) + popCss('fd', T, { from: 'opacity:0;transform:translateX(-10px)', to: 'opacity:1;transform:none' });
  let body = title(PAD, 62, 'Languages', '1 square = 1%');
  const P = 25, S = 21, gx = PAD, gy = 102;
  const cells = [];
  split.forEach((l, li) => { for (let k = 0; k < l.pct; k++) cells.push(li); });
  for (let k = 0; k < 100; k++) {
    const x = k % 10, y = Math.floor(k / 10);
    body += `<rect class="l0" x="${gx + x * P}" y="${gy + y * P}" width="${S}" height="${S}" rx="4"/>`;
    if (cells[k] !== undefined) body += `<rect class="pp g${Math.min(cells[k], 5)}" x="${gx + x * P}" y="${gy + y * P}" width="${S}" height="${S}" rx="4" ${dl(k * 0.028)}/>`;
  }
  const lx = gx + 10 * P + 32;
  split.forEach((l, i) => {
    const y = gy + 10 + i * 40;
    body +=
      `<g class="fd" ${dl(0.4 + i * 0.25)}><rect x="${lx}" y="${y}" width="16" height="16" rx="3.5" class="g${Math.min(i, 5)}"/>` +
      `<text x="${lx + 28}" y="${y + 14}" font-size="16" class="tx">${esc(clip(l.name, 16, HW - PAD - lx - 28 - 60))}</text>` +
      `<text x="${HW - PAD}" y="${y + 14}" font-size="16" text-anchor="end" class="t2 b">${l.pct}%</text></g>`;
  });
  return svgDoc({ w: HW, h, t, css, body, sampleData: isSample, label: 'Languages: ' + split.map((l) => `${l.name} ${l.pct}%`).join(', ') });
}

// ---------------------------------------------------------------- 6. streak
const fmtDate = (iso) => (iso ? new Date(iso + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : '—');
const fmtShort = (iso) => (iso ? new Date(iso + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }) : '—');

async function streak(t) {
  const h = 330;
  const T = 14;
  const weeks = data.calendar.weeks;
  const days = weeks.flat();
  const st = streaks(days);
  let css = popCss('pp', T);
  css += popCss('lt', T, { inAt: 24, inLen: 3 });
  css += popCss('fd', T, { from: 'opacity:0;transform:translateY(8px)', to: 'opacity:1;transform:none' });
  css += `.lt{stroke:${t.text};stroke-width:1.6}`;
  const fill = t.mode === 'light' ? t.sq[3] : t.sq[4];
  let body = title(PAD, 62, 'Contributions', `${fmtDate(days[0]?.date)} → ${fmtDate(days.at(-1)?.date)}`);
  const P = 16.6, S = 13.2, gx = PAD, gy = 116;
  const pos = new Map();
  let lastMonth = -1;
  weeks.forEach((w, wi) => {
    const firstDay = w[0];
    const m = new Date(firstDay.date + 'T00:00:00Z').getUTCMonth();
    if (m !== lastMonth && new Date(firstDay.date + 'T00:00:00Z').getUTCDate() <= 7) {
      body += `<text x="${r2(gx + wi * P)}" y="${gy - 12}" font-size="12" class="t2">${new Date(firstDay.date + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' })}</text>`;
      lastMonth = m;
    }
    w.forEach((d) => {
      const dow = new Date(d.date + 'T00:00:00Z').getUTCDay();
      const x = r2(gx + wi * P), y = r2(gy + dow * P);
      pos.set(d.date, [x, y]);
      body += `<rect class="pp l${d.level}" x="${x}" y="${y}" width="${S}" height="${S}" rx="2.6" ${dl(wi * 0.03 + dow * 0.01)}/>`;
    });
  });
  // light the longest streak, one day at a time
  if (st.longest.len > 0) {
    const step = Math.min(0.14, 3 / st.longest.len);
    let i = 0;
    for (const d of days) {
      if (d.date < st.longest.start || d.date > st.longest.end) continue;
      const [x, y] = pos.get(d.date);
      body += `<rect class="lt" x="${x}" y="${y}" width="${S}" height="${S}" rx="2.6" fill="${fill}" ${dl(i++ * step)}/>`;
    }
  }
  const gridRight = gx + weeks.length * P;
  const sx = Math.max(gridRight + 40, W - PAD - 250);
  const blocks = [
    [fmt(data.calendar.total), 'total contributions', `in the last year`],
    [`${st.current.len} day${st.current.len === 1 ? '' : 's'}`, 'current streak', st.current.len ? `${fmtShort(st.current.start)} → ${fmtShort(st.current.end)}` : 'starts with the next commit'],
    [`${st.longest.len} day${st.longest.len === 1 ? '' : 's'}`, 'longest streak', st.longest.len ? `${fmtShort(st.longest.start)} → ${fmtDate(st.longest.end)}` : '—'],
  ];
  blocks.forEach(([big, label, sub], i) => {
    const y = 104 + i * 72;
    body +=
      `<g class="fd" ${dl(0.6 + i * 0.3)}><rect x="${sx}" y="${y - 22}" width="6" height="56" rx="2" class="${i === 2 ? 'l4' : 'l3'}"/>` +
      `<text x="${sx + 20}" y="${y + 2}" font-size="24" class="b">${esc(big)}</text>` +
      `<text x="${sx + 20}" y="${y + 22}" font-size="13" class="tx">${esc(label)}</text>` +
      `<text x="${sx + 20}" y="${y + 38}" font-size="12" class="t2">${esc(sub)}</text></g>`;
  });
  // little legend
  const ly = gy + 7 * P + 24;
  body += `<text x="${gx}" y="${ly + 11}" font-size="12" class="t2">less</text>`;
  for (let i = 0; i < 5; i++) body += `<rect x="${gx + 44 + i * 17}" y="${ly}" width="13" height="13" rx="2.6" class="l${i}"/>`;
  body += `<text x="${gx + 44 + 5 * 17 + 6}" y="${ly + 11}" font-size="12" class="t2">more</text>`;
  body += `<rect x="${gx + 190}" y="${ly}" width="13" height="13" rx="2.6" fill="${fill}" stroke="${t.text}" stroke-width="1.6"/><text x="${gx + 212}" y="${ly + 11}" font-size="12" class="t2">longest streak</text>`;

  return svgDoc({
    w: W, h, t, css, body, sampleData: isSample,
    label: `${fmt(data.calendar.total)} contributions in the last year. Current streak ${st.current.len} days, longest streak ${st.longest.len} days.`,
  });
}

// ---------------------------------------------------------------- 7. projects
function projectList() {
  const p = config.projects ?? {};
  const exclude = new Set((p.exclude ?? []).map((s) => s.toLowerCase()));
  const pinned = (p.pinned ?? []).map((s) => s.toLowerCase());
  let list = data.repos
    .filter((r) => !exclude.has(r.name.toLowerCase()))
    .filter((r) => (p.includeForks ? true : !r.fork))
    .filter((r) => (p.includeArchived ? true : !r.archived))
    .map((r) => ({
      ...r,
      url: r.url ?? `https://github.com/${config.username}/${r.name}`,
      description: r.description || p.descriptions?.[r.name] || '',
      topics: (r.topics?.length ? r.topics : p.tags?.[r.name]) ?? [],
      pinned: pinned.includes(r.name.toLowerCase()),
    }));
  list.sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    if (a.pinned) return pinned.indexOf(a.name.toLowerCase()) - pinned.indexOf(b.name.toLowerCase());
    return (b.pushedAt ?? '').localeCompare(a.pushedAt ?? '');
  });
  if (p.max > 0) list = list.slice(0, p.max);
  return list;
}

async function projectsHead(t, list, name, note) {
  const h = 132;
  const T = 12;
  const css = popCss('pp', T);
  let body = title(PAD, 70, name, note);
  // a strip of squares, one per repo, pinned ones brightest
  const n = list.length;
  list.forEach((r, i) => {
    const x = PAD + i * 20;
    if (x > W - PAD - 16) return;
    body += `<rect class="pp ${r.pinned ? 'l4' : 'l2'}" x="${x}" y="90" width="16" height="16" rx="3" ${dl(i * 0.06)}/>`;
  });
  if (!n) body += `<text x="${PAD}" y="104" font-size="14" class="t2">no public repos yet</text>`;
  return svgDoc({ w: W, h, t, css, body, sampleData: isSample, label: `${name}: ${note}` });
}

async function projectCard(t, r) {
  const h = 196;
  const T = 12;
  let css = popCss('pp', T) + popCss('fd', T, { from: 'opacity:0;transform:translateY(6px)', to: 'opacity:1;transform:none' });
  let body = '';
  // corner mini graph, seeded by the repo name
  const rand = rng(r.name);
  for (let y = 0; y < 3; y++) for (let x = 0; x < 6; x++) {
    const lv = rand() < 0.5 ? 0 : 1 + Math.floor(rand() * 4);
    body += `<rect class="pp l${lv}" x="${HW - PAD - 6 * 14 + x * 14 + 4}" y="${26 + y * 14}" width="11" height="11" rx="2.2" ${dl(x * 0.06 + y * 0.04)}/>`;
  }
  let nx = PAD;
  if (r.pinned) {
    body += `<g class="fd"><rect x="${PAD}" y="26" width="76" height="24" rx="6" class="l1"/><rect x="${PAD + 10}" y="33" width="10" height="10" rx="2" class="l4"/><text x="${PAD + 28}" y="43" font-size="13" class="tx b">pinned</text></g>`;
  }
  const ny = r.pinned ? 84 : 62;
  body += `<g class="fd" ${dl(0.1)}><text x="${nx}" y="${ny}" font-size="22" class="b">${esc(clip(r.name, 22, HW - PAD * 2 - (r.pinned ? 0 : 96)))}</text></g>`;
  const desc = r.description ? wrap(r.description, 15, HW - PAD * 2, r.pinned ? 2 : 3) : ['No description yet.'];
  desc.forEach((line, i) => {
    body += `<g class="fd" ${dl(0.25 + i * 0.1)}><text x="${PAD}" y="${ny + 30 + i * 21}" font-size="15" class="${r.description ? 'tx' : 't2'}">${esc(line)}</text></g>`;
  });
  // footer: language, tags, stars
  const fy = h - 30;
  let fx = PAD;
  if (r.language) {
    body += `<rect x="${fx}" y="${fy - 11}" width="12" height="12" rx="2.5" class="l3"/><text x="${fx + 20}" y="${fy}" font-size="14" class="t2">${esc(r.language)}</text>`;
    fx += 20 + textWidth(r.language, 14) + 18;
  }
  for (const tag of (r.topics ?? []).slice(0, 3)) {
    const w = textWidth(tag, 12) + 16;
    if (fx + w > HW - PAD - 60) break;
    body += `<rect x="${fx}" y="${fy - 15}" width="${w}" height="21" rx="5" class="l0"/><text x="${fx + 8}" y="${fy}" font-size="12" class="tx">${esc(tag)}</text>`;
    fx += w + 8;
  }
  if (r.stars) body += `<text x="${HW - PAD}" y="${fy}" font-size="14" text-anchor="end" class="t2">★ ${fmt(r.stars)}</text>`;
  return svgDoc({ w: HW, h, t, css, body, label: `${r.name}${r.description ? ': ' + r.description : ''}` });
}

// ---------------------------------------------------------------- papers
const paperName = (p) => p.title.split(/:\s/)[0];
async function paperCard(t, p, i) {
  const T = 13;
  const css = popCss('pp', T) + popCss('fd', T, { from: 'opacity:0;transform:translateY(6px)', to: 'opacity:1;transform:none' });
  const ieee = /\bIEEE\b/.test(`${p.venue ?? ''} ${p.title}`);
  const tx = PAD + 128, right = W - PAD;
  const name = paperName(p), rest = p.title.slice(name.length).replace(/^:\s*/, '');
  const sub = rest ? wrap(rest, 18, right - tx, 2) : [];
  const h = 150 + sub.length * 25;
  let body = `<rect class="l0" x="${PAD}" y="34" width="96" height="96" rx="14"/><g class="pp" ${dl(i * 0.2)}>${icon(ieee ? 'ieee' : null, PAD + 22, 56, 52, 'ic', 'paper')}</g>`;
  body += `<g class="fd" ${dl(0.1 + i * 0.2)}><text x="${tx}" y="60" font-size="26" class="b">${esc(clip(name, 26, right - tx - 130))}</text></g>`;
  sub.forEach((line, k) => { body += `<g class="fd" ${dl(0.25 + i * 0.2 + k * 0.1)}><text x="${tx}" y="${92 + k * 25}" font-size="18" class="tx">${esc(line)}</text></g>`; });
  const y = 98 + sub.length * 25;
  body += `<g class="fd" ${dl(0.45 + i * 0.2)}><text x="${tx}" y="${y}" font-size="15" class="t2">${esc(clip(p.venue || 'Paper', 15, right - tx))}</text>`;
  if (p.doi) body += `<text x="${tx}" y="${y + 24}" font-size="15" class="ac b">doi.org/${esc(p.doi)}</text>`;
  body += '</g>';
  const tag = 'published', tw = textWidth(tag, 14) + 40;
  body += `<g class="fd" ${dl(0.6 + i * 0.2)}><rect x="${right - tw}" y="38" width="${tw}" height="28" rx="7" class="l1"/><rect x="${right - tw + 11}" y="47" width="10" height="10" rx="2" class="l4"/><text x="${right - tw + 28}" y="57" font-size="14" class="tx b">${tag}</text></g>`;
  return svgDoc({ w: W, h, t, css, body, label: `Paper: ${p.title}. ${p.venue ?? ''}` });
}

// ---------------------------------------------------------------- 8. links
async function linkCard(t, l, i) {
  const w = 300, h = 92;
  const T = 11;
  let css = popCss('pp', T) + popCss('fd', T, { from: 'opacity:0;transform:translateX(-8px)', to: 'opacity:1;transform:none' });
  const slugName = linkIconSlug[l.type] ?? null;
  let body = `<g class="pp" ${dl(i * 0.15)}>${icon(slugName, 26, 28, 36, 'ic', l.type === 'linkedin' ? 'linkedin' : l.type === 'email' ? 'email' : l.type === 'portfolio' ? 'globe' : 'link')}</g>`;
  body += `<g class="fd" ${dl(i * 0.15 + 0.2)}><text x="80" y="55" font-size="20" class="b">${esc(l.label)}</text></g>`;
  for (let k = 0; k < 8; k++) body += `<rect class="pp l${1 + (k % 4)}" x="${w - 26 - (8 - k) * 9}" y="${h - 22}" width="7" height="7" rx="1.5" ${dl(i * 0.15 + 0.3 + k * 0.05)}/>`;
  return svgDoc({ w, h, t, css, body, label: `${l.label}` });
}

// ---------------------------------------------------------------- 9. footer
async function footer(t) {
  const h = 210;
  const T = 11;
  const cmd = '$ git push origin main';
  const n = 40;
  let css = '';
  css += `@keyframes ty{0%{width:0}${r2((1.4 / T) * 100)}%,86%{width:${textWidth(cmd, 20) + 4}px}92%,100%{width:0}}.ty{animation:ty ${T}s steps(${cmd.length}) infinite both}`;
  css += popCss('pp', T, { inAt: 14, inLen: 3 });
  css += popCss('fd', T, { inAt: 48, inLen: 5, from: 'opacity:0;transform:translateY(6px)', to: 'opacity:1;transform:none' });
  let body = `<defs><clipPath id="tc"><rect class="ty" x="${PAD}" y="30" height="40" width="${textWidth(cmd, 20) + 4}"/></clipPath></defs>`;
  body += `<g clip-path="url(#tc)"><text x="${PAD}" y="62" font-size="20" class="b"><tspan class="ac">$</tspan> git push origin main</text></g>`;
  const S = 16, P = 20;
  for (let k = 0; k < n; k++) {
    body += `<rect class="l0" x="${PAD + k * P}" y="92" width="${S}" height="${S}" rx="3"/>`;
    body += `<rect class="pp l${k < n - 1 ? 3 : 4}" x="${PAD + k * P}" y="92" width="${S}" height="${S}" rx="3" ${dl(k * 0.06)}/>`;
  }
  body += `<text x="${PAD + n * P + 12}" y="106" font-size="16" class="t2">100%</text>`;
  body += `<g class="fd"><text x="${PAD}" y="158" font-size="20" class="tx">Everything up-to-date</text></g>`;
  body += `<g class="fd" ${dl(0.4)}><text x="${W - PAD}" y="158" font-size="13" text-anchor="end" class="t2">${isSample ? 'sample data' : 'updated ' + fmtDate(live.fetchedAt.slice(0, 10))}</text></g>`;
  return svgDoc({ w: W, h, t, css, body, label: 'git push origin main: Everything up-to-date' });
}

// ---------------------------------------------------------------- 10. the RPG part below the cards
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

// one heading per act. The squares on the right count how far down the page you are.
async function actHead(t, name, n, total) {
  const h = 108;
  const css = '@keyframes pl{0%,60%,100%{opacity:1}30%{opacity:.3}}.pl{animation:pl 2.4s ease-in-out infinite}';
  const tag = n ? `ACT ${ROMAN[n]}` : null;
  const tw = tag ? textWidth(tag, 20) + 32 : 64;
  let body = `<rect class="l3" x="${PAD}" y="33" width="${tw}" height="42" rx="9"/>`;
  body += tag
    ? `<text x="${PAD + tw / 2}" y="61" font-size="20" text-anchor="middle" class="b on">${tag}</text>`
    : icon(null, PAD + 19, 41, 26, 'on', 'play');
  body += `<text x="${PAD + tw + 24}" y="63" font-size="27" class="b">${esc(name)}</text>`;
  const S = 18, P = 24, x0 = W - PAD - total * P + (P - S);
  for (let k = 1; k <= total; k++) {
    const cls = !n ? `l${1 + ((k - 1) % 4)}` : k < n ? 'l2' : k === n ? 'l4' : 'l0';
    body += `<rect class="${!n || k === n ? 'pl ' : ''}${cls}" x="${x0 + (k - 1) * P}" y="45" width="${S}" height="${S}" rx="4"${n ? '' : ' ' + dl(k * 0.15)}/>`;
  }
  return svgDoc({ w: W, h, t, css: css + ON, body, label: tag ? `${tag}: ${name}` : name });
}
const ON = '.on{fill:#FFF7F2;color:#FFF7F2}';

// a stat as 20 squares
async function statBar(t, value) {
  const S = 13, P = 16, w = 20 * P - (P - S), h = S;
  let body = '';
  for (let k = 0; k < 20; k++) {
    const cls = k >= value ? 'l0' : k < value / 3 ? 'l2' : k < value - 2 ? 'l3' : 'l4';
    body += `<rect class="${cls}" x="${k * P}" width="${S}" height="${S}" rx="3"/>`;
  }
  return svgDoc({ w, h, t, body, label: `${value} out of 20`, frame: false });
}

async function button(t, b) {
  const h = 76, size = 21, solid = b.style !== 'outline';
  const w = Math.round(b.width ?? 66 + textWidth(b.label, size) + 34);
  const inner = 38 + textWidth(b.label, size), x = (w - inner) / 2;
  const cls = solid ? 'on' : 'ic';
  const body =
    `<rect class="${solid ? 'l3' : 'l0'}" x="1.5" y="1.5" width="${w - 3}" height="${h - 3}" rx="14"${solid ? '' : ` stroke="${t.sq[3]}" stroke-width="2"`}/>` +
    icon(linkIconSlug[b.icon] ?? null, x, (h - 26) / 2, 26, cls, b.icon) +
    `<text x="${r2(x + 38)}" y="${h / 2 + 7.5}" font-size="${size}" class="b ${cls}">${esc(b.label)}</text>`;
  return svgDoc({ w, h, t, css: ON, body, label: b.label, frame: false });
}

// ---------------------------------------------------------------- write everything
if (!only.length) await rm(cardsDir, { recursive: true, force: true });
await mkdir(cardsDir, { recursive: true });

const face = await faceGrid();
const list = projectList();
const written = {}; // base name -> { light, dark, v }

async function both(name, fn) {
  if (only.length && !only.includes(name)) return;
  const out = {};
  for (const mode of ['light', 'dark']) {
    const svg = await fn(theme(mode));
    await writeFile(join(cardsDir, `${name}-${mode}.svg`), svg);
    out[mode] = svg;
  }
  written[name] = { v: hash(out.light + out.dark).slice(0, 8) };
}

await both('header', (t) => header(t, face));
await both('about', about);
await both('stack', stack);
await both('stats', stats);
await both('languages', languages);
await both('streak', streak);
const picked = list.filter((r) => r.pinned), others = list.filter((r) => !r.pinned);
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
if (picked.length) await both('projects', (t) => projectsHead(t, picked, 'Projects', 'the ones to open first'));
if (others.length) await both('more', (t) => projectsHead(t, others, picked.length ? 'More repos' : 'Projects', `${plural(others.length, 'public repo')}, newest push first`));
for (const [i, p] of data.papers.entries()) await both(`paper-${i + 1}`, (t) => paperCard(t, p, i));
for (const r of list) await both(`project-${slug(r.name)}`, (t) => projectCard(t, r));
const links = (config.links ?? []).slice(0, 6);
for (const [i, l] of links.entries()) await both(`link-${slug(l.type || l.label)}`, (t) => linkCard(t, l, i));
await both('footer', footer);
const rpg = config.rpg ?? {};
await both('act-0', (t) => actHead(t, rpg.game, 0, rpg.acts.length));
for (const [i, name] of (rpg.acts ?? []).entries()) await both(`act-${i + 1}`, (t) => actHead(t, name, i + 1, rpg.acts.length));
for (let v = 1; v <= 20; v++) await both(`bar-${v}`, (t) => statBar(t, v));
for (const b of rpg.buttons ?? []) await both(`button-${b.id}`, (t) => button(t, b));

// every card link in README.md gets the hash of its drawing, so GitHub never shows an old one
const freshLinks = (text) => text.replace(/(profile\/cards\/)([a-z0-9-]+?)(-(?:dark|light)\.svg)(?:\?v=[0-9a-z]+)?/g, (m, a, name, b) => (written[name] ? `${a}${name}${b}?v=${written[name].v}` : m));

// ---------------------------------------------------------------- partial run: bump ?v= and stop
if (only.length) {
  const path = join(root, 'README.md');
  if (isSample && !Object.keys(written).length) process.exit(0);
  await writeFile(path, freshLinks(await readFile(path, 'utf8')));
  console.log(`render: ${Object.keys(written).join(', ') || 'no matching card'}. Everything else left as it was.`);
  process.exit(0);
}

// ---------------------------------------------------------------- README block
const pic = (name, alt, width, href) => {
  const v = written[name].v;
  const img =
    `<picture><source media="(prefers-color-scheme: dark)" srcset="profile/cards/${name}-dark.svg?v=${v}">` +
    `<img src="profile/cards/${name}-light.svg?v=${v}" alt="${esc(alt)}" width="${width}"></picture>`;
  return href ? `<a href="${esc(href)}">${img}</a>` : img;
};

const lines = [];
lines.push('<!--SQUARES:START-->');
lines.push('<!-- This block is drawn by profile/render.mjs. Edit profile/config.json instead of this part. -->');
lines.push('<div align="center">');
lines.push('');
lines.push(pic('header', `${config.name}: ${config.role.replaceAll('\n', ', ')}`, '100%'));
const rowsOf = (arr, n, fn) => { for (let i = 0; i < arr.length; i += n) lines.push(arr.slice(i, i + n).map(fn).join(' ')); };
const repoPic = (r) => pic(`project-${slug(r.name)}`, `${r.name}${r.description ? ': ' + r.description : ''}`, '49%', r.url);
rowsOf(links, 3, (l) => pic(`link-${slug(l.type || l.label)}`, l.label, '32%', l.url));
lines.push(pic('about', 'About me, as a git log', '100%'));
data.papers.forEach((p, i) => lines.push(pic(`paper-${i + 1}`, `Paper: ${p.title}. ${p.venue ?? ''}`, '100%', p.url)));
if (picked.length) { lines.push(pic('projects', 'Projects', '100%')); rowsOf(picked, 2, repoPic); }
lines.push(pic('stack', 'My stack', '100%'));
lines.push(pic('stats', 'GitHub stats', '49%') + ' ' + pic('languages', 'Languages', '49%'));
lines.push(pic('streak', 'Contribution streak', '100%'));
if (others.length) { lines.push(pic('more', 'More repos', '100%')); rowsOf(others, 2, repoPic); }
lines.push(pic('footer', 'git push origin main: Everything up-to-date', '100%'));
lines.push('');
lines.push('</div>');
lines.push('<!--SQUARES:END-->');
const block = lines.join('\n');

const readmePath = join(root, 'README.md');
let readme = existsSync(readmePath) ? await readFile(readmePath, 'utf8') : '';
const eol = readme.includes('\r\n') ? '\r\n' : '\n';
const START = '<!--SQUARES:START-->', END = '<!--SQUARES:END-->';
if (readme.includes(START) && readme.includes(END)) {
  readme = readme.slice(0, readme.indexOf(START)) + block + readme.slice(readme.indexOf(END) + END.length);
} else if (!readme.trim()) {
  readme = block + '\n';
} else {
  // put the cards at the very top, after a leading HTML comment if the file opens with one
  const m = readme.match(/^\s*<!--[\s\S]*?-->\s*\n/);
  const at = m ? m[0].length : 0;
  readme = readme.slice(0, at) + '\n' + block + '\n\n' + readme.slice(at);
}

// ---------------------------------------------------------------- Quest Log table
const DAY = 86400000;
const cell = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();
const brief = (s) => (s.length <= 110 ? s : s.slice(0, 110).replace(/[\s,;:]+\S*$/, '') + '…');
const STATUS = { active: '⚡ IN PROGRESS', done: '✅ CLEARED', published: '✅ PUBLISHED' };
const quests = [
  ...data.papers.map((p) => {
    const name = paperName(p), rest = p.title.slice(name.length).replace(/^:\s*/, '');
    return ['📜', `**[${cell(name)}](${p.url})**`, cell(rest || p.title), `\`${/\bIEEE\b/.test(p.venue ?? '') ? 'IEEE paper' : 'paper'}\``, STATUS.published];
  }),
  ...(config.quests?.extra ?? []).map((q) => [q.icon ?? '⚙️', q.url ? `**[${cell(q.name)}](${q.url})**` : `**${cell(q.name)}**`, cell(q.objective), cell(q.reward), STATUS[q.status] ?? STATUS.active]),
  ...picked.map((r) => {
    const fresh = !r.archived && Date.parse(live?.fetchedAt ?? 0) - Date.parse(r.pushedAt ?? 0) < 45 * DAY;
    const langs = (r.languages?.length ? r.languages : [r.language]).filter(Boolean).slice(0, 3);
    return ['🛠️', `**[\`${cell(r.name)}\`](${r.url})**`, brief(cell(r.description)), langs.map((l) => `\`${l}\``).join(' '), fresh ? STATUS.active : STATUS.done];
  }),
];
const QS = '<!--QUESTS:START-->', QE = '<!--QUESTS:END-->';
if (readme.includes(QS) && readme.includes(QE)) {
  const table = ['| | QUEST | OBJECTIVE | REWARD | STATUS |', '|:--|:--|:--|:--|:--|', ...quests.map((q) => `| ${q.join(' | ')} |`)];
  readme = readme.slice(0, readme.indexOf(QS)) + [QS, '<!-- Drawn by profile/render.mjs from your papers, pinned repos and "quests" in profile/config.json. -->', '', ...table, '', QE].join('\n') + readme.slice(readme.indexOf(QE) + QE.length);
}
readme = freshLinks(readme);
await writeFile(readmePath, eol === '\r\n' ? readme.replace(/\r?\n/g, '\r\n') : readme);

// ---------------------------------------------------------------- local preview page
const order = [['100%', 'header']];
const orderOf = (arr, n, w, fn) => { for (let i = 0; i < arr.length; i += n) order.push([w, ...arr.slice(i, i + n).map(fn)]); };
orderOf(links, 3, '32%', (l) => `link-${slug(l.type || l.label)}`);
order.push(['100%', 'about']);
data.papers.forEach((_, i) => order.push(['100%', `paper-${i + 1}`]));
if (picked.length) { order.push(['100%', 'projects']); orderOf(picked, 2, '49%', (r) => `project-${slug(r.name)}`); }
order.push(['100%', 'stack'], ['49%', 'stats', 'languages'], ['100%', 'streak']);
if (others.length) { order.push(['100%', 'more']); orderOf(others, 2, '49%', (r) => `project-${slug(r.name)}`); }
order.push(['100%', 'footer'], ['100%', 'act-0'], ['34%', 'button-play']);
(rpg.acts ?? []).forEach((_, i) => order.push(['100%', `act-${i + 1}`]));
const col = (mode) =>
  order
    .map(([w, ...arr]) => {
      return `<div class="row">${arr.map((n) => `<img src="cards/${n}-${mode}.svg" width="${w}">`).join('')}</div>`;
    })
    .join('\n');
const preview = `<!doctype html><meta charset="utf-8"><title>Profile cards preview</title>
<style>body{margin:0;font-family:system-ui;display:flex;gap:24px;padding:24px;background:#888}
.col{width:830px;padding:24px;border-radius:12px}.light{background:#fff}.dark{background:#0d1117}
.row{display:flex;justify-content:center;gap:2%;margin:0 0 6px}img{display:block}h2{margin:0 0 12px;font-size:14px}
.light h2{color:#1f2328}.dark h2{color:#e6edf3}</style>
<div class="col light"><h2>Light</h2>${col('light')}</div><div class="col dark"><h2>Dark</h2>${col('dark')}</div>`;
await writeFile(join(here, 'preview.html'), preview);

console.log(`render: ${Object.keys(written).length} cards × 2 themes${isSample ? ' (sample data)' : ''}. README.md updated. Preview: profile/preview.html`);
