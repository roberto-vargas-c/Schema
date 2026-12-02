// Shared helpers for recording demo clips of the running app with Playwright.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const BASE = 'http://localhost:3000';
const VW = 1024, VH = 640;

// A drawn mouse pointer, since headless Chromium doesn't paint one. Shows a press ring while the button is down.
const CURSOR = `
(() => {
  const add = () => {
    if (document.getElementById('__demo_cursor')) return;
    const c = document.createElement('div');
    c.id = '__demo_cursor';
    c.innerHTML = '<svg width="22" height="26" viewBox="0 0 22 26"><path d="M2 2 L2 21 L7 16.5 L10.5 24 L13.5 22.6 L10 15.2 L17 15.2 Z" fill="#111" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg><span></span>';
    Object.assign(c.style, { position: 'fixed', left: '-40px', top: '-40px', width: '22px', height: '26px', zIndex: 2147483647, pointerEvents: 'none', transform: 'translate(-2px,-2px)' });
    const ring = c.querySelector('span');
    Object.assign(ring.style, { position: 'absolute', left: '-9px', top: '-9px', width: '22px', height: '22px', borderRadius: '50%', background: 'rgba(225,29,72,.28)', transform: 'scale(0)', transition: 'transform .12s' });
    document.documentElement.appendChild(c);
    const mv = (e) => { c.style.left = e.clientX + 'px'; c.style.top = e.clientY + 'px'; };
    addEventListener('pointermove', mv, true); addEventListener('mousemove', mv, true);
    addEventListener('pointerdown', (e) => { mv(e); ring.style.transform = 'scale(1)'; }, true);
    addEventListener('pointerup', () => { ring.style.transform = 'scale(0)'; }, true);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', add); else add();
})();`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

function mouseHelpers(page) {
  let pos = { x: VW / 2, y: VH / 2 };
  const move = async (x, y, ms = 500) => {
    const n = Math.max(5, Math.round(ms / 40));
    const s = { ...pos };
    for (let i = 1; i <= n; i++) {
      const t = ease(i / n);
      await page.mouse.move(s.x + (x - s.x) * t, s.y + (y - s.y) * t);
      
    }
    pos = { x, y };
  };
  const click = async (x, y, ms = 450) => { await move(x, y, ms); await sleep(80); await page.mouse.down(); await sleep(70); await page.mouse.up(); await sleep(120); };
  const drag = async (x0, y0, x1, y1, ms = 600) => { await move(x0, y0); await page.mouse.down(); await sleep(60); await move(x1, y1, ms); await sleep(60); await page.mouse.up(); await sleep(120); };
  // Follow a polyline of points at roughly constant speed (pen strokes).
  const stroke = async (pts, pxPerMs = 0.9) => {
    await move(pts[0][0], pts[0][1]);
    await page.mouse.down();
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
      const d = Math.hypot(bx - ax, by - ay); const n = Math.max(1, Math.round(d / 9));
      for (let k = 1; k <= n; k++) { await page.mouse.move(ax + (bx - ax) * k / n, ay + (by - ay) * k / n); }
    }
    pos = { x: pts.at(-1)[0], y: pts.at(-1)[1] };
    await page.mouse.up(); await sleep(100);
  };
  // Hover over a locator's center and click it.
  const clickEl = async (loc, ms = 450) => { await loc.first().waitFor({ state: 'attached', timeout: 15000 }); let b = await loc.first().boundingBox(); if (!b || b.y < 0 || b.y + b.height > page.viewportSize().height) { await loc.first().scrollIntoViewIfNeeded(); await sleep(250); } b = await loc.first().boundingBox(); if (!b) throw new Error('no box for ' + loc); await click(b.x + b.width / 2, b.y + b.height / 2, ms); };
  const typeSlow = async (text, delay = 45) => { await page.keyboard.type(text, { delay }); };
  return { move, click, drag, stroke, clickEl, typeSlow, get pos() { return pos; } };
}

async function signUp(page, name = 'Ana') {
  await page.goto(BASE + '/signup');
  await page.fill('#name', name); await page.fill('#email', `${name.toLowerCase()}${Date.now()}@ex.com`); await page.fill('#password', 'password123');
  await page.click('button:has-text("Sign up")');
  await page.waitForURL(/\/w\//, { timeout: 60000 });
}

async function newBoard(page, title) {
  await page.click('button:has-text("New board")');
  if (title) { const t = page.locator('input').first(); try { await t.fill(title); } catch {} }
  await page.click('button:has-text("Create board")');
  await page.waitForURL(/\/board\//, { timeout: 60000 });
  await page.waitForTimeout(2500);
  return page.url();
}

/**
 * Prepare in one context (not recorded), then record a second page in the same storage state.
 * setup(page) returns the URL to record; act(page, m) performs the demo.
 */
async function record(name, { setup, act, viewport = { width: VW, height: VH }, extra }) {
  const out = path.join(__dirname, 'raw');
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  const prep = await browser.newContext({ viewport });
  const p0 = await prep.newPage();
  p0.on('pageerror', (e) => console.log('PAGEERR(prep)', e.message));
  const url = await setup(p0);
  const state = await prep.storageState();
  await prep.close();
  const ctx = await browser.newContext({ viewport, storageState: state, recordVideo: { dir: out, size: viewport } });
  await ctx.addInitScript(CURSOR);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('PAGEERR', e.message));
  const t0 = Date.now();
  await page.goto(url);
  await page.waitForTimeout(3000);
  const mark = (Date.now() - t0) / 1000; // seconds of loading to trim off
  const m = mouseHelpers(page);
  await act(page, m, { browser, state, url });
  await page.waitForTimeout(800);
  const v = page.video();
  await ctx.close();
  const file = await v.path();
  const dest = path.join(out, `${name}.webm`);
  fs.renameSync(file, dest);
  fs.writeFileSync(path.join(out, `${name}.trim`), String(mark));
  await browser.close();
  console.log('recorded', dest, 'trim', mark.toFixed(2));
}

// Bounding box of dark pixels on screen within a region (used to find a plan drawn on the canvas).
async function darkBox(page, x0, y0, x1, y1, t = 60) {
  const f = path.join(__dirname, 'shot-tmp.png'); await page.screenshot({ path: f });
  const r = require('child_process').execFileSync('python3', [path.join(__dirname, 'darkbox.py'), f, x0, y0, x1, y1, t].map(String)).toString().trim();
  if (!r) throw new Error('nothing dark'); const [a, b, c, d] = r.split(',').map(Number); return { x0: a, y0: b, x1: c, y1: d, w: c - a, h: d - b };
}

module.exports = { darkBox, BASE, VW, VH, CURSOR, sleep, mouseHelpers, signUp, newBoard, record };
