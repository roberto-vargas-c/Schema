const L = require('./lib');
const fs = require('fs');
// The panel's two requests are answered here, because this machine has no Magnific key: the status says Magnific is
// connected, and the render returns a real Magnific render of this same sketch, made beforehand (assets/mag-render.jpg).
const RENDER = 'data:image/jpeg;base64,' + fs.readFileSync(__dirname + '/assets/mag-render.jpg').toString('base64');
const status = { enabled: true, provider: 'magnific', own: true, signedIn: true, connected: { hint: '…7f2c', since: '2026-12-01T10:00:00.000Z' }, left: null, perDay: 100, usage: { month: { credits: 0, cents: 0, images: 0 }, recent: [] } };
L.record('render', {
  setup: async (p) => {
    await L.signUp(p, 'Ana'); const url = await L.newBoard(p);
    await p.setInputFiles('input[type=file][multiple]:not([accept])', ['assets/mag-sketch.jpg']); await p.waitForTimeout(3000); await p.keyboard.press('Escape');
    await p.click('button[title="Fit to content"]'); await p.click('button[title="Zoom out"]'); await p.click('button[title="Zoom out"]'); await p.waitForTimeout(5000);
    return url;
  },
  act: async (page, m) => {
    await page.route('**/api/boards/*/render*', async (route) => {
      if (route.request().method() === 'GET') return route.fulfill({ json: status });
      await new Promise((r) => setTimeout(r, 3500));
      return route.fulfill({ json: { images: [RENDER], cost: { credits: 50, cents: null } } });
    });
    await page.click('button[title="Fit to content"]'); await page.click('button[title="Zoom out"]'); await page.click('button[title="Zoom out"]'); await L.sleep(300);
    await m.move(520, 300, 300);
    await page.keyboard.press('h'); await m.drag(450, 320, 330, 320, 600); await page.keyboard.press('v'); await L.sleep(300);
    const b = await L.darkBox(page, 70, 70, 690, 570, 120);
    await m.click((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, 600); await L.sleep(300);
    await m.clickEl(page.locator('button[title="Plug-ins: tracing paper, site analysis…"]'), 600); await L.sleep(400);
    await m.clickEl(page.locator('button:has-text("AI render")').first(), 500); await L.sleep(800);
    await m.clickEl(page.locator('aside button', { hasText: 'Dusk' }).first(), 500); await L.sleep(300);
    await m.clickEl(page.locator('textarea[aria-label="Prompt"]'), 400);
    await m.typeSlow('white render, timber extension, warm windows', 30); await L.sleep(300);
    await m.clickEl(page.locator('aside').getByRole('button', { name: '1', exact: true }), 400); await L.sleep(200);
    await m.clickEl(page.locator('aside button.btn-primary', { hasText: 'Render' }).first(), 600);
    await L.sleep(5200);
    await m.clickEl(page.locator('button[title="Zoom out"]'), 500); await L.sleep(200);
    await page.keyboard.press('h'); await m.drag(450, 470, 315, 470, 700); await page.keyboard.press('v'); await L.sleep(400);
    await page.screenshot({ path: 'ren-1.png' });
    await page.keyboard.press('Escape'); await m.move(560, 560, 500); await L.sleep(2200);
  },
});
