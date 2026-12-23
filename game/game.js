/* ══════════════════════════════════════════════════════════════════════════
   NIGHT SHIFT: a small driving game about Md Yeasin Arafat.
   Plain JavaScript on top of three.js (lib/three.min.js). No build step.
   All the words live in content.js.
   ══════════════════════════════════════════════════════════════════════════ */
(async () => {
'use strict';
const T3 = window.THREE, C = window.GAME_CONTENT;
const $ = (id) => document.getElementById(id);

/* ── small helpers ─────────────────────────────────────────────────────── */
const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (rate, dt) => 1 - Math.exp(-rate * dt);
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
let seed = 20261223;
const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const hash2 = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const isTouch = matchMedia('(pointer: coarse)').matches;

/* ── words on the page ─────────────────────────────────────────────────── */
$('tTitle').innerHTML = C.title.split(' ').map((w) => w.replace(/</g, '&lt;')).join('<br>');
$('tBangla').textContent = C.titleBangla;
$('tIntro').textContent = C.intro;
const linkRow = (el, links) => {
  el.replaceChildren(...(links || []).map(([label, url]) => {
    const a = document.createElement('a'); a.href = url; a.textContent = label;
    if (!url.startsWith('mailto:')) { a.target = '_blank'; a.rel = 'noopener'; }
    return a;
  }));
};

/* ── renderer, or a plain page if 3D is not available ──────────────────── */
const LOW = /[?&]q=low/.test(location.search);
let renderer;
try {
  renderer = new T3.WebGLRenderer({ canvas: $('cv'), antialias: true, powerPreference: 'high-performance' });
} catch (e) {
  $('tIntro').textContent = 'This browser has 3D graphics (WebGL) turned off, so the game cannot start here. Here is the short version. ' + C.ending.text;
  $('play').hidden = true; $('how').className = 'links'; linkRow($('how'), C.ending.links);
  return;
}
try {
  await Promise.race([
    Promise.all([document.fonts.load('800 40px Anek', 'Aa'), document.fonts.load('700 40px Anek', 'ব')]),
    new Promise((r) => setTimeout(r, 4000)),
  ]);
} catch (e) { /* system font is fine */ }

const maxDpr = LOW ? 1 : isTouch ? 1.5 : 1.75;
let dpr = Math.min(devicePixelRatio || 1, maxDpr);
renderer.setPixelRatio(dpr);
renderer.shadowMap.enabled = !LOW;
renderer.shadowMap.type = T3.PCFShadowMap;
renderer.toneMapping = T3.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;

const scene = new T3.Scene();
const camera = new T3.PerspectiveCamera(55, 1, 0.3, 420);

/* ── the four districts ────────────────────────────────────────────────── */
const ORDER = ['origin', 'arcane', 'shadow', 'forge'];
const HEX = ['#8fa6ff', '#ffb52e', '#ab8dff', '#ff5a5e', '#2fd8c3', '#fff0cf'];
const ACC = HEX.map((h) => new T3.Color(h));
const D = {
  origin: { i: 1, x: -54, z: 0 }, arcane: { i: 2, x: 0, z: -54 },
  shadow: { i: 3, x: 54, z: 0 }, forge: { i: 4, x: 0, z: 54 },
};
for (const k of ORDER) Object.assign(D[k], { key: k, text: C.districts[k], n: 0, total: 5, done: false, css: `var(--${k})` });
const RADIUS = 23;
const EDGE = 84;                        // the drivable world is a circle
const districtAt = (x, z) => ORDER.find((k) => Math.hypot(x - D[k].x, z - D[k].z) < RADIUS) || null;

/* ── ground: every tile is one square of the contribution graph ────────── */
const TILE = 1.5, GRID = 124;
const paint = new Uint8Array(GRID * GRID * 4);      // r level, g accent, b bump, a hint
const bump = new Float32Array(GRID * GRID);
const isTile = new Uint8Array(GRID * GRID);
const glyphTile = new Uint8Array(GRID * GRID);
const paintTex = new T3.DataTexture(paint, GRID, GRID, T3.RGBAFormat, T3.UnsignedByteType);
paintTex.needsUpdate = true;
const tileOf = (v) => Math.floor(v / TILE + GRID / 2);
const posOf = (i) => (i - GRID / 2 + 0.5) * TILE;
const onRoad = (x, z) => (Math.abs(x) < 5 && Math.abs(z) < 36) || (Math.abs(z) < 5 && Math.abs(x) < 36) || Math.hypot(x, z) < 13;

const U = { uPaint: { value: paintTex }, uAcc: { value: ACC }, uTime: { value: 0 }, uGlow: { value: 1 }, uNight: { value: 1 } };
{
  const list = [];
  for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) {
    const x = posOf(i), z = posOf(j);
    if (Math.hypot(x, z) < EDGE + 7) { list.push([i, j, x, z]); isTile[j * GRID + i] = Math.hypot(x, z) < EDGE ? 1 : 0; }
  }
  const geo = new T3.BoxGeometry(TILE * 0.95, 1.4, TILE * 0.95); geo.translate(0, -0.7, 0);
  const at = new Float32Array(list.length * 2);
  const mat = new T3.MeshLambertMaterial();
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = 'attribute vec2 aT; uniform sampler2D uPaint; varying vec4 vPt; varying vec2 vTu; varying float vTop;\n' + s.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vPt = texture2D(uPaint, aT); transformed.y += vPt.b * 0.6; vTu = uv; vTop = step(0.5, normal.y);');
    s.fragmentShader = 'uniform vec3 uAcc[6]; uniform float uTime; uniform float uGlow; varying vec4 vPt; varying vec2 vTu; varying float vTop;\n' + s.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 qd = abs(vTu - 0.5) - 0.34; float sd = length(max(qd, 0.0)) + min(max(qd.x, qd.y), 0.0) - 0.16;
        float aa = fwidth(sd) + 1e-4; float inside = mix(1.0, 1.0 - smoothstep(-aa, aa, sd), vTop);
        float rim = vTop * (1.0 - smoothstep(0.0, 0.035 + aa, abs(sd + 0.05)));
        vec3 acc = uAcc[int(vPt.g * 255.0 + 0.5)];
        diffuseColor.rgb = mix(diffuseColor.rgb, acc * 0.62, vPt.r * 0.85) * mix(0.22, 1.0, inside);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += acc * inside * uGlow * (vPt.r * vPt.r * 0.72 + vPt.b * 0.9);
        totalEmissiveRadiance += acc * vPt.a * (rim * 0.75 + inside * 0.07) * (0.75 + 0.25 * sin(uTime * 3.0));`);
  };
  const mesh = new T3.InstancedMesh(geo, mat, list.length);
  const m = new T3.Matrix4(), c = new T3.Color(), tint = new T3.Color();
  list.forEach(([i, j, x, z], n) => {
    const r = Math.hypot(x, z);
    m.makeTranslation(x, r > EDGE ? 0.5 + hash2(i, j) * 0.5 : 0, z); mesh.setMatrixAt(n, m);
    at[n * 2] = (i + 0.5) / GRID; at[n * 2 + 1] = (j + 0.5) / GRID;
    const k = districtAt(x, z);
    if (onRoad(x, z)) c.set('#4a4f7c'); else c.set('#343a66');
    if (k) c.lerp(tint.copy(ACC[D[k].i]).multiplyScalar(0.3), 0.3);
    c.multiplyScalar(0.86 + hash2(i * 3, j * 7) * 0.28);
    mesh.setColorAt(n, c);
  });
  geo.setAttribute('aT', new T3.InstancedBufferAttribute(at, 2));
  mesh.frustumCulled = false; mesh.receiveShadow = true; scene.add(mesh);
}

let litCount = 0, handLit = 0, paintDirty = true;
const awake = [];
function setTile(i, j, acc, quiet) {
  const n = j * GRID + i;
  if (i < 0 || j < 0 || i >= GRID || j >= GRID || !isTile[n] || paint[n * 4]) return false;
  paint[n * 4] = [96, 150, 205, 255][Math.floor(hash2(i * 5 + 1, j * 3 + 2) * 4)];
  paint[n * 4 + 1] = acc; paint[n * 4 + 3] = 0;
  bump[n] = quiet ? 0.35 : 1; awake.push(n); litCount++; paintDirty = true;
  if (glyphTile[n]) onGlyph();
  return true;
}
function brush(x, z, r) {
  let fresh = 0;
  const i0 = tileOf(x - r), i1 = tileOf(x + r), j0 = tileOf(z - r), j1 = tileOf(z + r);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const px = posOf(i), pz = posOf(j);
    if (Math.abs(px - x) > r || Math.abs(pz - z) > r) continue;
    const k = districtAt(px, pz);
    if (setTile(i, j, k ? D[k].i : 0)) { fresh++; handLit++; }
  }
  return fresh;
}

/* ── geometry kit: collect pieces, merge them, draw them in one call ───── */
class Kit {
  constructor() { this.parts = {}; }
  add(geo, color, { at = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1], mat = 'matte', gain = 1 } = {}) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const n of Object.keys(g.attributes)) if (n !== 'position' && n !== 'normal') g.deleteAttribute(n);
    g.applyMatrix4(new T3.Matrix4().compose(new T3.Vector3(...at), new T3.Quaternion().setFromEuler(new T3.Euler(...rot)), new T3.Vector3(...scale)));
    const c = new T3.Color(color).multiplyScalar(gain), n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
    g.setAttribute('color', new T3.BufferAttribute(a, 3));
    (this.parts[mat] ??= []).push(g);
    return this;
  }
  box(w, h, d, color, o = {}) { return this.add(o.r ? new T3.RoundedBoxGeometry(w, h, d, 2, o.r) : new T3.BoxGeometry(w, h, d), color, o); }
  cyl(r0, r1, h, color, o = {}) { return this.add(new T3.CylinderGeometry(r0, r1, h, o.seg || 12), color, o); }
  build(shadows = true) {
    const g = new T3.Group();
    for (const [k, list] of Object.entries(this.parts)) {
      const mesh = new T3.Mesh(T3.mergeGeometries(list), MAT[k]);
      mesh.castShadow = shadows && k !== 'glow' && k !== 'glass'; mesh.receiveShadow = k === 'matte'; g.add(mesh);
    }
    return g;
  }
}
const MAT = {
  matte: new T3.MeshLambertMaterial({ vertexColors: true }),
  paint: new T3.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.05 }),
  glow: new T3.MeshBasicMaterial({ vertexColors: true }),
  glass: new T3.MeshStandardMaterial({ vertexColors: true, roughness: 0.08, metalness: 0.2, transparent: true, opacity: 0.42 }),
};
function textPlane(w, h, px, draw, { emissive = 1, transparent = false } = {}) {
  const cv = document.createElement('canvas'); cv.width = px; cv.height = Math.round(px * h / w);
  const g = cv.getContext('2d'); draw(g, cv.width, cv.height);
  const tex = new T3.CanvasTexture(cv); tex.colorSpace = T3.SRGBColorSpace; tex.anisotropy = 4;
  const mesh = new T3.Mesh(new T3.PlaneGeometry(w, h), new T3.MeshBasicMaterial({ map: tex, transparent, color: new T3.Color(emissive, emissive, emissive) }));
  mesh.redraw = (fn) => { fn(g, cv.width, cv.height); tex.needsUpdate = true; };
  return mesh;
}
const font = (g, weight, size, width = 'normal') => { g.font = `${weight} ${size}px Anek, system-ui, sans-serif`; try { g.fontStretch = width; } catch (e) {} };

/* ── solid things ──────────────────────────────────────────────────────── */
const circles = [], boxes = [], ramps = [];
const solidCircle = (x, z, r) => { const c = { x, z, r }; circles.push(c); return c; };
const solidBox = (x, z, w, d) => { const b = { x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2 }; boxes.push(b); return b; };
// pushes a circle of radius r out of everything solid; returns the last contact normal and reports each one
function pushOut(p, r, each = () => {}) {
  let hit = null;
  for (const c of circles) {
    const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), m = c.r + r;
    if (d < m && d > 1e-4) { hit = { x: dx / d, z: dz / d }; p.x = c.x + hit.x * m; p.z = c.z + hit.z * m; each(hit); }
  }
  for (const b of boxes) {
    const cx = clamp(p.x, b.x0, b.x1), cz = clamp(p.z, b.z0, b.z1), dx = p.x - cx, dz = p.z - cz, d = Math.hypot(dx, dz);
    if (d >= r) continue;
    if (d > 1e-4) { hit = { x: dx / d, z: dz / d }; p.x = cx + hit.x * r; p.z = cz + hit.z * r; each(hit); }
    else {
      const o = [p.x - b.x0, b.x1 - p.x, p.z - b.z0, b.z1 - p.z], k = o.indexOf(Math.min(...o));
      hit = [{ x: -1, z: 0 }, { x: 1, z: 0 }, { x: 0, z: -1 }, { x: 0, z: 1 }][k];
      if (k === 0) p.x = b.x0 - r; else if (k === 1) p.x = b.x1 + r; else if (k === 2) p.z = b.z0 - r; else p.z = b.z1 + r;
      each(hit);
    }
  }
  const d = Math.hypot(p.x, p.z);
  if (d > EDGE - 2) { hit = { x: -p.x / d, z: -p.z / d }; p.x *= (EDGE - 2) / d; p.z *= (EDGE - 2) / d; each(hit); }
  return hit;
}
function rampHeight(x, z) {
  let h = 0;
  for (const r of ramps) {
    const dx = x - r.x, dz = z - r.z, u = dx * r.dx + dz * r.dz, v = dx * r.dz - dz * r.dx;
    if (Math.abs(u) < r.len / 2 && Math.abs(v) < r.wid / 2) h = Math.max(h, (u / r.len + 0.5) * r.h);
  }
  return h;
}

/* ── sky, light, skyline ───────────────────────────────────────────────── */
const SKY = {
  night: { top: '#070b22', low: '#2a3270', haze: '#1c2352', hemi: '#a3a8ea', ground: '#4a3f78', sun: '#b9c4ff', hemiI: 1.7, sunI: 1.7 },
  dawn: { top: '#3f63b8', low: '#ff9d72', haze: '#c77f8c', hemi: '#a9b8f0', ground: '#7a4a5c', sun: '#ffb27a', hemiI: 1.35, sunI: 2.9 },
};
for (const s of Object.values(SKY)) for (const k of Object.keys(s)) if (typeof s[k] === 'string') s[k] = new T3.Color(s[k]);
const skyU = { uTop: { value: new T3.Color() }, uLow: { value: new T3.Color() }, uSun: { value: new T3.Vector3(0.72, -0.2, -0.7) }, uDay: { value: 0 } };
const sky = new T3.Mesh(new T3.SphereGeometry(380, 32, 20), new T3.ShaderMaterial({
  side: T3.BackSide, depthWrite: false, fog: false, uniforms: skyU,
  vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: `uniform vec3 uTop, uLow, uSun; uniform float uDay; varying vec3 vD;
    void main(){ vec3 d = normalize(vD); float h = clamp(d.y * 1.5 + 0.06, 0.0, 1.0);
      vec3 c = mix(uLow, uTop, pow(h, 0.55));
      float s = max(dot(d, normalize(uSun)), 0.0);
      c += vec3(1.0, 0.55, 0.3) * (pow(s, 6.0) * 0.35 + pow(s, 60.0) * 0.5) * uDay;
      c += vec3(1.0, 0.86, 0.66) * smoothstep(0.9965, 0.9978, s) * 2.2 * uDay;
      vec3 md = normalize(vec3(-0.45, 0.42, -0.79)); float m = dot(d, md);
      float cut = dot(d, normalize(md + vec3(0.028, 0.016, 0.0)));
      c += vec3(0.95, 0.93, 0.82) * smoothstep(0.99905, 0.9992, m) * (1.0 - smoothstep(0.99905, 0.9992, cut)) * (1.0 - uDay) * 1.3;
      gl_FragColor = vec4(c, 1.0); }`,
}));
sky.frustumCulled = false; scene.add(sky);
const starMat = new T3.PointsMaterial({ size: 1.7, sizeAttenuation: false, color: '#dfe5ff', transparent: true, fog: false, depthWrite: false });
{
  const p = []; for (let i = 0; i < 520; i++) { const a = rnd() * TAU, y = 0.12 + rnd() * 0.88, r = Math.sqrt(1 - y * y); p.push(Math.cos(a) * r * 370, y * 370, Math.sin(a) * r * 370); }
  const g = new T3.BufferGeometry(); g.setAttribute('position', new T3.BufferAttribute(new Float32Array(p), 3));
  const s = new T3.Points(g, starMat); s.frustumCulled = false; scene.add(s);
}
scene.fog = new T3.FogExp2('#1c2352', 0.0088);
const hemi = new T3.HemisphereLight('#fff', '#000', 1); scene.add(hemi);
const sun = new T3.DirectionalLight('#fff', 1); scene.add(sun, sun.target);
sun.castShadow = !LOW; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.05;
Object.assign(sun.shadow.camera, { left: -34, right: 34, top: 34, bottom: -34, near: 1, far: 130 });
let high = 0, day = 0, dayGoal = 0;               // 0 is 3:00 am, 1 is sunrise
function applySky() {
  const t = smooth(0, 1, day), a = SKY.night, b = SKY.dawn;
  skyU.uTop.value.lerpColors(a.top, b.top, t); skyU.uLow.value.lerpColors(a.low, b.low, t);
  scene.fog.color.lerpColors(a.haze, b.haze, t); hemi.color.lerpColors(a.hemi, b.hemi, t); hemi.groundColor.lerpColors(a.ground, b.ground, t);
  sun.color.lerpColors(a.sun, b.sun, t); hemi.intensity = lerp(a.hemiI, b.hemiI, t); sun.intensity = lerp(a.sunI, b.sunI, t);
  skyU.uDay.value = smooth(0.55, 1, day); skyU.uSun.value.set(0.72, lerp(-0.3, 0.105, smooth(0.5, 1, day)), -0.7);
  starMat.opacity = 1 - smooth(0.3, 0.8, day); U.uGlow.value = lerp(1, 0.42, t); scene.fog.density = lerp(0.0088, 0.0034, high); U.uNight.value = 1 - smooth(0.6, 1, day);
}
{ // Dhaka skyline: boxes with windows, around the edge of the world
  const N = 250, geo = new T3.BoxGeometry(1, 1, 1); geo.translate(0, 0.5, 0);
  const mat = new T3.MeshLambertMaterial();
  mat.onBeforeCompile = (s) => {
    s.uniforms.uNight = U.uNight;
    s.vertexShader = 'varying vec3 vB; varying vec3 vN2; varying float vSeed;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec3 sc = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
      vB = position * sc; vN2 = normal; vSeed = fract(instanceMatrix[3].x * 0.137 + instanceMatrix[3].z * 0.371);`);
    s.fragmentShader = 'uniform float uNight; varying vec3 vB; varying vec3 vN2; varying float vSeed;\n' + s.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      vec2 w = vec2(abs(vN2.x) > 0.5 ? vB.z : vB.x, vB.y) / vec2(1.7, 2.1); vec2 id = floor(w), f = fract(w);
      float on = step(0.8, fract(sin(dot(id + vSeed * 91.0, vec2(12.99, 78.23))) * 43758.5));
      float pane = step(0.22, f.x) * step(f.x, 0.78) * step(0.3, f.y) * step(f.y, 0.75) * step(abs(vN2.y), 0.5);
      vec3 wc = mix(vec3(1.0, 0.72, 0.36), vec3(0.62, 0.78, 1.0), step(0.78, fract(vSeed * 7.0 + id.y * 0.31)));
      vec2 fw = fwidth((abs(vN2.x) > 0.5 ? vec2(vB.z, vB.y) : vB.xy) / vec2(1.7, 2.1)); float far = smoothstep(0.35, 0.8, max(fw.x, fw.y));
      totalEmissiveRadiance += wc * mix(on * pane, 0.05, far) * uNight * 0.7;`);
  };
  const mesh = new T3.InstancedMesh(geo, mat, N), m = new T3.Matrix4(), q = new T3.Quaternion(), up = new T3.Vector3(0, 1, 0), c = new T3.Color();
  for (let i = 0; i < N; i++) {
    const ring = i % 3, a = (i / N) * TAU + rnd() * 0.02, r = 95 + ring * 13 + rnd() * 7;
    const h = 5 + ring * 6 + Math.pow(rnd(), 2.2) * 30;
    q.setFromAxisAngle(up, -a + (rnd() - 0.5) * 0.2);
    m.compose(new T3.Vector3(Math.cos(a) * r, -1, Math.sin(a) * r), q, new T3.Vector3(6 + rnd() * 6, h, 6 + rnd() * 7)); mesh.setMatrixAt(i, m);
    c.set(['#333c70', '#3c3a6a', '#2c3b6b', '#474074'][i % 4]).multiplyScalar(0.8 + rnd() * 0.4); mesh.setColorAt(i, c);
  }
  mesh.frustumCulled = false; scene.add(mesh);
  const base = new T3.Mesh(new T3.CircleGeometry(300, 40), new T3.MeshLambertMaterial({ color: '#1f2750' })); base.rotation.x = -Math.PI / 2; base.position.y = -0.9; scene.add(base);
}

/* ── the CNG ───────────────────────────────────────────────────────────── */
function buildCNG() {
  const root = new T3.Group(), body = new T3.Group(); root.add(body);
  const GREEN = '#1fb866', DARK = '#12804a', ROOF = '#364052', STEEL = '#c9d2dc', YEL = '#ffcf33';
  const k = new Kit();
  const ext = (pts, width, bevel = 0.05) => {
    const s = new T3.Shape(); pts.forEach((p, i) => (i === 0 ? s.moveTo(p[0], p[1]) : p.length === 4 ? s.quadraticCurveTo(...p) : s.lineTo(p[0], p[1])));
    const g = new T3.ExtrudeGeometry(s, { depth: width - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 8 });
    g.translate(0, 0, -(width - bevel * 2) / 2); g.rotateY(-Math.PI / 2); return g;    // shape x becomes +z (forward)
  };
  const P = { mat: 'paint' };
  // lower body, open where the driver steps in
  k.add(ext([[-1.55, 0.42], [-1.62, 1.12], [0.02, 1.12], [0.1, 0.62], [0.78, 0.62], [0.92, 0.42]], 1.66), GREEN, P);
  // nose: narrow, rounded, leaning back
  k.add(ext([[0.72, 0.5], [0.8, 1.28], [0.98, 1.32], [1.42, 1.18, 1.56, 0.86], [1.6, 0.62, 1.42, 0.5]], 1.3, 0.12), GREEN, P);
  k.box(1.7, 0.09, 3.0, YEL, { at: [0, 0.5, -0.25], ...P });
  k.box(1.4, 0.1, 0.5, DARK, { at: [0, 0.42, 0.9], ...P });
  // passenger cabin: canvas hood with side openings and a grille
  for (const s of [-1, 1]) {
    k.box(0.07, 0.86, 0.5, ROOF, { at: [s * 0.79, 1.55, -1.33] });
    k.box(0.07, 0.86, 0.09, DARK, { at: [s * 0.79, 1.55, -0.02], ...P });
    k.box(0.07, 0.14, 1.2, ROOF, { at: [s * 0.79, 1.95, -0.62] });
    for (let i = 0; i < 5; i++) k.box(0.03, 0.82, 0.025, STEEL, { at: [s * 0.79, 1.5, -0.95 + i * 0.19] });
    k.box(0.03, 0.03, 1.02, STEEL, { at: [s * 0.79, 1.52, -0.55] });
    k.cyl(0.035, 0.035, 1.0, DARK, { at: [s * 0.66, 1.63, 0.98], rot: [-0.3, 0, 0], ...P });
    k.box(0.05, 0.16, 0.24, ROOF, { at: [s * 0.88, 1.5, 0.98] });          // mirrors
    k.box(0.16, 0.13, 0.12, YEL, { at: [s * 0.62, 0.94, 1.36], mat: 'glow', gain: 0.9 });
  }
  k.box(1.6, 0.86, 0.08, ROOF, { at: [0, 1.55, -1.56] });
  // roof
  k.add(ext([[-1.68, 1.9], [-1.66, 2.08, -1.4, 2.12], [0.5, 2.18], [0.92, 2.14, 0.98, 2.0], [0.9, 1.96], [-1.6, 1.88]], 1.72, 0.04), ROOF);
  k.box(1.1, 0.05, 1.5, '#2b3646', { at: [0, 2.19, -0.5], rot: [-0.03, 0, 0] });
  // seats, bar, driver: white tee, beard, glasses
  k.box(1.4, 0.3, 0.6, '#7a2230', { at: [0, 1.2, -1.15] }); k.box(1.4, 0.6, 0.14, '#7a2230', { at: [0, 1.6, -1.44] });
  k.box(0.5, 0.2, 0.42, '#7a2230', { at: [0, 0.88, 0.22] });
  k.box(0.46, 0.5, 0.28, '#f2f2f5', { at: [0, 1.22, 0.24], r: 0.1 });
  for (const s of [-1, 1]) k.box(0.12, 0.12, 0.5, '#d9a47c', { at: [s * 0.27, 1.24, 0.5], rot: [-0.12, s * -0.12, 0], r: 0.05 });
  k.box(0.27, 0.32, 0.27, '#d9a47c', { at: [0, 1.65, 0.26], r: 0.09 });
  k.box(0.29, 0.15, 0.25, '#1a1512', { at: [0, 1.56, 0.29], r: 0.05 });
  k.box(0.33, 0.15, 0.33, '#1a1512', { at: [0, 1.82, 0.23], r: 0.06 });
  k.box(0.31, 0.24, 0.12, '#1a1512', { at: [0, 1.74, 0.13], r: 0.05 });
  k.cyl(0.03, 0.03, 0.9, ROOF, { at: [0, 1.27, 0.78], rot: [0, 0, Math.PI / 2] });
  // front: windscreen, lamp, mudguard
  k.box(1.24, 0.72, 0.03, '#a9c9ff', { at: [0, 1.67, 0.95], rot: [-0.3, 0, 0], mat: 'glass' });
  k.cyl(0.2, 0.17, 0.14, STEEL, { at: [0, 0.98, 1.5], rot: [Math.PI / 2 - 0.25, 0, 0], ...P });
  k.cyl(0.155, 0.155, 0.05, '#fff1c4', { at: [0, 0.985, 1.575], rot: [Math.PI / 2 - 0.25, 0, 0], mat: 'glow', gain: 3 });
  k.add(new T3.CylinderGeometry(0.42, 0.42, 0.3, 14, 1, false, -Math.PI / 2, Math.PI), DARK, { at: [0, 0.4, 1.32], rot: [0, 0, Math.PI / 2], ...P });
  // back: lamps, bumper
  for (const s of [-1, 1]) {
    k.box(0.2, 0.14, 0.05, '#ff2a2a', { at: [s * 0.66, 0.98, -1.67], mat: 'glow', gain: 2.2 });
    k.box(0.2, 0.09, 0.05, '#ff9a2a', { at: [s * 0.66, 0.84, -1.66], mat: 'glow', gain: 1.1 });
  }
  k.box(1.5, 0.1, 0.1, STEEL, { at: [0, 0.48, -1.68], ...P });
  body.add(k.build());
  // the painted back panel every CNG has, and the plate
  const art = textPlane(1.42, 0.6, 512, (g, w, h) => {
    g.fillStyle = '#ffcf33'; g.fillRect(0, 0, w, h); g.fillStyle = '#c8202f'; g.fillRect(14, 14, w - 28, h - 28);
    g.strokeStyle = '#ffcf33'; g.lineWidth = 5; g.strokeRect(26, 26, w - 52, h - 52);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff6dc'; font(g, 800, 78); g.fillText('মায়ের দোয়া', w / 2, h / 2 + 6, w - 190);
    for (const x of [60, w - 60]) for (let i = 0; i < 8; i++) { g.save(); g.translate(x, h / 2); g.rotate(i * TAU / 8); g.fillStyle = i % 2 ? '#2fd8c3' : '#ffcf33'; g.beginPath(); g.ellipse(0, -13, 5, 10, 0, 0, TAU); g.fill(); g.restore(); }
  }, { emissive: 0.72 });
  art.position.set(0, 1.56, -1.615); art.rotation.y = Math.PI; body.add(art);
  const plate = textPlane(0.74, 0.2, 256, (g, w, h) => {
    g.fillStyle = '#f4f7f2'; g.fillRect(0, 0, w, h); g.fillStyle = '#12301f'; g.textAlign = 'center'; g.textBaseline = 'middle'; font(g, 800, 46, 'expanded'); g.fillText('YEASIN.EXE', w / 2, h / 2 + 3, w - 18);
  }, { emissive: 0.75 });
  plate.position.set(0, 0.76, -1.695); plate.rotation.y = Math.PI; body.add(plate);
  // wheels
  const wheel = (x, z) => {
    const w = new Kit();
    w.add(new T3.CylinderGeometry(0.36, 0.36, 0.24, 18), '#15171d', { rot: [0, 0, Math.PI / 2] });
    w.add(new T3.CylinderGeometry(0.2, 0.2, 0.26, 10), '#c9d2dc', { rot: [0, 0, Math.PI / 2] });
    w.box(0.27, 0.34, 0.07, '#8a94a3');
    const pivot = new T3.Group(), spin = w.build(); pivot.add(spin); pivot.position.set(x, 0.36, z); root.add(pivot); return { pivot, spin };
  };
  const wheels = [wheel(0, 1.32), wheel(-0.76, -1.0), wheel(0.76, -1.0)];
  // headlight: one real spot plus a soft cone you can see
  const spot = new T3.SpotLight('#ffe2a8', 190, 40, 0.5, 0.65, 1.5); spot.position.set(0, 1.15, 1.5); spot.target.position.set(0, -0.4, 12); body.add(spot, spot.target);
  const cone = new T3.Mesh(new T3.ConeGeometry(2.6, 9, 24, 1, true), new T3.ShaderMaterial({
    transparent: true, depthWrite: false, blending: T3.AdditiveBlending, side: T3.DoubleSide, uniforms: { uNight: U.uNight },
    vertexShader: 'varying float vY; void main(){ vY = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'uniform float uNight; varying float vY; void main(){ gl_FragColor = vec4(vec3(1.0,0.86,0.58) * pow(max(vY, 0.0), 2.6) * 0.17 * uNight, 1.0); }',
  }));
  cone.rotation.x = -Math.PI / 2 + 0.07; cone.position.set(0, 0.78, 6.05); body.add(cone);
  const s = 1.12; root.scale.set(s, s, s);
  return { root, body, wheels, spot };
}
const car = buildCNG(); scene.add(car.root);
const P = { x: 0, z: 15, y: 0, vx: 0, vz: 0, vy: 0, h: Math.PI, steer: 0, air: false, boost: 1, boosting: false, roll: 0, pitch: 0, stun: 0, speed: 0 };

/* ── loose things you can knock over ───────────────────────────────────── */
const loose = [];
const looseKinds = {
  cone: { r: 0.4, geo: () => { const k = new Kit(); k.box(0.72, 0.08, 0.72, '#22262f', { at: [0, -0.36, 0] }); k.cyl(0.07, 0.27, 0.74, '#ff6a2b', { at: [0, 0.03, 0] }); k.cyl(0.145, 0.185, 0.15, '#f6f3ea', { at: [0, 0.08, 0] }); return k; }, rest: 0.4 },
  crate: { r: 0.62, geo: () => { const k = new Kit(); k.box(1, 1, 1, '#a8763f', { r: 0.06 }); for (const a of [-0.3, 0.3]) { k.box(1.03, 0.12, 1.03, '#7d5429', { at: [0, a, 0] }); } return k; }, rest: 0.5 },
  stool: { r: 0.42, geo: () => { const k = new Kit(); k.cyl(0.32, 0.34, 0.1, '#e0463f', { at: [0, 0.24, 0] }); for (let i = 0; i < 4; i++) k.box(0.07, 0.5, 0.07, '#b8332e', { at: [Math.cos(i * TAU / 4) * 0.23, -0.04, Math.sin(i * TAU / 4) * 0.23] }); return k; }, rest: 0.29 },
};
function addLoose(kind, x, z, y = 0) {
  loose.push({ kind, x, z, y: y + looseKinds[kind].rest, vx: 0, vy: 0, vz: 0, q: new T3.Quaternion().setFromAxisAngle(new T3.Vector3(0, 1, 0), rnd() * TAU), w: new T3.Vector3(), sleep: true });
}
function buildLoose() {
  for (const [name, kind] of Object.entries(looseKinds)) {
    const list = loose.filter((o) => o.kind === name); if (!list.length) continue;
    const src = kind.geo().build().children[0];
    kind.mesh = new T3.InstancedMesh(src.geometry, src.material, list.length); kind.mesh.castShadow = kind.mesh.receiveShadow = true; kind.mesh.frustumCulled = false;
    list.forEach((o, i) => { o.i = i; }); scene.add(kind.mesh);
  }
  for (const o of loose) placeLoose(o);
}
const _m = new T3.Matrix4(), _v = new T3.Vector3(), _q = new T3.Quaternion(), _one = new T3.Vector3(1, 1, 1), _c = new T3.Color();
function placeLoose(o) { const k = looseKinds[o.kind]; k.mesh.setMatrixAt(o.i, _m.compose(_v.set(o.x, o.y, o.z), o.q, _one)); k.mesh.instanceMatrix.needsUpdate = true; }
function updateLoose(dt) {
  for (const o of loose) {
    const k = looseKinds[o.kind], dx = o.x - P.x, dz = o.z - P.z, d = Math.hypot(dx, dz);
    if (d < k.r + 1.25 && Math.abs(o.y - P.y) < 1.8 && P.speed > 1.5) {
      const nx = dx / (d || 1), nz = dz / (d || 1), push = P.speed * 0.75 + 2;
      o.vx = P.vx * 0.7 + nx * push * 0.6; o.vz = P.vz * 0.7 + nz * push * 0.6; o.vy = 2.5 + P.speed * 0.22 + rnd() * 2;
      o.w.set((rnd() - 0.5) * 16, (rnd() - 0.5) * 10, (rnd() - 0.5) * 16); if (o.sleep) sfx.knock(P.speed); o.sleep = false;
    }
    if (o.sleep) continue;
    o.vy -= 24 * dt; o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt;
    const wl = o.w.length(); if (wl > 0.01) { _q.setFromAxisAngle(_v.copy(o.w).divideScalar(wl), wl * dt); o.q.premultiply(_q); }
    const floor = rampHeight(o.x, o.z) + k.rest * 0.85;
    if (o.y < floor) { o.y = floor; o.vy = Math.abs(o.vy) > 2 ? -o.vy * 0.38 : 0; const f = Math.exp(-5 * dt * 3); o.vx *= f; o.vz *= f; o.w.multiplyScalar(f); }
    const hit = pushOut(o, k.r); if (hit) { const vn = o.vx * hit.x + o.vz * hit.z; if (vn < 0) { o.vx -= 1.5 * vn * hit.x; o.vz -= 1.5 * vn * hit.z; } }
    if (o.y <= floor + 0.01 && Math.hypot(o.vx, o.vz) < 0.15) o.sleep = true;
    placeLoose(o);
  }
}

/* ── square sparks ─────────────────────────────────────────────────────── */
const SPARKS = 220, sparks = [];
const sparkMesh = new T3.InstancedMesh(new T3.BoxGeometry(1, 1, 1), new T3.MeshBasicMaterial(), SPARKS);
sparkMesh.frustumCulled = false; for (let i = 0; i < SPARKS; i++) { sparks.push({ t: 0 }); sparkMesh.setMatrixAt(i, _m.makeScale(0, 0, 0)); sparkMesh.setColorAt(i, _c.set('#fff')); }
scene.add(sparkMesh);
let sparkAt = 0;
function spark(x, y, z, acc, n, power = 5, size = 0.22) {
  for (let k = 0; k < n; k++) {
    const s = sparks[sparkAt], a = rnd() * TAU, u = rnd();
    Object.assign(s, { x, y, z, vx: Math.cos(a) * power * u, vy: power * (0.5 + rnd() * 0.9), vz: Math.sin(a) * power * u, t: 0.5 + rnd() * 0.6, s: size * (0.6 + rnd() * 0.8), r: rnd() * 6 });
    sparkMesh.setColorAt(sparkAt, _c.copy(ACC[acc]).multiplyScalar(1.6)); sparkAt = (sparkAt + 1) % SPARKS;
  }
  sparkMesh.instanceColor.needsUpdate = true;
}
function updateSparks(dt) {
  sparks.forEach((s, i) => {
    if (s.t <= 0) return;
    s.t -= dt; s.vy -= 16 * dt; s.x += s.vx * dt; s.y = Math.max(0.12, s.y + s.vy * dt); s.z += s.vz * dt; s.r += dt * 6;
    const near = Math.hypot(s.x - camera.position.x, s.y - camera.position.y, s.z - camera.position.z), k = s.t <= 0 ? 0 : s.s * Math.min(1, s.t * 3) * clamp((near - 2.5) / 4, 0, 1);
    sparkMesh.setMatrixAt(i, _m.compose(_v.set(s.x, s.y, s.z), _q.setFromAxisAngle(_one.clone().normalize(), s.r), new T3.Vector3(k, k, k))); sparkMesh.instanceMatrix.needsUpdate = true;
  });
}

/* ══ building the place ════════════════════════════════════════════════ */
const world = new Kit();
const tick = [];                        // per-frame animations

/* entrance arch with the district's name, facing the middle of the map */
for (const k of ORDER) {
  const d = D[k], len = Math.hypot(d.x, d.z), ux = d.x / len, uz = d.z / len, r = len - RADIUS + 1, x = ux * r, z = uz * r;
  const px = -uz, pz = ux, yaw = Math.atan2(-ux, -uz), css = HEX[d.i];
  for (const s of [-1, 1]) {
    world.box(0.5, 8.6, 0.5, '#3d477c', { at: [x + px * s * 6.4, 4.3, z + pz * s * 6.4], rot: [0, yaw, 0] });
    world.box(0.9, 0.5, 0.9, '#2a3260', { at: [x + px * s * 6.4, 0.25, z + pz * s * 6.4], rot: [0, yaw, 0] });
    world.box(0.16, 6.8, 0.1, css, { at: [x + px * s * 6.4 - ux * 0.28, 4, z + pz * s * 6.4 - uz * 0.28], rot: [0, yaw, 0], mat: 'glow', gain: 1.5 });
    solidCircle(x + px * s * 6.4, z + pz * s * 6.4, 0.45);
  }
  world.box(13.6, 2.5, 0.4, '#232b58', { at: [x, 8.6, z], rot: [0, yaw, 0] });
  const sign = textPlane(13, 2.1, 1024, (g, w, h) => {
    g.fillStyle = '#151b3f'; g.fillRect(0, 0, w, h); g.textBaseline = 'middle';
    g.fillStyle = css; font(g, 800, 128, 'expanded'); g.textAlign = 'left'; g.fillText(d.text.name, 36, h / 2 + 8);
    g.fillStyle = '#f3f1ff'; font(g, 700, 104); g.textAlign = 'right'; g.fillText(d.text.bangla, w - 36, h / 2 + 6);
  }, { emissive: 1.15 });
  sign.position.set(x - ux * 0.24, 8.6, z - uz * 0.24); sign.rotation.y = yaw; scene.add(sign);
}

/* the tower in the middle */
const tower = new T3.Group(); scene.add(tower);
const towerCol = solidCircle(0, 0, 2.7);
const towerBands = [];
{
  world.cyl(4.1, 4.6, 0.36, '#39437c', { at: [0, 0.18, 0], seg: 8 }); world.cyl(2.9, 3.2, 0.5, '#465192', { at: [0, 0.55, 0], seg: 8 });
  ORDER.forEach((k, i) => {
    const g = new T3.Group(), w = 3.3 - i * 0.5, b = new Kit(); b.box(w, 2, w, '#2a3365', { r: 0.18 }); g.add(b.build());
    const n = 3, cell = (w - 0.5) / n, sq = new T3.InstancedMesh(new T3.BoxGeometry(cell * 0.78, 0.44, 0.06), new T3.MeshBasicMaterial({ color: '#3a4380' }), n * 3 * 4);
    let c = 0; for (let f = 0; f < 4; f++) for (let a = 0; a < n; a++) for (let v = 0; v < 3; v++) {
      const off = (a - 1) * cell, yaw = f * Math.PI / 2; _q.setFromAxisAngle(_v.set(0, 1, 0), yaw);
      const p = new T3.Vector3(off, (v - 1) * 0.58, w / 2 + 0.02).applyQuaternion(_q); sq.setMatrixAt(c++, _m.compose(p, _q, _one));
    }
    g.add(sq); g.position.y = 2 + i * 2.35; tower.add(g); towerBands.push({ g, sq, k });
  });
  const gem = new T3.Mesh(new T3.OctahedronGeometry(1.05), new T3.MeshBasicMaterial({ color: '#6673c4' })); gem.position.y = 12.4; tower.add(gem); towerBands.gem = gem;
  tick.push((t, dt) => { towerBands.forEach((b, i) => { b.g.rotation.y += dt * (D[b.k].done ? 0.5 : 0.06) * (i % 2 ? -1 : 1); }); gem.rotation.y += dt; gem.position.y = 12.4 + Math.sin(t * 1.4) * 0.25; });
}
const beam = (color, r, h) => {
  const m = new T3.Mesh(new T3.CylinderGeometry(r, r, h, 24, 1, true), new T3.ShaderMaterial({
    transparent: true, depthWrite: false, blending: T3.AdditiveBlending, side: T3.DoubleSide, uniforms: { c: { value: new T3.Color(color) }, k: { value: 1 } },
    vertexShader: 'varying float vY; void main(){ vY = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 c; uniform float k; varying float vY; void main(){ gl_FragColor = vec4(c * pow(max(1.0 - vY, 0.0), 1.7) * 0.55 * k, 1.0); }',
  })); m.position.y = h / 2; return m;
};
const finalBeam = beam('#fff0cf', 5.2, 60); finalBeam.visible = false; scene.add(finalBeam);
for (const k of ORDER) { D[k].beam = beam(HEX[D[k].i], 1.1, 60); D[k].beam.position.x = D[k].x; D[k].beam.position.z = D[k].z; scene.add(D[k].beam); }

/* Origin: a giant tired laptop, five keys, a tea stall */
const keycaps = [];
let laptop;
{
  const d = D.origin, lx = d.x - 14.5;
  world.box(10, 0.9, 15, '#8b93a8', { at: [lx, 0.45, 0], r: 0.3 }); world.box(4.6, 0.12, 13, '#2c3148', { at: [lx - 0.9, 0.94, 0] });
  for (let r = 0; r < 4; r++) for (let c = 0; c < 11; c++) if (hash2(r * 3 + 1, c * 7) > 0.1) world.box(0.86, 0.22, 0.92, '#596180', { at: [lx - 2.5 + r * 1.08, 1.06, -5.6 + c * 1.12], r: 0.07 });
  world.box(2.1, 0.06, 4.4, '#747c94', { at: [lx + 3.1, 0.93, 0] });
  world.box(0.6, 10.4, 15, '#8b93a8', { at: [lx - 5.9, 5.8, 0], rot: [0, 0, 0.2], r: 0.25 });
  solidBox(lx, 0, 10.4, 15.4);
  laptop = textPlane(13.6, 8.9, 1024, () => {}, { emissive: 1.25 });
  laptop.rotation.order = 'YXZ'; laptop.rotation.y = Math.PI / 2; laptop.rotation.x = -0.2; laptop.position.set(lx - 5.52, 5.9, 0); scene.add(laptop);
  laptop.show = (n, blink) => laptop.redraw((g, w, h) => {
    g.fillStyle = '#17120a'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffb52e'; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    font(g, 500, 46); g.globalAlpha = 0.65; g.fillText('$ gcc hello_world.c && ./a.out', 60, 110); g.globalAlpha = 1;
    font(g, 800, 128, 'expanded'); const full = 'Hello, World', cut = n >= 5 ? full : full.slice(0, Math.round(n * 2.4)); g.fillText(cut + (blink ? '▌' : ''), 54, 330);
    font(g, 500, 46); g.globalAlpha = 0.65; g.fillText(n >= 5 ? 'exit code 0. finally.' : `fan: struggling. keys missing: ${5 - n}`, 60, 560); g.globalAlpha = 1;
  });
  let last = ''; tick.push((t) => { const s = d.n + '|' + (Math.floor(t * 1.6) % 2); if (s !== last) { last = s; laptop.show(d.n, Math.floor(t * 1.6) % 2); } });
  [[10, -13], [-4, -15], [-3.5, 1], [-4, 15], [10, 13]].forEach(([x, z], i) => {
    const g = new T3.Group(), b = new Kit(); b.box(1.9, 1.3, 1.9, '#f3e6c8', { r: 0.28 }); b.box(2.2, 0.5, 2.2, '#c99a3c', { at: [0, -0.55, 0], r: 0.16 }); g.add(b.build());
    const face = () => textPlane(1.3, 1.3, 128, (c, w, h) => { c.clearRect(0, 0, w, h); c.fillStyle = '#3a2708'; c.textAlign = 'center'; c.textBaseline = 'middle'; font(c, 800, 108, 'expanded'); c.fillText(d.text.keys[i] || '?', w / 2, h / 2 + 8); }, { transparent: true });
    const top = face(); top.rotation.x = -Math.PI / 2; top.position.y = 0.66; g.add(top);
    for (let f = 0; f < 4; f++) { const s = face(); s.scale.setScalar(0.72); s.rotation.y = f * Math.PI / 2; s.position.set(Math.sin(s.rotation.y) * 0.96, 0.02, Math.cos(s.rotation.y) * 0.96); g.add(s); }
    g.position.set(d.x + x, 1.5, d.z + z); scene.add(g); keycaps.push({ g, x: d.x + x, z: d.z + z, got: false, ph: i });
  });
  tick.push((t, dt) => keycaps.forEach((c) => { if (!c.got) { c.g.position.y = 1.55 + Math.sin(t * 2.2 + c.ph) * 0.22; c.g.rotation.y += dt * 0.9; } }));
  // tea stall
  const sx = -36, sz = -12;
  world.box(4.4, 1.1, 1.5, '#7b4f2a', { at: [sx, 0.55, sz] }); world.box(4.7, 0.12, 1.8, '#a8763f', { at: [sx, 1.16, sz] });
  for (const a of [-1, 1]) for (const b of [-1, 1]) world.cyl(0.07, 0.07, 3.3, '#c9a868', { at: [sx + a * 2.3, 1.65, sz + b * 1.3 - 0.2], seg: 6 });
  world.box(5.6, 0.1, 3.7, '#4f7f9c', { at: [sx, 3.35, sz - 0.1], rot: [0.13, 0, 0] });
  for (let i = 0; i < 9; i++) world.box(0.06, 0.06, 3.7, '#3b6580', { at: [sx - 2.6 + i * 0.65, 3.42, sz - 0.1], rot: [0.13, 0, 0] });
  world.cyl(0.24, 0.32, 0.42, '#c9d2dc', { at: [sx - 1.2, 1.43, sz], mat: 'paint' }); world.cyl(0.04, 0.07, 0.4, '#c9d2dc', { at: [sx - 0.86, 1.5, sz], rot: [0, 0, -0.9], mat: 'paint' });
  for (let i = 0; i < 6; i++) world.cyl(0.08, 0.06, 0.16, '#c46a2c', { at: [sx + i * 0.3, 1.3, sz + (i % 2) * 0.25], mat: 'paint', seg: 8 });
  for (let i = 0; i < 7; i++) world.add(new T3.SphereGeometry(0.11, 8, 6), '#ffd58a', { at: [sx - 2.4 + i * 0.8, 3.02 - Math.sin(i / 6 * Math.PI) * 0.32, sz + 1.55], mat: 'glow', gain: 2.6 });
  solidBox(sx, sz, 4.8, 2); for (const [x, z] of [[-1.6, 2.4], [0.2, 2.8], [1.7, 2.3], [3.4, 0.6]]) addLoose('stool', sx + x, sz + z);
  const steam = []; for (let i = 0; i < 5; i++) { const m = new T3.Mesh(new T3.BoxGeometry(0.16, 0.16, 0.16), new T3.MeshBasicMaterial({ color: '#dfe6ff', transparent: true })); scene.add(m); steam.push(m); }
  tick.push((t) => steam.forEach((m, i) => { const u = (t * 0.35 + i / 5) % 1; m.position.set(sx - 0.7 + Math.sin(u * 5 + i) * 0.14, 1.75 + u * 1.5, sz); m.rotation.y = t + i; m.material.opacity = (1 - u) * 0.45; }));
}

/* Arcane: write a letter with your wheels */
let glyphTotal = 0, glyphLit = 0, reader;
{
  const d = D.arcane, ci = tileOf(d.x), cj = tileOf(d.z);
  // ব as strokes on a 23x23 grid: headline, stem, and the two sides of the triangle
  const N = 23, H = 11, strokes = [[0, 1.5, 22, 1.5], [17.5, 1.5, 17.5, 21.5], [17.5, 5.5, 4, 13], [4, 13, 17.5, 19.5]];
  const near = (x, y, [ax, ay, bx, by]) => { const dx = bx - ax, dy = by - ay, t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy), 0, 1); return Math.hypot(x - ax - dx * t, y - ay - dy * t); };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (strokes.some((s) => near(x, y, s) < 1.1)) {
    const n = (cj - H + y) * GRID + ci - H + x; glyphTile[n] = 1; paint[n * 4 + 1] = 2; paint[n * 4 + 3] = 255; glyphTotal++;
  }
  d.total = 100;
  const bx = d.x, bz = d.z - 21.5;
  world.box(17, 9.4, 0.7, '#2b2358', { at: [bx, 6.4, bz - 0.5], r: 0.2 }); for (const s of [-1, 1]) { world.box(0.7, 3, 0.7, '#3b3270', { at: [bx + s * 6, 1.2, bz - 0.6] }); solidCircle(bx + s * 6, bz - 0.6, 0.7); }
  reader = textPlane(16, 8.4, 1024, () => {}, { emissive: 1.2 }); reader.position.set(bx, 6.4, bz - 0.1); scene.add(reader);
  reader.show = () => reader.redraw((g, w, h) => {
    const p = Math.min(100, d.n); g.fillStyle = '#120d2b'; g.fillRect(0, 0, w, h); const s = 18, ox = 52, oy = 62;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const n = (cj - H + y) * GRID + ci - H + x; g.fillStyle = paint[n * 4] ? (glyphTile[n] ? '#c4adff' : '#54448f') : glyphTile[n] ? '#3b2f70' : '#1c1540'; g.beginPath(); g.roundRect(ox + x * s, oy + y * s, s - 3, s - 3, 4); g.fill(); }
    g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillStyle = '#f3f1ff'; font(g, 500, 44); g.fillText(p >= 100 ? 'That is' : p < 25 ? 'Reading' : 'Looks like', 530, 118);
    font(g, 800, 250); g.fillStyle = p >= 100 ? '#ffffff' : '#ab8dff'; g.globalAlpha = 0.25 + 0.75 * p / 100; g.fillText('ব', 530, 345); g.globalAlpha = 1;
    font(g, 700, 60, 'expanded'); g.fillStyle = '#f3f1ff'; g.fillText(`${p}% sure`, 530, 455);
  });
  reader.show();
  // a small neural net standing on each side
  for (const side of [-1, 1]) {
    const layers = [3, 4, 2], pts = layers.map((n, l) => Array.from({ length: n }, (_, i) => [d.x + side * (19.5), 1.6 + (i - (n - 1) / 2) * 1.9 + 3, d.z - 7 + l * 4]));
    pts.flat().forEach((p) => world.add(new T3.IcosahedronGeometry(0.46, 1), '#ab8dff', { at: p, mat: 'glow', gain: 1.15 }));
    for (let l = 0; l < 2; l++) for (const a of pts[l]) for (const b of pts[l + 1]) { const len = Math.hypot(b[1] - a[1], b[2] - a[2]); world.box(0.05, 0.05, len, '#6b56b8', { at: [a[0], (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], rot: [-Math.atan2(b[1] - a[1], b[2] - a[2]), 0, 0], mat: 'glow', gain: 0.8 }); }
    world.box(1.6, 0.5, 10, '#352c66', { at: [d.x + side * 19.5, 0.25, d.z - 3], r: 0.12 }); solidBox(d.x + side * 19.5, d.z - 3, 1.6, 10);
  }
}
let glyphPing = 0;
function onGlyph() {
  glyphLit++; const d = D.arcane; if (d.done) return;
  const p = Math.min(100, Math.round(glyphLit / glyphTotal / 0.9 * 100));          // 90% of the strokes is enough to be read
  const was = d.n; d.n = p; glyphPing = 1;
  [8, 45, 80].forEach((m, i) => { if (was < m && p >= m) say(d.text.lines[i]); });
  if (p >= 100) finish('arcane');
}

/* Shadow: server racks and six bugs */
const bugs = [];
{
  const d = D.shadow; d.total = 6;
  const rack = (x, z, h) => {
    world.box(1.9, h, 2.6, '#33203a', { at: [x, h / 2, z], r: 0.1 }); solidBox(x, z, 1.9, 2.6);
    for (let y = 0.6; y < h - 0.4; y += 0.55) for (const s of [-1, 1]) {
      world.box(0.05, 0.38, 2.2, '#1d1226', { at: [x + s * 0.94, y, z] });
      for (let i = 0; i < 3; i++) if (hash2(x + i * 3, y * 9 + z) > 0.4) world.box(0.05, 0.09, 0.16, hash2(y, x + i) > 0.75 ? '#ffd23f' : '#ff5a5e', { at: [x + s * 0.98, y + 0.05, z - 0.8 + i * 0.32], mat: 'glow', gain: 1.8 });
    }
  };
  for (const [x, z, h] of [[-9, -9, 4], [-9, 9, 4.6], [-1, -12, 5.2], [0, -4.4, 3.4], [0, 4.4, 4.2], [-1, 12, 3.6], [8.5, -8.5, 4.6], [9.5, 0, 5.8], [8.5, 8.5, 4]]) rack(d.x + x, d.z + z, h);
  // the wall at the back
  for (let i = 0; i < 11; i++) { const a = -1.05 + i * 0.21, x = d.x + Math.cos(a) * 20.5, z = d.z + Math.sin(a) * 20.5, h = 4.5 + hash2(i, 4) * 4; world.box(1.4, h, 4.1, i % 2 ? '#48264a' : '#3a2040', { at: [x, h / 2, z], rot: [0, -a, 0] }); world.box(0.1, 0.14, 3.7, '#ff5a5e', { at: [x - Math.cos(a) * 0.75, h - 0.6, z - Math.sin(a) * 0.75], rot: [0, -a, 0], mat: 'glow', gain: 1.6 }); solidCircle(x, z, 2.1); }
  for (const [x, z] of [[-14, -13], [-14, 13], [4, -15], [14, 5], [4.5, 0], [-5, 0]]) {
    const g = new T3.Group(), b = new Kit();
    b.add(new T3.IcosahedronGeometry(1, 2), '#d5283a', { at: [0, 0.95, -0.15], scale: [0.95, 0.72, 1.2], mat: 'paint' }); b.box(0.06, 0.1, 2.1, '#4a0d1c', { at: [0, 1.63, -0.15] });
    b.add(new T3.IcosahedronGeometry(0.52, 1), '#2a0f1f', { at: [0, 0.85, 1.05] });
    for (const s of [-1, 1]) {
      b.add(new T3.SphereGeometry(0.16, 8, 6), '#ffe9a0', { at: [s * 0.25, 1.03, 1.46], mat: 'glow', gain: 1.25 });
      for (const [dx, dz] of [[0.45, 0.35], [0.5, -0.45], [0.35, -1]]) b.add(new T3.CylinderGeometry(0.17, 0.17, 0.05, 8), '#4a0d1c', { at: [s * dx, 1.52 - dx * 0.35 - Math.abs(dz) * 0.12, dz], rot: [0, 0, -s * 0.55] });
      b.cyl(0.03, 0.03, 0.7, '#2a0f1f', { at: [s * 0.26, 1.42, 1.35], rot: [0.5, 0, -s * 0.5], seg: 5 });
    }
    g.add(b.build());
    const legs = []; for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const l = new Kit(); l.box(0.95, 0.09, 0.12, '#2a0f1f', { at: [s * 0.45, -0.12, 0], rot: [0, 0, -s * 0.55] }); const m = l.build(); m.position.set(s * 0.65, 0.72, 0.55 - i * 0.65); g.add(m); legs.push(m); }
    g.scale.setScalar(1.15); scene.add(g); bugs.push({ g, legs, x: d.x + x, z: d.z + z, hx: d.x + x, hz: d.z + z, h: rnd() * TAU, dead: 0, cool: 0, ph: rnd() * 9, turn: 0 });
  }
}

/* Forge: a loop of gates, two of them in the air */
const gates = [];
{
  const d = D.forge, R = 16.5, list = d.text.projects.slice(0, 8); d.total = list.length;
  list.forEach(([name], i) => {
    const a = -Math.PI / 2 + 0.62 + i * (TAU - 0.55) / list.length, x = d.x + Math.cos(a) * R, z = d.z + Math.sin(a) * R, tx = -Math.sin(a), tz = Math.cos(a), yaw = Math.atan2(tx, tz);
    const high = i % 2 === 1, y = high ? 2.6 : 0, w = 6.6, h = 4.4, g = new T3.Group(), b = new Kit();
    for (const s of [-1, 1]) { b.box(0.45, h + y, 0.6, '#2f5d63', { at: [s * w / 2, (h + y) / 2, 0] }); const r = new T3.Vector3(s * w / 2, 0, 0).applyAxisAngle(new T3.Vector3(0, 1, 0), yaw); solidCircle(x + r.x, z + r.z, 0.42); }
    b.box(w + 0.45, 1.5, 0.6, '#1d3d47', { at: [0, y + h + 0.6, 0] }); if (high) b.box(w, 0.14, 0.3, '#2f5d63', { at: [0, y - 0.1, 0] });
    g.add(b.build());
    const glowMat = new T3.MeshBasicMaterial({ color: new T3.Color('#2fd8c3').multiplyScalar(1.5) }), frame = new T3.Group();
    for (const s of [-1, 1]) { const m = new T3.Mesh(new T3.BoxGeometry(0.14, h - 0.3, 0.7), glowMat); m.position.set(s * (w / 2 - 0.28), y + h / 2, 0); frame.add(m); }
    const m = new T3.Mesh(new T3.BoxGeometry(w - 0.6, 0.14, 0.7), glowMat); m.position.set(0, y + h - 0.25, 0); frame.add(m); g.add(frame);
    for (const s of [0, 1]) { const t = textPlane(w, 1.3, 768, (c, cw, ch) => { c.fillStyle = '#0d2229'; c.fillRect(0, 0, cw, ch); c.fillStyle = '#c9fff6'; c.textAlign = 'center'; c.textBaseline = 'middle'; font(c, 800, 92, 'semi-expanded'); c.fillText(name, cw / 2, ch / 2 + 6, cw - 50); }, { emissive: 1.1 }); t.position.set(0, y + h + 0.62, s ? 0.32 : -0.32); t.rotation.y = s ? 0 : Math.PI; g.add(t); }
    g.position.set(x, 0, z); g.rotation.y = yaw; scene.add(g);
    gates.push({ i, g, x, z, tx, tz, y, w, glowMat, got: false });
    if (high) {
      const len = 5.6, wid = 6.4, rh = 1.9, rx = x - tx * 6.6, rz = z - tz * 6.6; ramps.push({ x: rx, z: rz, dx: tx, dz: tz, len, wid, h: rh });
      const s = new T3.Shape(); s.moveTo(-len / 2, 0); s.lineTo(len / 2, 0); s.lineTo(len / 2, rh); s.closePath();
      const rg = new T3.ExtrudeGeometry(s, { depth: wid, bevelEnabled: false }); rg.translate(0, 0, -wid / 2); rg.rotateY(-Math.PI / 2);
      world.add(rg, '#3f7f83', { at: [rx, 0.02, rz], rot: [0, yaw, 0] });
      const tilt = Math.atan2(rh, len); for (let c = 0; c < 3; c++) for (const s2 of [-1, 1]) { const u = -1.7 + c * 1.6, hh = (u / len + 0.5) * rh + 0.07, v = s2 * 0.62; _v.set(v, hh, u).applyAxisAngle(new T3.Vector3(0, 1, 0), yaw); world.box(1.5, 0.05, 0.36, '#d8fff8', { at: [rx + _v.x, _v.y, rz + _v.z], rot: [0, 0, 0], mat: 'glow', gain: 0.9, scale: [1, 1, 1] }); const g0 = world.parts.glow.pop(); g0.translate(-(rx + _v.x), -_v.y, -(rz + _v.z)); g0.rotateY(-s2 * 0.5); g0.rotateX(-tilt); g0.rotateY(yaw); g0.translate(rx + _v.x, _v.y, rz + _v.z); world.parts.glow.push(g0); }
    }
  });
  // containers in the middle and a crane
  const cont = (x, y, z, rot, col) => { world.box(5.4, 2.2, 2.3, col, { at: [d.x + x, y + 1.1, d.z + z], rot: [0, rot, 0] }); for (let i = 0; i < 8; i++) { _v.set(-2.35 + i * 0.67, 0, 0).applyAxisAngle(new T3.Vector3(0, 1, 0), rot); world.box(0.14, 1.9, 2.38, '#143038', { at: [d.x + x + _v.x, y + 1.1, d.z + z + _v.z], rot: [0, rot, 0] }); } };
  cont(0, 0, -1.6, 0, '#e2563c'); cont(0.4, 0, 1.5, 0, '#2f9fb8'); cont(-0.3, 2.2, 0, 0.35, '#ffcf33'); solidBox(d.x + 0.2, d.z, 6.2, 5.6);
  world.box(0.8, 15, 0.8, '#ffb52e', { at: [d.x + 5, 7.5, d.z + 4.4] }); world.box(17, 0.7, 0.7, '#ffb52e', { at: [d.x - 0.5, 14.6, d.z + 4.4] }); world.box(2, 1.4, 1.6, '#8a94a3', { at: [d.x + 7.3, 13.9, d.z + 4.4] }); world.box(0.06, 7, 0.06, '#dfe6ff', { at: [d.x - 6, 11, d.z + 4.4] }); world.box(1.6, 1.6, 1.6, '#2fd8c3', { at: [d.x - 6, 6.9, d.z + 4.4], r: 0.12 }); solidCircle(d.x + 5, d.z + 4.4, 0.9);
}

/* trees, lamps, cones, crates */
{
  const clear = (x, z, m) => !onRoad(x, z) && Math.hypot(x, z) < EDGE - 4 && !ORDER.some((k) => Math.hypot(x - D[k].x, z - D[k].z) < RADIUS + m) && !boxes.some((b) => x > b.x0 - 3 && x < b.x1 + 3 && z > b.z0 - 3 && z < b.z1 + 4);
  const spots = [];
  for (let n = 0; n < 900 && spots.length < 74; n++) {
    const a = rnd() * TAU, r = 17 + Math.sqrt(rnd()) * 64, x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (clear(x, z, 1.5) && Math.abs(x) > 7.5 && Math.abs(z) > 7.5 && !spots.some((s) => Math.hypot(s[0] - x, s[1] - z) < 4.5)) spots.push([x, z]);
  }
  for (const [x, z] of spots) {
    const s = 0.8 + rnd() * 0.75, h = 1.5 * s, g = ['#2c7a63', '#25695f', '#3a8a62', '#2f7d74'][Math.floor(rnd() * 4)];
    world.cyl(0.14 * s, 0.22 * s, h, '#5a4055', { at: [x, h / 2, z], seg: 6 });
    world.add(new T3.IcosahedronGeometry(1.25 * s, 1), g, { at: [x, h + 0.85 * s, z], rot: [rnd(), rnd() * 6, 0], scale: [1, 0.92, 1] });
    world.add(new T3.IcosahedronGeometry(0.85 * s, 1), g, { at: [x + 0.6 * s, h + 1.55 * s, z + 0.25 * s], rot: [rnd(), rnd() * 6, 0] });
    solidCircle(x, z, 0.4 * s);
  }
  for (const [ux, uz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (const r of [15, 23]) for (const s of [-1, 1]) {
    const x = ux * r - uz * s * 6.3, z = uz * r + ux * s * 6.3, ix = uz * s, iz = -ux * s;
    world.cyl(0.07, 0.11, 4.6, '#55608f', { at: [x, 2.3, z], seg: 6 }); world.box(ix ? 1.3 : 0.1, 0.1, iz ? 1.3 : 0.1, '#55608f', { at: [x + ix * 0.6, 4.6, z + iz * 0.6] });
    world.box(ix ? 0.8 : 0.3, 0.12, iz ? 0.8 : 0.3, '#ffdf9e', { at: [x + ix * 1.1, 4.5, z + iz * 1.1], mat: 'glow', gain: 2.6 }); solidCircle(x, z, 0.2);
  }
  for (const [x, z] of [[3.6, 27], [2.1, 27.6], [0.6, 27.2], [-0.9, 27.7], [-2.5, 27], [27, 3], [27.5, 1.2], [27, -0.8], [27.6, -2.6], [-26, 3.2], [-26.6, -3.4], [3.4, -26], [-3.6, -26.4], [9, 9], [-9, 9], [9, -9], [-9, -9]]) addLoose('cone', x, z);
  for (const [x, z, y] of [[13, 17, 0], [14.2, 17.2, 0], [13.6, 17.1, 1], [-17, 13, 0], [-17.1, 14.2, 0], [-17, 13.6, 1], [18, -14, 0], [-14, -19, 0], [-13, -18.5, 0], [64, 14, 0], [46, 15.2, 0], [-5, 64, 0], [5.5, 46, 0], [6.3, 47, 0], [-60, 16, 0], [40, -7, 0]]) addLoose('crate', x, z, y);
}
scene.add(world.build()); buildLoose();

/* ── sound: all of it is made here, no files ───────────────────────────── */
const sfx = (() => {
  let ac, out, eng, engGain, lfo, on = true, noteAt = 0, step = 0;
  const scale = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21];
  const tone = (f, t0, len, type, vol, to) => {
    if (!ac || !on) return; const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + t0; o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + len);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + len); o.connect(g).connect(out); o.start(t); o.stop(t + len + 0.05);
  };
  const noise = (len, vol, freq) => {
    if (!ac || !on) return; const n = ac.sampleRate * len, b = ac.createBuffer(1, n, ac.sampleRate), a = b.getChannelData(0); for (let i = 0; i < n; i++) a[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 2;
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = b; f.type = 'bandpass'; f.frequency.value = freq; g.gain.value = vol; s.connect(f).connect(g).connect(out); s.start();
  };
  return {
    start() {
      if (ac) return; try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
      out = ac.createDynamicsCompressor(); const master = ac.createGain(); master.gain.value = 0.5; out.connect(master).connect(ac.destination);
      eng = ac.createOscillator(); eng.type = 'sawtooth'; eng.frequency.value = 42; const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 260; engGain = ac.createGain(); engGain.gain.value = 0;
      const am = ac.createGain(); am.gain.value = 0.6; lfo = ac.createOscillator(); lfo.type = 'square'; lfo.frequency.value = 11; const lg = ac.createGain(); lg.gain.value = 0.35; lfo.connect(lg).connect(am.gain); eng.connect(f).connect(am).connect(engGain).connect(out); eng.start(); lfo.start();
    },
    engine(speed, playing) { if (!ac) return; const t = ac.currentTime; engGain.gain.setTargetAtTime(on && playing ? 0.1 + speed * 0.004 : 0, t, 0.1); eng.frequency.setTargetAtTime(38 + speed * 2.6, t, 0.08); lfo.frequency.setTargetAtTime(9 + speed * 0.9, t, 0.08); },
    note(district) { if (!ac || ac.currentTime - noteAt < 0.07) return; step = ac.currentTime - noteAt > 0.6 ? 0 : (step + 1 + Math.floor(Math.random() * 2)) % scale.length; noteAt = ac.currentTime; tone(261.6 * 2 ** ((scale[step] + [0, -2, 3, -5, 5][district]) / 12), 0, 0.35, 'triangle', 0.085); },
    pick() { [0, 4, 7, 12].forEach((n, i) => tone(523 * 2 ** (n / 12), i * 0.06, 0.4, 'triangle', 0.16)); },
    done() { [0, 4, 7, 11, 14].forEach((n, i) => { tone(261.6 * 2 ** (n / 12), i * 0.09, 1.3, 'triangle', 0.14); tone(130.8 * 2 ** (n / 12), i * 0.09, 1.5, 'sine', 0.12); }); },
    boost() { noise(0.45, 0.35, 900); tone(90, 0, 0.35, 'sawtooth', 0.06, 210); }, squash() { noise(0.25, 0.7, 420); tone(300, 0, 0.22, 'square', 0.09, 60); },
    knock(s) { noise(0.12, Math.min(0.6, 0.15 + s * 0.02), 700); }, hit(s) { noise(0.18, Math.min(0.7, s * 0.04), 220); }, land() { noise(0.16, 0.4, 160); },
    toggle() { on = !on; $('sound').textContent = (on ? 'Sound on' : 'Sound off') + (isTouch ? '' : ' (M)'); return on; },
    pause(p) { if (ac) p ? ac.suspend() : ac.resume(); },
  };
})();

/* ── display ───────────────────────────────────────────────────────────── */
let mode = 'start';                     // start | play | card | sunrise | end | free
let here = null, sayT = 0, sayQueue = [], playT = 0, now = 0, cardK = null;
const root = document.documentElement;
$('cores').append(...ORDER.map((k) => { const s = document.createElement('div'); s.className = 'sq'; s.style.setProperty('--accent', D[k].css); D[k].pip = s; return s; }));
for (let i = 0; i < 10; i++) { const s = document.createElement('div'); s.className = 'sq'; $('boost').append(s); }
const boostSq = [...$('boost').querySelectorAll('.sq')];
function say(text) { if (!text) return; sayQueue.push(text); if (sayT <= 0) nextLine(); else sayT = Math.min(sayT, 1.6); }
function nextLine() { const t = sayQueue.shift(); if (!t) { $('say').classList.remove('on'); return; } $('say').textContent = t; $('say').classList.add('on'); sayT = 2.6 + t.length * 0.052; }
const doneCount = () => ORDER.filter((k) => D[k].done).length;
let goalSig = '';
function showGoal() {
  const d = here && D[here], left = 4 - doneCount();
  const sig = [here, d && d.n, d && d.done, left, mode].join(); if (sig === goalSig) return; goalSig = sig;
  const steps = $('steps'); root.style.setProperty('--accent', d ? d.css : 'var(--taxi)');
  if (mode === 'free') { $('goalText').textContent = 'The map is yours. Light the rest of it.'; steps.replaceChildren(); return; }
  if (!left) { $('goalText').textContent = C.beacon.task; steps.replaceChildren(); return; }
  if (d && !d.done) {
    $('goalText').textContent = d.text.task; const b = document.createElement('b');
    if (here === 'arcane') { const bar = document.createElement('div'); bar.id = 'bar'; bar.innerHTML = `<i style="width:${d.n}%"></i>`; b.textContent = d.n + '%'; steps.replaceChildren(bar, b); }
    else { b.textContent = `${d.n} of ${d.total}`; steps.replaceChildren(...Array.from({ length: d.total }, (_, i) => { const s = document.createElement('div'); s.className = 'sq' + (i < d.n ? ' lit' : ''); return s; }), b); }
  } else { $('goalText').textContent = d ? `${d.text.name} is awake. ${left === 1 ? 'One district' : left + ' districts'} to go.` : left === 4 ? 'Follow a beam of light to a district' : `${left === 1 ? 'One district' : left + ' districts'} still dark`; steps.replaceChildren(); }
}
const mini = $('mini').getContext('2d'), miniImg = mini.createImageData(GRID, GRID);
const HEXRGB = HEX.map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));
let miniT = 0;
function drawMini() {
  const a = miniImg.data;
  for (let n = 0; n < GRID * GRID; n++) {
    const o = n * 4; if (!isTile[n]) { a[o + 3] = 0; continue; }
    const lv = paint[o] / 255, c = HEXRGB[paint[o] ? paint[o + 1] : 0]; a[o] = lerp(38, c[0], lv); a[o + 1] = lerp(47, c[1], lv); a[o + 2] = lerp(92, c[2], lv); a[o + 3] = 235;
  }
  mini.putImageData(miniImg, 0, 0);
  const dot = (x, z, c, s) => { mini.fillStyle = c; mini.fillRect(Math.round(x / TILE + GRID / 2 - s / 2), Math.round(z / TILE + GRID / 2 - s / 2), s, s); };
  for (const k of ORDER) if (!D[k].done) { dot(D[k].x, D[k].z, '#0c1230', 9); dot(D[k].x, D[k].z, HEX[D[k].i], 7); }
  if (doneCount() === 4 && mode === 'play') dot(0, 0, '#fff', 7);
  dot(P.x, P.z, '#0c1230', 7); dot(P.x, P.z, '#ffffff', 5);
  $('lit').textContent = `${litCount.toLocaleString('en-US')} squares lit`;
}
const clockText = () => { const m = 180 + Math.round(day * 161); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')} am`; };

