const L = require('./lib');
L.record('plans', {
  setup: async (p) => {
    await L.signUp(p, 'Ana'); const url = await L.newBoard(p);
    await p.setInputFiles('input[type=file][accept^="application/pdf"]', 'assets/plan-a.png');
    await p.waitForTimeout(3000);
    await p.keyboard.press('Escape'); await p.keyboard.press('k'); await p.waitForTimeout(200);
    await p.mouse.move(209, 512); await p.mouse.down(); await p.mouse.move(500, 512, { steps: 5 }); await p.mouse.move(795, 512, { steps: 5 }); await p.mouse.up();
    await p.waitForTimeout(500);
    await p.fill('input[placeholder="e.g. 5.4"]', '12'); await p.click('button:has-text("Save scale")');
    await p.waitForTimeout(800); await p.keyboard.press('Escape'); await p.waitForTimeout(6000);
    await p.screenshot({ path: 'plans-setup.png' });
    return url;
  },
  act: async (page, m) => {
    const b = await L.darkBox(page, 70, 70, 1000, 570);
    const k = b.w / 1010; const P = (ix, iy) => [b.x0 + (ix - 95) * k, b.y0 + (iy - 95) * k];
    const sym = async (name, ix, iy) => {
      await m.clickEl(page.locator('button[title="Plan symbols: doors, windows, furniture…"]')); await L.sleep(250);
      await m.clickEl(page.locator(`button[title^="${name} ("]`), 450); await L.sleep(200);
      await m.click(...P(ix, iy), 550); await L.sleep(350);
    };
    await m.move(520, 300, 300);
    await page.keyboard.press('a'); await L.sleep(300);
    for (const [x, y] of [[105, 105], [495, 105], [495, 445], [105, 445]]) await m.click(...P(x, y), 380);
    await page.keyboard.press('Enter'); await L.sleep(700);
    await page.keyboard.press('Escape');
    await sym('Double bed', 950, 560);
    await sym('Sofa', 300, 380);
    await sym('Table & 4 chairs', 660, 330);
    await sym('Toilet', 1050, 150);
    await sym('Single bed', 200, 580);
    await page.keyboard.press('Escape'); await page.keyboard.press('m'); await L.sleep(250);
    await m.drag(...P(105, 640), ...P(795, 640), 900); await L.sleep(400);
    await page.keyboard.press('Escape'); await L.sleep(200);
    await m.click(930, 560, 400); await L.sleep(1600);
  },
});
