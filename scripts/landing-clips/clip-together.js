const L = require('./lib');
const { chromium } = require('playwright');
let benState, shareUrl;
L.record('together', {
  setup: async (p) => {
    await L.signUp(p, 'Ana'); const url = await L.newBoard(p);
    const notes = [[230, 200, 'Stair feels tight'], [420, 200, 'Love the courtyard'], [610, 200, 'Bins out of the entrance'], [230, 390, 'Roof terrace?']];
    for (const [x, y, t] of notes) { await p.keyboard.press('Escape'); await p.keyboard.press('n'); await p.mouse.click(x, y); await p.waitForTimeout(250); await p.keyboard.type(t); await p.keyboard.press('Escape'); await p.waitForTimeout(250); }
    await p.keyboard.press('Escape'); await p.mouse.click(950, 560);
    await p.click('button[title="Share"]'); await p.waitForTimeout(500);
    await p.locator('select:has(option[value="EDIT"])').selectOption('EDIT'); await p.waitForTimeout(800);
    shareUrl = (await p.locator('code').first().textContent()).trim();
    await p.keyboard.press('Escape');
    const b2 = p.context().browser(); const c2 = await b2.newContext({ viewport: { width: 1024, height: 640 } }); const q = await c2.newPage();
    await L.signUp(q, 'Ben'); benState = await c2.storageState(); await c2.close();
    console.log('share', shareUrl);
    return url;
  },
  act: async (page, m, { browser }) => {
    const c2 = await browser.newContext({ viewport: { width: 1024, height: 640 }, storageState: benState });
    const ben = await c2.newPage(); const bm = L.mouseHelpers(ben);
    await ben.goto(shareUrl); await ben.waitForTimeout(2500);
    await m.move(500, 470, 300);
    const benTask = (async () => {
      await bm.move(800, 450, 900); await bm.move(640, 260, 900); await L.sleep(400);
      await ben.keyboard.press('n'); await bm.click(760, 430, 700); await L.sleep(300);
      await ben.keyboard.type('More daylight in the studio', { delay: 70 }); await ben.keyboard.press('Escape');
      await bm.move(470, 300, 900); await L.sleep(600);
      await bm.move(250, 250, 900); await L.sleep(3000); await bm.move(560, 470, 1500);
    })();
    await L.sleep(4500);
    await page.keyboard.press('c'); await L.sleep(200);
    await m.click(330, 175, 700); await L.sleep(500);
    await page.locator('textarea[placeholder="Write a comment…"]').focus();
    await m.typeSlow('Could the stair go next to the lift?', 40); await L.sleep(300);
    await m.clickEl(page.locator('button:has-text("Comment")').last(), 500); await L.sleep(600);
    await benTask;
    await m.move(900, 560, 600); await L.sleep(1500);
    await c2.close();
  },
});
