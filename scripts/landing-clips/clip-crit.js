const L = require('./lib');
L.record('crit', {
  setup: async (p) => {
    await L.signUp(p, 'Ana'); const url = await L.newBoard(p);
    await p.setInputFiles('input[type=file][multiple]:not([accept])', ['assets/plan-a.png', 'assets/plan-b.png', 'assets/plan-c.png']); await p.waitForTimeout(5000); await p.keyboard.press('Escape');
    await p.click('button[title="Fit to content"]'); await p.waitForTimeout(6000);
    return url;
  },
  act: async (page, m) => {
    await m.move(560, 340, 300);
    await page.screenshot({ path: 'cr-0.png' });
    await page.keyboard.press('Control+a'); await L.sleep(500);
    await m.clickEl(page.locator('button[title="Plug-ins: tracing paper, site analysis…"]'), 600); await L.sleep(500);
    await m.clickEl(page.locator('button:has-text("Crit wall")').first(), 500); await L.sleep(700);
    await m.clickEl(page.locator('button:has-text("Pin up 3 sheets")'), 600); await L.sleep(1800);
    await page.keyboard.press('Escape'); await m.clickEl(page.locator('button[title="Zoom out"]'), 600); await L.sleep(300);
    await page.keyboard.press('h'); await m.drag(400, 480, 290, 500, 700); await page.keyboard.press('v'); await L.sleep(300);
    await page.screenshot({ path: 'cr-1.png' });
    if (process.env.PROBE) return;
    const S = JSON.parse(process.env.SHEETS);
    await page.keyboard.press('Escape'); await m.click(...S[0], 500); await L.sleep(300);
    await m.clickEl(page.locator('input[aria-label="Note"]'), 400); await m.typeSlow('Stair too tight, widen to 1.2 m', 30);
    await m.clickEl(page.locator('button:has-text("Revise")').first(), 500); await L.sleep(900);
    await page.keyboard.press('Escape'); await m.click(...S[1], 500); await L.sleep(300);
    await m.clickEl(page.locator('button:has-text("Question")').first(), 500); await L.sleep(900);
    await page.keyboard.press('Escape'); await m.click(...S[2], 500); await L.sleep(300);
    await m.clickEl(page.locator('input[aria-label="Note"]'), 400); await page.keyboard.press('Control+a'); await m.typeSlow('Go with this one', 30);
    await m.clickEl(page.locator('button:has-text("Approve")').first(), 500); await L.sleep(1200);
    await page.keyboard.press('Escape'); await m.move(560, 560, 600); await L.sleep(1600);
  },
});
