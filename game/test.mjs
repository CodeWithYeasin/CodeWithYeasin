// Plays Night Shift from start to sunrise with the same keys a visitor uses.
//   npm i -D playwright && npx playwright install chromium
//   node game/test.mjs
// Set CHROME=/path/to/chrome to use a browser you already have.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const URL_ = new URL('./index.html', import.meta.url).href;
const OUT = fileURLToPath(new URL('./shots/', import.meta.url));
fs.mkdirSync(OUT, { recursive: true });

const errors = [];
const watch = (page) => {
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
};
const check = (name, ok, extra = '') => { console.log(ok ? '  ok  ' : ' FAIL ', name, extra); if (!ok) errors.push('check failed: ' + name); };

const browser = await chromium.launch({
  executablePath: process.env.CHROME || undefined,
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});

// an autopilot: looks at the state, presses the keys
function pilot() {
  window.pilot = {
    way: [], log: [], cells: null,
    target() {
      const g = __game, P = g.P, D = g.D, near = (l) => l.sort((a, b) => Math.hypot(a.x - P.x, a.z - P.z) - Math.hypot(b.x - P.x, b.z - P.z))[0];
      const order = ['origin', 'arcane', 'shadow', 'forge'], k = order.find((k) => !D[k].done);
      if (!k) return { x: 0, z: 0, k };
      const d = D[k], L = Math.hypot(d.x, d.z), gate = { x: d.x / L * 27, z: d.z / L * 27 };
      if (g.here !== k) {                                          // go round the tower, then in through the arch
        const inFront = Math.abs(P.x * d.z / L - P.z * d.x / L) < 5 && (P.x * d.x + P.z * d.z) / L > 8;
        if (g.here && Math.hypot(P.x, P.z) > 30) { const h = D[g.here], l = Math.hypot(h.x, h.z); return { x: h.x / l * 26, z: h.z / l * 26, k }; }
        if (!inFront) { const a = Math.atan2(P.z, P.x), b = Math.atan2(d.z, d.x); let df = Math.atan2(Math.sin(b - a), Math.cos(b - a)); if (Math.abs(df) > .5) { const c = a + Math.sign(df) * .7; return { x: Math.cos(c) * 13, z: Math.sin(c) * 13, k, slow: 1 }; } return { x: d.x / L * 14, z: d.z / L * 14, k, slow: 1 }; }
        return { x: d.x / L * 40, z: d.z / L * 40, k };
      }
      if (k === 'origin') return { ...near(g.keycaps.filter((c) => !c.got)), k, slow: 1 };
      if (k === 'shadow') { const b = near(g.bugs.filter((b) => !b.dead)); return { x: b.x, z: b.z, k, boost: 1 }; }
      if (k === 'forge') { const t = g.gates.find((q) => !q.got), u = (P.x - t.x) * t.tx + (P.z - t.z) * t.tz, v = (P.x - t.x) * t.tz - (P.z - t.z) * t.tx, back = t.y ? 13 : 8, f = D.forge;
        if (this.g !== t.i) { this.g = t.i; this.stage = 0; }
        if (!this.stage) {
          const q = { x: t.x - t.tx * back, z: t.z - t.tz * back, k, slow: 1 };
          if (Math.hypot(q.x - P.x, q.z - P.z) < 2.4 || (Math.abs(v) < 2 && u < -9 && u > -16)) { this.stage = 1; }
          else if (u > -9 && Math.hypot(P.x - q.x, P.z - q.z) > 5) { const a = Math.atan2(P.z - f.z, P.x - f.x), w = Math.atan2(q.z - f.z, q.x - f.x), df = Math.atan2(Math.sin(w - a), Math.cos(w - a)), n = a + Math.sign(df) * Math.min(.45, Math.abs(df)); return { x: f.x + Math.cos(n) * 11.5, z: f.z + Math.sin(n) * 11.5, k, slow: 1 }; }
          else return q;
        }
        if (u > 2) this.stage = 0; return { x: t.x + t.tx * 4, z: t.z + t.tz * 4, k, boost: t.y && u > -9 ? 1 : 0 }; }
      if (!this.cells) { this.cells = []; for (let j = 0; j < g.GRID; j++) for (let i = 0; i < g.GRID; i++) if (g.glyphTile[j * g.GRID + i]) this.cells.push({ x: g.posOf(i), z: g.posOf(j), n: j * g.GRID + i }); }
      const left = this.cells.filter((c) => !g.isLit(c.n)); left.forEach((c) => { const a = Math.atan2(c.x - P.x, c.z - P.z) - P.h; c.d = Math.hypot(c.x - P.x, c.z - P.z) + Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) * 4; }); left.sort((a, b) => a.d - b.d); return { ...left[0], k, slow: 1 };
    },
    steer() {
      const g = __game, P = g.P, K = g.keys, t = this.target(); if (!t || t.x === undefined) return t;
      const a = Math.atan2(t.x - P.x, t.z - P.z), d = Math.atan2(Math.sin(a - P.h), Math.cos(a - P.h)), dist = Math.hypot(t.x - P.x, t.z - P.z);
      K.left = d > .07; K.right = d < -.07; const lim = Math.abs(d) > 1 ? 7 : t.slow && dist < 9 ? 10 : 30; K.up = P.speed < lim; K.down = P.speed > lim + 3; K.boost = !!t.boost && Math.abs(d) < .3;
      this.stuck = P.speed < 1 ? (this.stuck || 0) + 1 : 0; if (this.stuck > 25) this.rev = 22; if (this.rev > 0) { this.rev--; K.up = false; K.down = true; K.boost = false; [K.left, K.right] = [K.right, K.left]; if (this.rev === 0) { this.stuck = 0; this.dodge = 16; this.side = !this.side; } }
      else if (this.dodge > 0) { this.dodge--; K.left = this.side; K.right = !this.side; K.up = true; K.down = false; }
      return t;
    },
    run(sec, stopOn) { const g = __game, n = sec * 30; for (let i = 0; i < n; i++) { if (g.mode !== 'play' && g.mode !== 'free') return g.mode; this.steer(); g.step(1 / 30); } return g.mode; },
  };
}

