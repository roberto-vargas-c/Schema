const L = require('./lib');
const ROOMS = [['Living', [[105, 105], [495, 105], [495, 445], [105, 445]], [300, 330]],
  ['Kitchen', [[505, 105], [1095, 105], [1095, 245], [805, 245], [805, 445], [505, 445]], [640, 380]],
  ['Bedroom', [[105, 455], [795, 455], [795, 695], [105, 695]], [300, 640]],
  ['Bedroom 2', [[805, 255], [1095, 255], [1095, 695], [805, 695]], [950, 600]]];
const at = async (page) => { const b = await L.darkBox(page, 70, 70, 1000, 570); const k = b.w / 1010; return (ix, iy) => [b.x0 + (ix - 95) * k, b.y0 + (iy - 95) * k]; };
L.record('materials', {
  setup: async (p) => {
    await L.signUp(p, 'Ana'); const url = await L.newBoard(p);
    await p.setInputFiles('input[type=file][accept^="application/pdf"]', 'assets/plan-a.png');
    await p.waitForTimeout(3000); await p.keyboard.press('Escape'); await p.waitForTimeout(3500);
    let P = await at(p);
    await p.keyboard.press('k'); await p.mouse.move(...P(100, 740)); await p.mouse.down(); await p.mouse.move(...P(1100, 740), { steps: 8 }); await p.mouse.up();
    await p.waitForTimeout(500); await p.fill('input[placeholder="e.g. 5.4"]', '12'); await p.click('button:has-text("Save scale")'); await p.waitForTimeout(800);
    await p.keyboard.press('Escape'); P = await at(p);
    for (const [, pts] of ROOMS) { await p.keyboard.press('a'); for (const pt of pts) { await p.mouse.click(...P(...pt)); await p.waitForTimeout(120); } await p.keyboard.press('Enter'); await p.waitForTimeout(300); await p.keyboard.press('Escape'); }
    await p.click('button[title="Plug-ins: tracing paper, site analysis…"]'); await p.click('button:has-text("Material board")');
    // each swatch follows the pointer as a ghost until a click puts it down, in a row below the plan
    for (const [i, name] of ['Oak flooring', 'Ceramic tile', 'Lime plaster'].entries()) {
      await p.click(`button[title^="${name},"]`); await p.click('button:has-text("Place swatch")');
      await p.mouse.move(...P(200 + i * 300, 900), { steps: 4 }); await p.mouse.click(...P(200 + i * 300, 900)); await p.waitForTimeout(1200);
    }
    await p.keyboard.press('Escape'); await p.click('button[title="Fit to content"]');
    await p.waitForTimeout(5000);
    return url;
  },
  act: async (page, m) => {
    await m.move(520, 300, 300);
    await m.clickEl(page.locator('button[title="Fit to content"]'), 500); await L.sleep(500);
    for (let i = 0; i < 2; i++) { await m.clickEl(page.locator('button[title="Zoom out"]'), 300); await L.sleep(150); }
    await page.keyboard.press('h'); await m.drag(500, 450, 350, 400, 600); await page.keyboard.press('v'); await L.sleep(400);
    const b = await L.darkBox(page, 70, 70, 1000, 570, 30); const k = b.w / 1010; const P = (ix, iy) => [b.x0 + (ix - 95) * k, b.y0 + (iy - 95) * k];
    await m.clickEl(page.locator('button[title="Plug-ins: tracing paper, site analysis…"]'), 600); await L.sleep(400);
    await m.clickEl(page.locator('button:has-text("Material board")').first(), 500); await L.sleep(600);
    const tag = async (rooms, code) => {
      await page.keyboard.press('Escape'); await m.click(...P(...rooms[0]), 500);
      for (const r of rooms.slice(1)) { await page.keyboard.down('Shift'); await m.click(...P(...r), 450); await page.keyboard.up('Shift'); }
      await L.sleep(200);
      const sel = page.locator('select[aria-label="Material"]'); await m.clickEl(sel, 400);
      const v = await sel.locator('option', { hasText: code }).first().getAttribute('value'); await sel.selectOption(v); await L.sleep(300);
      await m.clickEl(page.locator('button[title="Tag the selection"]'), 400); await L.sleep(700);
    };
    await tag([[300, 330], [300, 640], [950, 600]], 'M01');
    await tag([[640, 380]], 'M02');
    await m.clickEl(page.locator('button:has-text("Update finishes schedule")'), 600); await L.sleep(1500);
    await page.keyboard.press('Escape'); await m.move(560, 560, 500); await L.sleep(2200);
  },
});