/* ── progress ──────────────────────────────────────────────────────────── */
let slow = 0;
function finish(k) {
  const d = D[k]; if (d.done) return; d.done = true; d.pip.classList.add('lit'); sfx.done();
  dayGoal = doneCount() * 0.15; ripple(d.x, d.z, RADIUS, d.i);
  const band = towerBands[ORDER.indexOf(k)]; band.sq.material.color.copy(ACC[d.i]).multiplyScalar(1.7);
  cardK = k; slow = 1.5;                                                          // let the moment land, then open the card
  if (doneCount() === 4) { finalBeam.visible = true; towerCol.r = 0.01; towerBands.gem.material.color.set('#fff0cf').multiplyScalar(2.2); }
}
function openCard(k) {
  mode = 'card'; const c = D[k].text.card; $('card').style.setProperty('--accent', D[k].css); $('cHead').textContent = c.heading; $('cText').textContent = c.text; linkRow($('cLinks'), c.links);
  const ul = $('cList'), pr = D[k].text.projects; ul.hidden = !pr;
  if (pr) ul.replaceChildren(...pr.map(([n, what, url]) => { const li = document.createElement('li'), a = document.createElement('a'), b = document.createElement('b'), s = document.createElement('span'); a.href = url; a.target = '_blank'; a.rel = 'noopener'; b.textContent = n; s.textContent = what; a.append(b, s); li.append(a); return li; }));
  sayQueue = []; sayT = 0; $('say').classList.remove('on'); $('hud').classList.remove('on'); $('touch').hidden = true; $('card').hidden = false; $('card').scrollTop = 0; $('cGo').focus({ preventScroll: true });
}
function closeCard() {
  $('card').hidden = true; mode = 'play'; $('hud').classList.add('on'); $('touch').hidden = !isTouch; clearKeys(); goalSig = '';
  if (doneCount() === 4) say(C.beacon.line);
}
const ripples = [];
function ripple(x, z, max, acc, speed = 26) { ripples.push({ x, z, r: 0, max, acc, speed }); }
function updateRipples(dt) {
  for (let n = ripples.length - 1; n >= 0; n--) {
    const w = ripples[n], r0 = w.r; w.r += w.speed * dt;
    for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) {
      const px = posOf(i), pz = posOf(j), d = Math.hypot(px - w.x, pz - w.z); if (d < r0 || d >= w.r || d > w.max) continue;
      const k = districtAt(px, pz), t = j * GRID + i; if (!setTile(i, j, w.acc ?? (k ? D[k].i : 0), true) && isTile[t]) { bump[t] = Math.max(bump[t], 0.4); awake.push(t); }
    }
    if (w.r > w.max) ripples.splice(n, 1);
  }
}
let sunriseT = 0, finalLit = 0;
function sunrise() {
  mode = 'sunrise'; sunriseT = 0; finalLit = handLit; dayGoal = 1; sayQueue = []; sayT = 0; $('say').classList.remove('on'); $('hud').classList.remove('on'); $('touch').hidden = true;
  sfx.done(); ripple(0, 0, EDGE + 2, null, 17);
}
function openEnd() {
  mode = 'end'; $('eHead').textContent = C.ending.heading; $('eText').textContent = C.ending.text; linkRow($('eLinks'), C.ending.links);
  const m = Math.floor(playT / 60), s = Math.round(playT % 60); $('score').textContent = `You lit ${finalLit.toLocaleString('en-US')} squares in ${m ? m + ' min ' : ''}${s} s.`;
  $('end').hidden = false; $('eGo').focus({ preventScroll: true });
}