const page = await browser.newPage({ viewport: { width: 1152, height: 648 } });
watch(page);
await page.goto(URL_);
await page.waitForFunction(() => window.__game, null, { timeout: 60000 });
await page.waitForTimeout(800);                                   // let the normal loop run for a moment
await page.screenshot({ path: OUT + '01-start.png' });
await page.keyboard.press('Enter');
check('Enter starts the game', (await page.evaluate(() => __game.mode)) === 'play');
await page.keyboard.down('KeyW'); await page.waitForTimeout(900); await page.keyboard.up('KeyW');
check('W drives and lights squares', (await page.evaluate(() => __game.P.speed > 1 && __game.lit > 0)));

// from here time is stepped by hand, so the result does not depend on how fast this machine draws
await page.evaluate(() => { __game.manual = true; });
await page.evaluate(pilot);
const done = [];
for (let s = 0; s < 80; s++) {
  const mode = await page.evaluate(() => window.pilot.run(5));
  if (mode === 'card') {
    const k = await page.evaluate(() => { for (let i = 0; i < 30; i++) __game.step(0.05); __game.render(); return Object.keys(__game.D).filter((k) => __game.D[k].done).pop(); });
    await page.waitForTimeout(450); done.push(k); await page.screenshot({ path: `${OUT}0${done.length + 1}-${k}.png` });
    await page.click('#cGo'); check('card closes', (await page.evaluate(() => __game.mode)) === 'play', k);
  }
  if (mode === 'sunrise') break;
}
check('all four districts can be finished', done.length === 4, done.join(', '));
await page.evaluate(() => { for (let i = 0; i < 260; i++) __game.step(0.04); __game.render(); });
await page.waitForTimeout(450); await page.screenshot({ path: OUT + '06-sunrise.png' });
check('ending opens', await page.isVisible('#end'), await page.textContent('#score'));
check('contact links are there', (await page.locator('#eLinks a').count()) >= 3);
await page.click('#eGo'); check('free roam after the ending', (await page.evaluate(() => __game.mode)) === 'free');

// a phone: the stick and the boost button
const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
watch(phone);
await phone.goto(URL_); await phone.waitForFunction(() => window.__game, null, { timeout: 60000 });
await phone.tap('#play'); await phone.evaluate(() => { __game.manual = true; __game.stick.on = true; __game.stick.y = -1; for (let i = 0; i < 25; i++) __game.step(0.03); __game.render(); });
check('phone: touch controls show and the stick drives', (await phone.isVisible('#stick')) && (await phone.isVisible('#go')) && (await phone.evaluate(() => __game.P.speed > 3)));
await phone.waitForTimeout(400); await phone.screenshot({ path: OUT + '07-phone.png' });

console.log('\nerrors:', errors.length ? errors : 'none');
await browser.close();
process.exit(errors.length ? 1 : 0);
