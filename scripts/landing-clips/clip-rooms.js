const L = require('./lib');
const ROOMS = [['Living', [[105, 105], [495, 105], [495, 445], [105, 445]], [300, 330]],
  ['Kitchen', [[505, 105], [1095, 105], [1095, 245], [805, 245], [805, 445], [505, 445]], [640, 380]],
  ['Bedroom', [[105, 455], [795, 455], [795, 695], [105, 695]], [300, 640]],
  ['Bedroom 2', [[805, 255], [1095, 255], [1095, 695], [805, 695]], [950, 600]]];
const at = async (page) => { const b = await L.darkBox(page, 70, 70, 1000, 570); const k = b.w / 1010; return (ix, iy) => [b.x0 + (ix - 95) * k, b.y0 + (iy - 95) * k]; };
L.record('rooms', {
  setup: async (p) => {
    await L.signUp(p, 'Ana'); const url = await L.newBoard(p);
    await p.setInputFiles('input[type=file][accept^="application/pdf"]', 'assets/plan-a.png');
    await p.waitForTimeout(3000); await p.keyboard.press('Escape'); await p.waitForTimeout(3500);
    let P = await at(p);
    await p.keyboard.press('k'); await p.mouse.move(...P(100, 740)); await p.mouse.down(); await p.mouse.move(...P(1100, 740), { steps: 8 }); await p.mouse.up();
    await p.waitForTimeout(500); await p.fill('input[placeholder="e.g. 5.4"]', '12'); await p.click('button:has-text("Save scale")'); await p.waitForTimeout(800);
    await p.keyboard.press('Escape'); P = await at(p);
    for (const [, pts] of ROOMS) { await p.keyboard.press('a'); for (const pt of pts) { await p.mouse.click(...P(...pt)); await p.waitForTimeout(120); } await p.keyboard.press('Enter'); await p.waitForTimeout(300); await p.keyboard.press('Escape'); }
    await p.waitForTimeout(5000);
    return url;
  },
  act: async (page, m) => {
    await m.move(520, 300, 300);
    await m.clickEl(page.locator('button[title="Zoom out"]'), 500); await L.sleep(200);
    await page.keyboard.press('h'); await m.drag(500, 300, 330, 230, 700); await page.keyboard.press('v'); await L.sleep(400);
    const P = await at(page);
    await m.clickEl(page.locator('button[title="Plug-ins: tracing paper, site analysis…"]'), 600); await L.sleep(400);
    await m.clickEl(page.locator('button:has-text("Room schedule")').first(), 500); await L.sleep(600);
    for (const [name, , c] of ROOMS) {
      await page.keyboard.press('Escape'); await m.click(...P(...c), 550); await L.sleep(250);
      await m.clickEl(page.locator('input[aria-label="Room name"]'), 400); await page.keyboard.press('Control+a');
      await m.typeSlow(name, 45); await page.keyboard.press('Enter'); await L.sleep(500);
    }
    await m.clickEl(page.locator('button:has-text("Update tags and schedule")'), 600); await L.sleep(1500);
    await page.keyboard.press('Escape'); await page.keyboard.press('h'); await m.drag(400, 520, 400, 300, 900); await page.keyboard.press('v'); await L.sleep(600);
    await m.move(560, 560, 500); await L.sleep(1800);
  },
});