/* ── input ─────────────────────────────────────────────────────────────── */
const keys = {}, clearKeys = () => { for (const k in keys) keys[k] = false; stick.on = false; stick.x = stick.y = 0; };
const MAP = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Space: 'boost', ShiftLeft: 'boost', ShiftRight: 'boost' };
const driving = () => mode === 'play' || mode === 'free';
addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.repeat && (mode === 'card' || mode === 'end')) { e.preventDefault(); return; }   // still holding boost when a card opens must not press its button
  if (mode === 'start' && e.code === 'Enter' && !$('play').disabled) { e.preventDefault(); begin(); return; }
  if (e.code === 'KeyM' && !e.repeat) sfx.toggle();
  if (e.code === 'Escape' && mode === 'card') closeCard();
  if (!driving()) return;
  if (MAP[e.code]) { keys[MAP[e.code]] = true; e.preventDefault(); }
  if (e.code === 'KeyR') reset();
});
addEventListener('keyup', (e) => { if (!MAP[e.code]) return; if (e.code === 'Space' && keys.boost && !driving()) e.preventDefault(); keys[MAP[e.code]] = false; });
addEventListener('blur', () => clearKeys());
document.addEventListener('visibilitychange', () => sfx.pause(document.hidden));
const stick = { on: false, x: 0, y: 0, id: null };
{
  const zone = $('stickZone'), st = $('stick'), kn = $('knob'); let cx = 0, cy = 0;
  const move = (e) => { let dx = (e.clientX - cx) / 50, dy = (e.clientY - cy) / 50; const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; } stick.x = dx; stick.y = dy; kn.style.transform = `translate(${dx * 38}px,${dy * 38}px)`; };
  zone.addEventListener('pointerdown', (e) => { e.preventDefault(); stick.id = e.pointerId; stick.on = true; zone.setPointerCapture(e.pointerId); const r = zone.getBoundingClientRect(); cx = clamp(e.clientX, r.left + 66, r.right - 40); cy = clamp(e.clientY, r.top + 60, r.bottom - 66); st.style.left = cx - r.left - 62 + 'px'; st.style.top = cy - r.top - 62 + 'px'; st.style.bottom = 'auto'; move(e); });
  zone.addEventListener('pointermove', (e) => { if (stick.on && e.pointerId === stick.id) move(e); });
  const end = (e) => { if (e.pointerId !== stick.id) return; stick.on = false; stick.x = stick.y = 0; kn.style.transform = ''; }; zone.addEventListener('pointerup', end); zone.addEventListener('pointercancel', end);
  const go = $('go'); go.addEventListener('pointerdown', (e) => { e.preventDefault(); keys.boost = true; }); for (const n of ['pointerup', 'pointercancel', 'pointerleave']) go.addEventListener(n, () => { keys.boost = false; });
}
$('play').addEventListener('click', () => begin()); $('cGo').addEventListener('click', closeCard); $('sound').addEventListener('click', (e) => { sfx.toggle(); e.currentTarget.blur(); });
$('eGo').addEventListener('click', () => { $('end').hidden = true; mode = 'free'; here = null; towerCol.r = 2.7; goalSig = ''; finalBeam.visible = false; clearKeys(); $('hud').classList.add('on'); $('touch').hidden = !isTouch; });
$('eAgain').addEventListener('click', () => location.reload());
function begin() {
  if (mode !== 'start') return; sfx.start(); mode = 'play'; $('start').hidden = true; $('hud').classList.add('on'); $('touch').hidden = !isTouch; document.body.classList.toggle('touch', isTouch); if (isTouch) $('sound').textContent = 'Sound on'; $('cv').focus({ preventScroll: true });
}
function reset() { const d = here && D[here]; if (d) { const l = Math.hypot(d.x, d.z), r = l - RADIUS - 3; P.x = d.x / l * r; P.z = d.z / l * r; P.h = Math.atan2(d.x, d.z); } else { P.x = 0; P.z = 15; P.h = Math.PI; } P.y = 0.6; P.vx = P.vz = P.vy = 0; }

