const L = require('./lib');
const PROGRAM = 'Foyer; 1; 120\nCafé; 1; 60\nReading room; 1; 180\nStudy rooms; 4; 15\nOffices; 3; 12\nWC; 2; 8';
L.record('bubbles', {
  setup: async (p) => { await L.signUp(p, 'Ana'); return L.newBoard(p); },
  act: async (page, m) => {
    await m.move(520, 330, 300);
    await m.clickEl(page.locator('button[title="Plug-ins: tracing paper, site analysis…"]'), 600); await L.sleep(500);
    await m.clickEl(page.locator('button:has-text("Bubble diagram")').first(), 500); await L.sleep(700);
    await m.clickEl(page.locator('textarea[aria-label="Room program"]'), 500);
    await m.typeSlow(PROGRAM, 22); await L.sleep(300);
    await m.clickEl(page.locator('button.btn-primary').filter({ hasText: /bubble/i }).first(), 500); await L.sleep(1800);
    await page.keyboard.press('Escape'); await m.clickEl(page.locator('button[title="Zoom out"]'), 600); await L.sleep(250); await m.click(...[31, 608], 200); await L.sleep(600);
    await page.screenshot({ path: 'bub-1.png' });
    if (process.env.PROBE) return;
    const pick = JSON.parse(process.env.PICK || '[]');
    for (const [rel, pts] of pick) {
      await page.keyboard.press('Escape'); await m.click(...pts[0], 450);
      for (const pt of pts.slice(1)) { await page.keyboard.down('Shift'); await m.click(...pt, 450); await page.keyboard.up('Shift'); }
      await L.sleep(200);
      await m.clickEl(page.locator('button', { hasText: rel }).first(), 500); await L.sleep(700);
    }
    await page.keyboard.press('Escape'); await m.move(560, 600, 600); await L.sleep(1600);
  },
});
