const L = require('./lib');
const PRE = [
  ['prec-courtyard', 'Casa Patio', 'Studio Ruiz', '2019', 'J. Doe', 'courtyard, housing'],
  ['prec-brick', 'Civic offices', 'Mendes & Co', '2016', 'A. Lee', 'facade, brick'],
  ['prec-concrete', 'Market hall', 'Atelier Nord', '2021', 'J. Doe', 'facade'],
];
const add = async (p, [f, title, arch, year, credit, tags], m) => {
  const fill = async (label, v) => { const el = p.locator(`input[aria-label="${label}"], input[placeholder="${label}"]`).first(); if (m) { await m.clickEl(el, 300); await m.typeSlow(v, 35); } else await el.fill(v); };
  const [fc] = await Promise.all([p.waitForEvent('filechooser'), m ? m.clickEl(p.locator('button:has-text("Choose or paste a picture")'), 500) : p.click('button:has-text("Choose or paste a picture")')]);
  await fc.setFiles(`assets/${f}.jpg`);
  await fill('Project', title); await fill('Architect', arch); await fill('Year', year); await fill('Photo credit', credit); await fill('Tags: courtyard, timber, facade', tags);
  if (m) await m.clickEl(p.locator('button:has-text("Add to the board")'), 400); else await p.click('button:has-text("Add to the board")');
  await p.waitForTimeout(1500);
};
L.record('precedents', {
  setup: async (p) => {
    await L.signUp(p, 'Ana'); const url = await L.newBoard(p);
    await p.click('button[title="Plug-ins: tracing paper, site analysis…"]'); await p.click('button:has-text("Precedents")');
    for (const x of PRE) await add(p, x);
    await p.keyboard.press('Escape'); await p.click('button[title="Fit to content"]'); await p.waitForTimeout(5000);
    return url;
  },
  act: async (page, m) => {
    await m.move(520, 300, 300);
    await m.clickEl(page.locator('button[title="Plug-ins: tracing paper, site analysis…"]'), 600); await L.sleep(400);
    await m.clickEl(page.locator('button:has-text("Precedents")').first(), 500); await L.sleep(600);
    await add(page, ['prec-timber', 'Forest pavilion', 'Atelier Nord', '2022', 'K. Berg', 'timber'], m);
    await m.clickEl(page.locator('button:has-text("Arrange in columns by tag")'), 600); await L.sleep(1000);
    await m.clickEl(page.locator('button[title="Zoom out"]'), 500); await L.sleep(200);
    await page.keyboard.press('h'); await m.drag(450, 520, 330, 470, 600); await page.keyboard.press('v'); await L.sleep(500);
    await m.clickEl(page.locator('button:has-text("#facade")'), 500); await L.sleep(1200);
    await page.keyboard.press('Escape'); await m.move(560, 560, 500); await L.sleep(1800);
  },
});
