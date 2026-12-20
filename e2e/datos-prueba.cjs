// Prueba en navegador: el gestor borra los datos de prueba de un local y lo deja en marcha.
// Uso: node e2e/datos-prueba.cjs <carpeta-para-capturas>
const { chromium } = require('playwright');
const OUT = process.argv[2];
(async () => {
  const browser = await chromium.launch();
  const errors = [];
  try {
    const p = await (await browser.newContext({ locale: 'es-ES', viewport: { width: 1280, height: 900 } })).newPage();
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('console', (m) => m.type() === 'error' && !/status of 40[0-9]/.test(m.text()) && errors.push(m.text()));
    // Una venta de prueba como administrador del local.
    await p.goto('http://localhost:3000/gestion');
    await p.fill('input[autocomplete=username]', 'admin'); await p.fill('input[type=password]', 'admin1234');
    await p.click('button:has-text("Entrar")');
    await p.waitForSelector('nav');
    const venta = await p.evaluate(async () => {
      const menu = await fetch('/api/service/menu').then((r) => r.json());
      const prod = (menu.products ?? menu).find((x) => /Caña/.test(x.name));
      const r = await fetch('/api/service/quick-sale', { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ clientRequestId: `qs-${Date.now()}`, items: [{ productId: prod.id, qty: 1 }], method: 'card' }) });
      return r.status;
    });
    await p.evaluate(() => fetch('/api/auth/logout', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }));
    // El gestor.
    await p.goto('http://localhost:3000/gestion');
    await p.fill('input[autocomplete=username]', 'gestor'); await p.fill('input[type=password]', 'gestor1234');
    await p.click('button:has-text("Entrar")');
    await p.waitForSelector('tr:has-text("Casa Demo")');
    const antes = await p.locator('tr:has-text("Casa Demo")').textContent();
    await p.click('tr:has-text("Casa Demo") button:has-text("Datos de prueba")');
    await p.waitForSelector('.modal:has-text("Tickets y facturas")');
    const resumen = await p.locator('.modal').textContent();
    await p.fill('.modal label:has-text("escribe el nombre del local") input', 'Casa Demo');
    await p.screenshot({ path: `${OUT}/dp-1-borrar.png` });
    await p.click('.modal button:has-text("Borrar datos de prueba")');
    await p.waitForSelector('text=Datos de prueba borrados');
    await p.click('.modal button:has-text("Cerrar")');
    await p.waitForSelector('tr:has-text("Casa Demo") .badge:has-text("En marcha")');
    await p.screenshot({ path: `${OUT}/dp-2-en-marcha.png` });
    await p.click('tr:has-text("Casa Demo") button:has-text("Puesta en marcha")');
    const enMarcha = await p.locator('.modal').textContent();
    console.log(JSON.stringify({
      venta, estabaEnPruebas: antes.includes('En pruebas'), habiaTickets: /Tickets y facturas[1-9]/.test(resumen),
      ahoraEnMarcha: enMarcha.includes('ya no se pueden borrar'), errors,
    }, null, 1));
  } finally { await browser.close(); }
})().catch((e) => { console.error('FALLO:', e.message); process.exit(1); });