/* ── driving ───────────────────────────────────────────────────────────── */
const camPos = new T3.Vector3(), camAt = new T3.Vector3(); let camYaw = Math.PI, shake = 0, trail = 0;
function drive(dt) {
  let gas = (keys.up ? 1 : 0) - (keys.down ? 1 : 0), turn = (keys.left ? 1 : 0) - (keys.right ? 1 : 0);
  if (stick.on) {
    const mag = Math.min(1, Math.hypot(stick.x, stick.y));
    if (mag > 0.18) { const want = camYaw - Math.atan2(stick.x, -stick.y), diff = wrapAngle(want - P.h); if (Math.abs(diff) > 2.5 && P.speed < 7) { gas = -mag; turn = 0; } else { gas = mag; turn = clamp(diff * 1.9, -1, 1); } }
  }
  const fx = Math.sin(P.h), fz = Math.cos(P.h); let vf = P.vx * fx + P.vz * fz, vs = P.vx * fz - P.vz * fx;
  if (P.stun > 0) { P.stun -= dt; gas = 0; }
  const wasBoost = P.boosting; P.boosting = !!keys.boost && P.boost > 0.02 && !P.stun && (wasBoost || P.boost > 0.15) && vf > -1;
  if (P.boosting) { P.boost = Math.max(0, P.boost - dt * 0.34); if (!wasBoost) { sfx.boost(); shake = Math.max(shake, 0.12); } } else P.boost = Math.min(1, P.boost + dt * 0.22);
  const top = P.boosting ? 31 : 19.5;
  P.steer = lerp(P.steer, turn, ease(9, dt));
  if (!P.air) {
    if (P.boosting) vf += (top - vf) * ease(2.6, dt);
    else if (gas > 0) vf += (vf < 0 ? 38 : 21 * (1 - vf / top)) * gas * dt * (vf > top ? 0.4 : 1);
    else if (gas < 0) vf += vf > 0.5 ? -36 * dt : Math.max(-14 * dt, -7.5 - vf);
    else vf -= vf * ease(0.9, dt);
    if (vf > top) vf = lerp(vf, top, ease(1.6, dt));
    vs *= Math.exp(-(P.boosting ? 3.4 : 5.2) * dt);
    P.h += P.steer * clamp(vf / 6.5, -1, 1) * (2.7 - Math.abs(vf) * 0.035) * dt;
  } else P.h += P.steer * 0.9 * dt;
  const nx = Math.sin(P.h), nz = Math.cos(P.h), keep = P.air ? 0 : 1;             // tyres pull the speed round to the new heading
  if (keep) { P.vx = nx * vf + fz * vs; P.vz = nz * vf - fx * vs; }
  const ox = P.x, oz = P.z; P.x += P.vx * dt; P.z += P.vz * dt;
  let g = rampHeight(P.x, P.z);
  if (g - P.y > 0.75) {                                                          // the side or the tall end of a ramp: slide along it
    for (const r of ramps) {
      const dx = ox - r.x, dz = oz - r.z, u = dx * r.dx + dz * r.dz, v = dx * r.dz - dz * r.dx;
      if (Math.abs(u) > r.len / 2 + 2 || Math.abs(v) > r.wid / 2 + 2) continue;
      const side = Math.abs(v) >= r.wid / 2 - 0.05, sx = side ? r.dz * Math.sign(v) : r.dx, sz = side ? -r.dx * Math.sign(v) : r.dz, vn = P.vx * sx + P.vz * sz;
      if (vn < 0) { if (vn < -5) sfx.hit(-vn); P.vx -= 1.3 * vn * sx; P.vz -= 1.3 * vn * sz; }
    }
    P.x = ox + P.vx * dt; P.z = oz + P.vz * dt; g = rampHeight(P.x, P.z); if (g - P.y > 0.75) { P.x = ox; P.z = oz; g = rampHeight(ox, oz); }
  }
  const hit = pushOut(P, 1.15, (h) => { const vn = P.vx * h.x + P.vz * h.z; if (vn >= 0) return; P.vx -= 1.35 * vn * h.x; P.vz -= 1.35 * vn * h.z; if (vn < -5) { sfx.hit(-vn); shake = Math.min(0.5, -vn * 0.02); } });
  if (hit) {                                                                      // wedged between two things: the speed is whatever we really moved
    const real = Math.hypot(P.x - ox, P.z - oz) / dt, sp = Math.hypot(P.vx, P.vz); if (real < sp * 0.4) { const f = Math.max(0.1, real / sp); P.vx *= f; P.vz *= f; }
  }
  // up and down
  const climb = (g - (P.gy ?? 0)) / dt; P.gy = g;
  if (P.air) { P.vy -= 23 * dt; P.y += P.vy * dt; if (P.y <= g) { P.y = g; P.air = false; if (P.vy < -5) { sfx.land(); shake = 0.22; spark(P.x, 0.2, P.z, here ? D[here].i : 0, 14, 5); } P.vy = 0; } }
  else if (P.y - g > 0.3) { P.air = true; P.vy = clamp(P.lastClimb || 0, 0, 9) * 0.95 + 1.2; }
  else { P.y = g; if (climb > 0.2) P.lastClimb = climb; else P.lastClimb = (P.lastClimb || 0) * 0.9; }
  P.speed = Math.hypot(P.vx, P.vz);
  // light the squares
  if (!P.air || P.y < 1) {
    const steps = Math.max(1, Math.ceil(P.speed * dt / 1)); let fresh = 0;
    for (let i = 1; i <= steps; i++) fresh += brush(lerp(ox, P.x, i / steps), lerp(oz, P.z, i / steps), P.boosting ? 2.4 : 1.7);
    if (fresh) { const k = districtAt(P.x, P.z); sfx.note(k ? D[k].i : 0); if ((trail += fresh) > 5) { trail = 0; spark(P.x - nx * 1.5, 0.25, P.z - nz * 1.5, k ? D[k].i : 0, P.boosting ? 3 : 1, 3.4, 0.17); } }
  }
}
function poseCar(dt) {
  const r = car.root; r.position.set(P.x, P.y, P.z); r.rotation.set(0, P.h, 0);
  const sp = clamp(P.speed / 20, 0, 1.5), g1 = rampHeight(P.x + Math.sin(P.h), P.z + Math.cos(P.h)), g0 = rampHeight(P.x - Math.sin(P.h), P.z - Math.cos(P.h));
  const slope = P.air ? clamp(P.vy * 0.035, -0.3, 0.35) : Math.atan2(g1 - g0, 2);
  P.pitch = lerp(P.pitch, -slope - (P.boosting ? 0.06 : 0), ease(9, dt)); P.roll = lerp(P.roll, P.steer * sp * 0.11, ease(7, dt));
  car.body.rotation.set(P.pitch, 0, P.roll); car.body.position.y = (P.speed < 1 && mode !== 'start' ? Math.sin(now * 38) * 0.006 : Math.sin(now * 23) * 0.012 * sp);
  const vf = P.vx * Math.sin(P.h) + P.vz * Math.cos(P.h); car.wheels.forEach((w, i) => { w.spin.rotation.x += vf / 0.4 * dt; if (!i) w.pivot.rotation.y = P.steer * 0.45; });
  car.spot.intensity = 190 * U.uNight.value;
}

