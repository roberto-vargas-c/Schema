const L = require('./lib');
L.record('trace', {
  setup: async (p) => {
    await L.signUp(p, 'Ana'); const url = await L.newBoard(p);
    await p.setInputFiles('input[type=file][multiple]:not([accept])', ['assets/plan-a.png', 'assets/plan-b.png']); await p.waitForTimeout(4000); await p.keyboard.press('Escape');
    await p.click('button[title="Fit to content"]'); await p.waitForTimeout(6000);
    return url;
  },
  act: async (page, m) => {
    await m.move(560, 340, 300);
    await m.drag(735, 95, 330, 572, 800); await L.sleep(300);
    await m.clickEl(page.locator('button[title="Plug-ins: tracing paper, site analysis…"]'), 600); await L.sleep(500);
    await m.clickEl(page.locator('button:has-text("Tracing paper")').first(), 500); await L.sleep(700);
    await m.clickEl(page.locator('button:has-text("Overlay 2 plans")'), 600); await L.sleep(1500);
    await m.move(943, 353, 600); await page.mouse.down(); await m.move(780, 353, 900); await L.sleep(300); await m.move(960, 353, 900); await page.mouse.up(); await L.sleep(400);
    await m.clickEl(page.locator('button:has-text("Add a tracing sheet")'), 600); await L.sleep(900);
    await m.clickEl(page.locator('aside button[title="Close"]').first(), 500); await L.sleep(300);
    await page.keyboard.press('Escape'); await page.keyboard.press('p'); await L.sleep(300);
    if (!(await page.locator('button[aria-label="Pencil"]').count())) await m.clickEl(page.locator('button[title="Pen options"]'));
    await m.clickEl(page.locator('button[aria-label="Marker"]'), 400);
    await m.clickEl(page.locator('button[title="#7c3aed"]'), 400);
    const wob = (pts, a = 1.5) => pts.map(([x, y], i) => [x + Math.sin(i * 1.7) * a, y + Math.cos(i * 2.3) * a]);
    const seg = (...p) => { const o = []; for (let i = 1; i < p.length; i++) { const [x0, y0] = p[i - 1], [x1, y1] = p[i]; for (let k = i === 1 ? 0 : 1; k <= 8; k++) o.push([x0 + (x1 - x0) * k / 8, y0 + (y1 - y0) * k / 8]); } return o; };
    await m.stroke(wob(seg([380, 225], [520, 225], [520, 305])));
    const c = []; for (let a = 0; a <= Math.PI * 2.1; a += 0.2) c.push([590 + Math.cos(a) * 42, 268 + Math.sin(a) * 28]);
    await m.stroke(c);
    await page.keyboard.press('Escape'); await m.move(860, 520, 600); await L.sleep(1600);
  },
});
