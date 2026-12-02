const L = require('./lib');
const wob = (pts, a = 2) => pts.map(([x, y], i) => [x + Math.sin(i * 1.7) * a, y + Math.cos(i * 2.3) * a]);
const seg = (...p) => { const out = []; for (let i = 1; i < p.length; i++) { const [x0, y0] = p[i - 1], [x1, y1] = p[i]; for (let k = i === 1 ? 0 : 1; k <= 8; k++) out.push([x0 + (x1 - x0) * k / 8, y0 + (y1 - y0) * k / 8]); } return out; };
L.record('draw', {
  setup: async (p) => { await L.signUp(p, 'Ana'); return L.newBoard(p); },
  act: async (page, m) => {
    const pen = async (tip, color) => {
      if (!(await page.locator('button[aria-label="Pencil"]').count())) { await m.clickEl(page.locator('button[title="Pen options"]')); await L.sleep(250); }
      await m.clickEl(page.locator(`button[aria-label="${tip}"]`), 350);
      if (color) await m.clickEl(page.locator(`button[title="${color}"]`), 300);
      await L.sleep(150);
    };
    await m.move(520, 330, 300);
    await page.keyboard.press('p'); await L.sleep(400);
    await pen('Pencil');
    await m.clickEl(page.locator('button[aria-label="Smoothing: High"]'), 300);
    await m.stroke(wob(seg([330, 450], [330, 290], [480, 185], [630, 290], [630, 450], [330, 450])));
    await m.stroke(wob(seg([430, 450], [430, 360], [488, 360], [488, 450])));
    await m.stroke(wob(seg([535, 335], [595, 335], [595, 382], [535, 382], [535, 335])));
    await pen('Marker', '#16a34a');
    const tree = []; for (let a = 0; a <= Math.PI * 2.05; a += 0.22) tree.push([735 + Math.cos(a) * (46 + 7 * Math.sin(a * 5)), 320 + Math.sin(a) * (54 + 7 * Math.cos(a * 4))]);
    await m.stroke(tree);
    await pen('Fine liner', '#111827');
    await m.stroke(wob(seg([735, 374], [735, 452]), 0.6));
    await m.stroke(seg([280, 452], [820, 452]));
    await pen('Highlighter', '#ca8a04');
    await m.stroke(seg([415, 398], [505, 398]));
    await page.keyboard.press('Escape'); await L.sleep(200);
    await page.keyboard.press('n'); await L.sleep(300);
    await m.click(880, 200, 500); await L.sleep(300);
    await m.typeSlow('Entrance faces the street', 35); await L.sleep(300);
    await page.keyboard.press('Escape'); await L.sleep(200);
    await page.keyboard.press('l'); await L.sleep(250);
    await m.drag(830, 230, 500, 395, 700);
    await page.keyboard.press('Escape'); await L.sleep(200);
    await m.click(960, 580, 400); await L.sleep(1500);
  },
});
