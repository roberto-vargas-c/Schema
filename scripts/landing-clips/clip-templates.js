const L = require('./lib');
L.record('templates', {
  setup: async (p) => { await L.signUp(p, 'Ana'); return L.newBoard(p); },
  act: async (page, m) => {
    await m.move(520, 330, 300);
    await m.clickEl(page.locator('button[title="Templates"]'), 700); await L.sleep(300); await page.evaluate(() => document.querySelectorAll('*').forEach((e) => { if (e.scrollTop > 0 && !e.closest('[role=dialog]')) e.scrollTop = 0; })); await L.sleep(600);
    await m.move(400, 330, 500); await L.sleep(300);
    await m.clickEl(page.getByRole('button', { name: 'Architecture', exact: true }), 600); await L.sleep(1100);
    await m.move(630, 260, 600); await L.sleep(500);
    await m.move(860, 260, 600); await L.sleep(500);
    await m.clickEl(page.getByText('Brief and room program', { exact: true }), 700); await L.sleep(1600);
    await m.clickEl(page.locator('button:has-text("Add to this board")'), 700); await L.sleep(2200);
    await m.move(900, 560, 600); await L.sleep(1500);
  },
});