/* ── the four challenges, checked every frame ──────────────────────────── */
function challenges(dt) {
  const k = districtAt(P.x, P.z);
  if (k !== here) { here = k; if (k && !D[k].done && !D[k].seen) { D[k].seen = true; sayQueue = []; } }
  const o = D.origin;
  for (const c of keycaps) if (!c.got && Math.hypot(c.x - P.x, c.z - P.z) < 2.7) {
    c.got = true; c.fly = 0; spark(c.x, 1.6, c.z, 1, 22, 7, 0.28); sfx.pick(); say(o.text.lines[o.n]); o.n++; if (o.n >= o.total) finish('origin');
  }
  for (const c of keycaps) if (c.got && c.fly < 1) { c.fly = Math.min(1, c.fly + dt * 1.5); c.g.position.y = 1.6 + c.fly * 6; c.g.rotation.y += dt * 14; c.g.scale.setScalar(1 - c.fly * c.fly); if (c.fly >= 1) c.g.visible = false; }
  const f = D.forge;
  for (const g of gates) {
    const dx = P.x - g.x, dz = P.z - g.z, u = dx * g.tx + dz * g.tz, v = dx * g.tz - dz * g.tx, was = g.u; g.u = u;
    if (g.got || was === undefined || Math.abs(v) > g.w / 2 - 0.3 || Math.abs(u) > 4 || was * u > 0) continue;
    if (g.y && P.y < g.y - 1.9) { if (!g.told) { g.told = true; say('That one is up high. Take the ramp, and boost.'); } continue; }
    g.got = true; g.glowMat.color.set('#b9fff2'); spark(g.x, g.y + 2, g.z, 4, 30, 8, 0.28); sfx.pick(); f.n++; const p = f.text.projects[g.i]; say(`${p[0]}: ${p[1]}`); if (f.n >= f.total) finish('forge');
  }
  const s = D.shadow;
  for (const b of bugs) {
    if (b.dead) { if (b.dead < 1) { b.dead = Math.min(1, b.dead + dt * 2.2); b.g.scale.set(1.15 + b.dead, Math.max(0.02, 1.15 * (1 - b.dead * 1.6)), 1.15 + b.dead); if (b.dead >= 1) b.g.visible = false; } continue; }
    const dx = P.x - b.x, dz = P.z - b.z, d = Math.hypot(dx, dz), chase = here === 'shadow' && d < 15 && b.cool <= 0; b.cool -= dt;
    b.turn -= dt; if (chase) b.want = Math.atan2(dx, dz); else if (b.turn < 0) { b.turn = 1 + rnd() * 2; b.want = Math.hypot(b.x - s.x, b.z - s.z) > 15 ? Math.atan2(b.hx - b.x, b.hz - b.z) : rnd() * TAU; }
    b.h += clamp(wrapAngle((b.want ?? b.h) - b.h), -3 * dt, 3 * dt); const v = b.cool > 0.6 ? 0 : chase ? 6.4 : 2.4;
    b.x += Math.sin(b.h) * v * dt; b.z += Math.cos(b.h) * v * dt; pushOut(b, 1); const o2 = Math.hypot(b.x - s.x, b.z - s.z); if (o2 > 19) { b.x = s.x + (b.x - s.x) / o2 * 19; b.z = s.z + (b.z - s.z) / o2 * 19; }
    b.g.position.set(b.x, Math.abs(Math.sin(now * v * 1.6 + b.ph)) * 0.08, b.z); b.g.rotation.y = b.h; b.legs.forEach((l, i) => { l.rotation.y = Math.sin(now * v * 3.2 + (i % 2) * Math.PI + b.ph) * 0.45; });
    if (d < 2.5 && P.y < 1.4) {
      if (P.speed > 10.5) { b.dead = 0.01; s.n++; spark(b.x, 1, b.z, 3, 34, 9, 0.3); sfx.squash(); shake = 0.3; P.vx *= 0.86; P.vz *= 0.86; say(s.text.lines[s.n - 1]); if (s.n >= s.total) finish('shadow'); }
      else if (b.cool <= 0) { b.cool = 1.6; P.stun = 0.25; const n = 1 / (d || 1); P.vx = dx * n * 11; P.vz = dz * n * 11; shake = 0.3; sfx.hit(12); if (!s.told) { s.told = true; say('Too slow, it bit back. Hit bugs at full speed, or boost.'); } }
    }
  }
  if (doneCount() === 4 && mode === 'play' && !slow && Math.hypot(P.x, P.z) < 5) sunrise();
}

