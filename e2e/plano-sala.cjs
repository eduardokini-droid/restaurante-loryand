// Sala como plano del local: mesas en su sitio con sillas y comensales (vista «Sillas» y «Números»).
// Uso: node e2e/plano-sala.cjs <carpeta-para-capturas>
const { chromium } = require('playwright');
const OUT = process.argv[2];
(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const watch = (p) => { p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => m.type() === 'error' && !/status of 401/.test(m.text()) && errors.push(m.text())); };
  const a = await (await browser.newContext({ locale: 'es-ES', viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 })).newPage(); watch(a);
  await a.goto('http://localhost:3000/gestion');
  await a.fill('input[autocomplete=username]', 'admin'); await a.fill('input[type=password]', 'admin1234');
  await a.click('button:has-text("Entrar")');
  await a.waitForSelector('text=Mesas con cuenta abierta');
  // Colocar las mesas del salón como en un local real.
  await a.evaluate(async () => {
    const tables = await fetch('/api/admin/tables').then((r) => r.json());
    const layout = { 1: [18, 30, 'square', 4], 2: [38, 30, 'square', 4], 3: [58, 30, 'round', 4], 4: [80, 30, 'rect', 6], R1: [30, 75, 'rect', 8] };
    for (const t of tables) {
      const l = layout[t.label];
      if (l) await fetch(`/api/admin/tables/${t.id}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ posX: l[0], posY: l[1], shape: l[2], seats: l[3] }) });
    }
  });
  await a.click('nav a:has-text("TPV")');
  await a.waitForSelector('text=¿Dónde vas a atender?');
  if (!(await a.locator('.chip.on:has-text("Plano")').count())) await a.click('.chip:has-text("Plano")');
  await a.waitForSelector('.floor-plan-table');
  await a.click('.chip:text-is("Salón")');
  // Sentar a 3 personas en la mesa 1 desde el plano.
  await a.click('.floor-plan-table[title^="Mesa 1 "]');
  await a.waitForSelector('text=Mesa 1 · nueva comanda');
  await a.click('button:has-text("Sentar grupo")');
  await a.click('.card:has-text("¿Cuántos comensales?") button:text-is("3")');
  await a.waitForSelector('.badge:has-text("3 comensales")');
  await a.click('button:has-text("← Cambiar ubicación")');
  // Otras dos mesas por API (una con cuenta y otra de 7 en una mesa de 6).
  await a.evaluate(async () => {
    const floor = await fetch('/api/service/floor').then((r) => r.json());
    const id = (l) => floor.tables.find((t) => t.label === l).id;
    const post = (u, b) => fetch(u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });
    await post(`/api/service/tables/${id('3')}/state`, { state: 'occupied', guests: 2 });
    await post(`/api/service/tables/${id('4')}/state`, { state: 'occupied', guests: 7 });
  });
  await a.reload();
  await a.waitForSelector('.floor-plan-table[title*="3 comensales"]');
  await a.waitForSelector('text=12 comensales');
  await a.screenshot({ path: `${OUT}/plano-1-sillas.png` });
  await a.click('.chip:has-text("Números")');
  await a.waitForSelector('.floor-plan-table');
  await a.screenshot({ path: `${OUT}/plano-2-numeros.png` });
  // Vista de lista con los comensales.
  await a.click('.chip:text-is("Lista")');
  await a.waitForSelector('.table-tile:has-text("3/4 pers.")');
  await a.click('.chip:text-is("Plano")');
  // PDA en el móvil: el plano se desplaza a lo ancho.
  const m = await (await browser.newContext({ locale: 'es-ES', viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })).newPage(); watch(m);
  await m.goto('http://localhost:3000/personal');
  await m.fill('input >> nth=0', 'demo'); await m.fill('input >> nth=1', 'camarero-1'); await m.fill('input[type=password]', '1111');
  await m.click('button:has-text("Entrar")');
  await m.waitForSelector('button:has-text("Fichar entrada"), h2:has-text("¿Dónde vas a atender?")');
  if (await m.locator('button:has-text("Fichar entrada")').count()) await m.click('button:has-text("Fichar entrada")');
  await m.waitForSelector('.floor-plan-table');
  await m.click('.chip:text-is("Salón")');
  await m.screenshot({ path: `${OUT}/plano-3-pda.png` });
  await browser.close();
  if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
  console.log('Plano de sala OK');
})().catch((e) => { console.error(e); process.exit(1); });
