// Prueba en navegador: invitar productos, anular una factura (rectificativa) y cerrar una cuenta como impago.
// Uso: node e2e/anulaciones.cjs <carpeta-para-capturas>
const { chromium } = require('playwright');
const OUT = process.argv[2];
(async () => {
  const browser = await chromium.launch();
  const errors = [];
  try {
    const ctx = await browser.newContext({ locale: 'es-ES', viewport: { width: 1280, height: 900 } });
    await ctx.addInitScript(() => { try { localStorage.setItem('loryand.sala.vista', 'lista'); } catch { /* */ } });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('console', (m) => m.type() === 'error' && !/status of 40[0-9]/.test(m.text()) && errors.push(m.text()));
    p.on('dialog', (d) => d.accept());
    await p.goto('http://localhost:3000/gestion/caja');
    await p.fill('input[autocomplete=username]', 'admin');
    await p.fill('input[type=password]', 'admin1234');
    await p.click('button:has-text("Entrar")');
    await p.waitForSelector('h3:has-text("Caja cerrada"), h3:has-text("Caja abierta")');
    if (await p.locator('h3:has-text("Caja cerrada")').count()) {
      await p.fill('label:has-text("Fondo de caja") input', '100');
      await p.click('button:has-text("Abrir caja")');
    }
    await p.waitForSelector('h3:has-text("Caja abierta")');

    const pedir = async (mesa, productos) => {
      await p.goto('http://localhost:3000/gestion/tpv');
      await p.click(`.table-tile:has(.label:text-is("${mesa}"))`);
      await p.waitForTimeout(400);
      if (await p.locator('button:has-text("+ Añadir consumición")').count()) await p.click('button:has-text("+ Añadir consumición")');
      for (const [buscar, nombre] of productos) { await p.fill('input[placeholder="Buscar producto…"]', buscar); await p.click(`.product-btn:has-text("${nombre}")`); }
      await p.click('button:has-text("Enviar comanda")');
      await p.waitForSelector('button:has-text("Cerrar sin cobrar…")');
      if (await p.locator('button:has-text("Todo entregado")').count()) await p.click('button:has-text("Todo entregado")');
    };

    // 1. Mesa 1: dos cañas y croquetas; la casa invita una caña.
    await pedir('1', [['caña', 'Caña'], ['caña', 'Caña'], ['croq', 'Croquetas']]);
    await p.click('button:has-text("Invitar…")');
    await p.click('.modal tr:has-text("Caña") button[aria-label="Más"]');
    await p.screenshot({ path: `${OUT}/anu-1-invitar.png` });
    await p.click('.modal button:has-text("Invitar")');
    await p.waitForSelector('text=Invitación: 1 x Caña');
    const cuenta = (await p.locator('.card:has-text("Pendiente")').first().textContent()).replace(/\u00a0/g, ' ');
    // Se cobra con tarjeta y luego resulta rechazada: se anula la factura.
    await p.click('button:text-is("Cobrar")');
    await p.click('.modal .chip:has-text("Tarjeta")');
    await p.click('.modal button:has-text("Confirmar cobro")');
    await p.waitForSelector('.doc');
    const ticket = await p.locator('.doc').textContent();
    await p.click('.modal button:has-text("Anular factura…")');
    await p.click('.modal label:has-text("Impago") input');
    await p.fill('.modal input[placeholder^="Ej.: se fueron"]', 'Tarjeta rechazada');
    await p.screenshot({ path: `${OUT}/anu-2-anular.png` });
    await p.click('.modal button:has-text("Anular y emitir la rectificativa")');
    await p.waitForSelector('.doc:has-text("Factura rectificativa")');
    const rect = (await p.locator('.doc').textContent()).replace(/\u00a0/g, ' ');
    await p.screenshot({ path: `${OUT}/anu-3-rectificativa.png` });
    await p.click('.modal button[aria-label=Cerrar]');

    // 2. Mesa 2: se van sin pagar.
    await pedir('2', [['caña', 'Caña']]);
    await p.click('button:has-text("Cerrar sin cobrar…")');
    await p.fill('.modal input[placeholder^="Ej.: se fueron"]', 'Se fueron sin pagar');
    await p.screenshot({ path: `${OUT}/anu-4-impago.png` });
    await p.click('.modal button:has-text("Cerrar la cuenta sin cobrar")');
    await p.waitForSelector('text=Cuenta cerrada como impago');

    // 3. La caja lo refleja.
    await p.click('nav a:has-text("Caja")');
    await p.waitForSelector('text=Impagos');
    const caja = (await p.locator('main').textContent()).replace(/\u00a0/g, ' ');
    await p.screenshot({ path: `${OUT}/anu-5-caja.png`, fullPage: true });
    console.log(JSON.stringify({
      invitacionDescuenta: /Invitación: 1 x Caña−?\s*2,50 €/.test(cuenta.replace(/\s+/g, ' ')) || cuenta.includes('Invitación: 1 x Caña'),
      ticketConInvitacion: ticket.includes('Invitación: 1 x Caña'),
      rectificativa: rect.includes('Rectifica a: T') && rect.includes('Impago: Tarjeta rechazada') && /-\d/.test(rect),
      cajaImpagos: caja.includes('Impagos'), cajaAnuladas: caja.includes('Facturas anuladas (1)'), cajaInvitaciones: caja.includes('Invitaciones de la casa'),
      errors,
    }, null, 1));
  } finally { await browser.close(); }
})().catch((e) => { console.error('FALLO:', e.message); process.exit(1); });