/* ── camera ────────────────────────────────────────────────────────────── */
let first = true;
function moveCamera(dt) {
  const portrait = innerHeight > innerWidth, want = new T3.Vector3(), at = new T3.Vector3(); let rate = 7, fov = portrait ? 66 : 55;
  if (mode === 'start') {
    const a = Math.PI + 0.62 + Math.sin(now * 0.12) * 0.12; const r = portrait ? 9.6 : 7.2; want.set(P.x - Math.sin(a) * r, 2.5, P.z - Math.cos(a) * r + 0.2);
    const side = new T3.Vector3(P.x - want.x, 0, P.z - want.z).normalize(), off = portrait ? 0 : 2.7; at.set(P.x + side.z * off, portrait ? -0.7 : 1.95, P.z - side.x * off); rate = first ? 1e3 : 2; fov = portrait ? 62 : 48;
  } else if (mode === 'card') {
    const a = now * 0.16, d = D[cardK], cx = lerp(P.x, d.x, 0.5), cz = lerp(P.z, d.z, 0.5); want.set(cx + Math.sin(a) * 19, 12, cz + Math.cos(a) * 19); const r = new T3.Vector3(cx - want.x, 0, cz - want.z).normalize(), off = portrait ? 0 : 5.5; at.set(cx - r.z * off, portrait ? -3 : 1, cz + r.x * off); rate = 1.8;
  } else if (mode === 'sunrise' || mode === 'end') {
    const a = -1.02 + Math.min(sunriseT, 40) * 0.012, u = smooth(0, 7, sunriseT), R = lerp(12, 104, u); want.set(Math.sin(a) * R, lerp(6, 50, u), Math.cos(a) * R);
    const f = new T3.Vector3(-want.x, 0, -want.z).normalize(), off = portrait ? 0 : 20 * u * (mode === 'end' ? 1 : 0.6); at.set(-f.z * off, lerp(6, portrait ? -22 : 17, u), f.x * off); rate = 2.2;
  } else {
    camYaw += wrapAngle(P.h - camYaw) * ease(P.air ? 1.5 : 4.2, dt); const back = portrait ? 11 : 8.6, sp = clamp(P.speed / 31, 0, 1), fx = Math.sin(camYaw), fz = Math.cos(camYaw);
    want.set(P.x - fx * (back + sp * 1.6), P.y * 0.8 + (portrait ? 6.4 : 4.5) + sp * 0.5, P.z - fz * (back + sp * 1.6)); at.set(P.x + fx * 4.5, P.y + 1.5, P.z + fz * 4.5); rate = 11; fov += sp * (P.boosting ? 15 : 8);
  }
  const t = first ? 1 : ease(rate, dt); first = false; camPos.lerp(want, t); camAt.lerp(at, Math.min(1, t * 1.25)); camera.position.copy(camPos);
  if (shake > 0 && !reduced) { camera.position.x += (Math.random() - 0.5) * shake; camera.position.y += (Math.random() - 0.5) * shake; } shake = Math.max(0, shake - dt * 0.9);
  for (const g of gates) g.g.visible = mode !== 'play' && mode !== 'free' || Math.hypot(camPos.x - g.x, camPos.z - g.z) > 4;       // never let a gate block the view
  camera.lookAt(camAt); const nf = lerp(camera.fov, fov, ease(4, dt)); if (Math.abs(nf - camera.fov) > 0.01) { camera.fov = nf; camera.updateProjectionMatrix(); }
}

/* the arrow over the roof points at the next thing to do */
const arrow = new T3.Group();
const arrowMat = new T3.MeshBasicMaterial();
{
  const head = new T3.ConeGeometry(0.52, 1.05, 4); head.rotateY(Math.PI / 4); head.rotateX(Math.PI / 2); head.scale(1, 0.7, 1); head.translate(0, 0, 0.35);
  const tail = new T3.BoxGeometry(0.3, 0.22, 0.6); tail.translate(0, 0, -0.42); arrow.add(new T3.Mesh(head, arrowMat), new T3.Mesh(tail, arrowMat));
}
scene.add(arrow);
function pointArrow(dt) {
  let t = null, c = 5; const nearest = (l) => l.reduce((a, b) => (a && Math.hypot(a.x - P.x, a.z - P.z) < Math.hypot(b.x - P.x, b.z - P.z) ? a : b), null);
  if (mode === 'play') {
    if (doneCount() === 4) t = { x: 0, z: 0 };
    else if (here && !D[here].done) { c = D[here].i; t = here === 'origin' ? nearest(keycaps.filter((k) => !k.got)) : here === 'shadow' ? nearest(bugs.filter((b) => !b.dead)) : here === 'forge' ? gates.find((g) => !g.got) : null; }
    else { t = nearest(ORDER.map((k) => D[k]).filter((d) => !d.done)); if (t) c = t.i; }
  }
  arrow.visible = !!t; if (!t) return; const a = Math.atan2(t.x - P.x, t.z - P.z); arrow.position.set(P.x, P.y + 3.35 + Math.sin(now * 3) * 0.08, P.z); arrow.rotation.y += wrapAngle(a - arrow.rotation.y) * ease(9, dt); arrowMat.color.copy(ACC[c]).multiplyScalar(1.5);
}

/* ── picture: bloom, then tone mapping ─────────────────────────────────── */
let composer = null, bloom = null;
function setSize() {
  const w = innerWidth, h = innerHeight; renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  if (composer) { composer.setPixelRatio(dpr); composer.setSize(w, h); bloom.resolution.set(w / 2, h / 2); }
}
if (!LOW) {
  const rt = new T3.WebGLRenderTarget(4, 4, { type: T3.HalfFloatType, samples: isTouch ? 0 : 4 });
  composer = new T3.EffectComposer(renderer, rt); composer.addPass(new T3.RenderPass(scene, camera)); bloom = new T3.UnrealBloomPass(new T3.Vector2(innerWidth / 2, innerHeight / 2), 0.42, 0.55, 0.92); composer.addPass(bloom); composer.addPass(new T3.OutputPass());
}
addEventListener('resize', setSize); setSize();
// if the machine is struggling, give up resolution first, then bloom, then shadows
let slowT = 0, level = 0;
function watchSpeed(raw) {
  if (raw > 1) return; raw = Math.min(raw, 0.25); slowT = clamp(slowT + (raw > 1 / 38 ? raw : -raw * 1.5), 0, 4); if (slowT < 2.2 || level > 3) return; slowT = 0; level++;
  if (level === 1) dpr = Math.min(dpr, 1); if (level === 2) composer = null; if (level === 3) dpr = 0.75; if (level === 4) { sun.castShadow = false; } setSize();
}
function render() { if (composer) composer.render(); else renderer.render(scene, camera); }

/* ── one step of everything ────────────────────────────────────────────── */
function step(dt) {
  now += dt; U.uTime.value = now; let sdt = dt;
  if (slow > 0) { slow -= dt; sdt = dt * 0.35; if (slow <= 0) { slow = 0; if (cardK) openCard(cardK); } }
  if (driving()) { if (mode === 'play') playT += dt; const n = sdt > 1 / 45 ? 2 : 1; for (let i = 0; i < n; i++) drive(sdt / n); challenges(sdt); }
  else if (mode === 'sunrise' || mode === 'end') { sunriseT += dt; high = smooth(1, 6, sunriseT); P.vx *= 0.94; P.vz *= 0.94; P.speed = Math.hypot(P.vx, P.vz); if (mode === 'sunrise' && sunriseT > 7.2) openEnd(); }
  updateLoose(sdt); updateSparks(sdt); updateRipples(dt); tick.forEach((f) => f(now, sdt)); poseCar(sdt || 1e-3); moveCamera(dt); pointArrow(dt);
  for (let n = awake.length - 1; n >= 0; n--) { const i = awake[n]; bump[i] = Math.max(0, bump[i] - dt * 2.8); const u = bump[i]; paint[i * 4 + 2] = Math.round(255 * u * u * (3 - 2 * u)); if (!u) { awake[n] = awake[awake.length - 1]; awake.pop(); } paintDirty = true; }
  if (paintDirty) { paintTex.needsUpdate = true; paintDirty = false; }
  if (glyphPing > 0) { glyphPing -= dt * 8; if (glyphPing <= 0) reader.show(); }
  day += clamp(dayGoal - day, -dt * 0.13, dt * 0.13); applySky(); sky.position.copy(camera.position);
  sun.position.set(P.x + 26, 46, P.z - 22); sun.target.position.set(P.x, 0, P.z);
  if (mode === 'sunrise' || mode === 'end') { sun.shadow.camera.right = sun.shadow.camera.top = 34; }
  for (const k of ORDER) if (mode === 'start') D[k].beam.visible = false; else D[k].beam.visible = !D[k].done && here !== k;
  for (const k of ORDER) if (D[k].beam.visible) D[k].beam.material.uniforms.k.value = 1 + Math.sin(now * 2 + D[k].i) * 0.15;
  if (driving() && high > 0) high = Math.max(0, high - dt * 0.5);
  if (finalBeam.visible) finalBeam.material.uniforms.k.value = (0.62 + Math.sin(now * 3) * 0.1) * (mode === 'sunrise' || mode === 'end' ? Math.max(0, 1 - sunriseT / 2.6) : 1);
  if (sayT > 0 && driving()) { sayT -= dt; if (sayT <= 0) nextLine(); }
  if (mode !== 'start') { showGoal(); $('time').textContent = clockText(); const b = Math.ceil(P.boost * 10); boostSq.forEach((s, i) => s.classList.toggle('lit', i < b)); if ((miniT -= dt) < 0) { miniT = 0.12; drawMini(); } }
  sfx.engine(P.speed, driving());
}

/* ── go ────────────────────────────────────────────────────────────────── */
applySky(); step(0.016); render();
$('play').disabled = false; $('play').textContent = 'Start driving'; if (!isTouch) $('play').focus({ preventScroll: true });
let last = performance.now();
const api = { manual: false, step, render, P, D, keys, begin, finish, closeCard, gates, keycaps, bugs, stick, glyphTile, GRID, posOf, get mode() { return mode; }, get lit() { return litCount; }, get here() { return here; }, get day() { return day; }, set dayGoal(v) { dayGoal = v; }, info: () => renderer.info.render };
window.__game = api; api.isLit = (n) => paint[n * 4] > 0;
requestAnimationFrame(function loop(t) {
  requestAnimationFrame(loop); if (api.manual) { last = t; return; }
  const raw = (t - last) / 1000; last = t; if (mode !== 'start') watchSpeed(raw); step(Math.min(0.05, raw)); render();
});
})();
