import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { sql } from '../src/db.js';
import { migrate } from '../src/migrate.js';
import { buildApp } from '../src/app.js';
import { hashPassword, pinLookup } from '../src/auth.js';
import { resetRateLimits } from '../src/ratelimit.js';
import { documentTicket, encode } from '../src/services/escpos.js';

let app: FastifyInstance;
let admin: string;
let waiter: string;
let cana: string;
let tapa: string;
const T: Record<string, string> = {};
let seq = 0;
const cookieOf = (r: { headers: Record<string, unknown> }) => String(r.headers['set-cookie']).split(';')[0];
const call = (c: string, method: string, url: string, payload?: object) => app.inject({ method: method as 'POST', url, payload, headers: { cookie: c } });
const order = async (table: string, items: Array<{ productId: string; qty: number }>) =>
  { const r = await call(admin, "POST", "/api/service/orders", { clientRequestId: `a-${Date.now()}-${++seq}`, target: { tableId: T[table] }, items }); expect(r.statusCode, r.body).toBe(200); return r.json().accountId as string; };
const account = async (id: string) => (await call(admin, 'GET', `/api/service/accounts/${id}`)).json();
const pay = async (id: string, method: string, amountCents: number) => {
  const r = await call(admin, 'POST', `/api/service/accounts/${id}/payments`, { idempotencyKey: `pago-${Date.now()}-${++seq}`, method, amountCents });
  expect(r.statusCode, r.body).toBe(200);
  return r.json();
};

beforeAll(async () => {
  await sql.unsafe('drop schema public cascade; create schema public;');
  await migrate();
  app = await buildApp();
});
afterAll(async () => { await app.close(); await sql.end(); });

beforeEach(async () => {
  resetRateLimits();
  await sql.unsafe('truncate establishments, users cascade');
  const [e] = await sql`insert into establishments (slug, name, tax_id, settings) values ('demo', 'Demo', 'B12345674', '{"blockPaymentUntilDelivered": false}') returning id`;
  await sql`insert into users (establishment_id, username, name, password_hash, role) values (${e.id}, 'admin', 'Admin', ${await hashPassword('secreto123')}, 'admin')`;
  await sql`insert into waiters (establishment_id, code, name, pin_hash, pin_lookup) values (${e.id}, 1, 'Ana', ${await hashPassword('1234')}, ${pinLookup(e.id, '1234')})`;
  for (const l of ['1', '2']) T[l] = (await sql`insert into tables (establishment_id, label) values (${e.id}, ${l}) returning id`)[0].id;
  cana = (await sql`insert into products (establishment_id, name, price_cents, vat_rate, destination) values (${e.id}, 'Caña', 150, 10, 'bar') returning id`)[0].id;
  tapa = (await sql`insert into products (establishment_id, name, price_cents, vat_rate) values (${e.id}, 'Tapa', 300, 10) returning id`)[0].id;
  admin = cookieOf(await app.inject({ method: 'POST', url: '/api/auth/login', payload: { username: 'admin', password: 'secreto123' } }));
  waiter = cookieOf(await app.inject({ method: 'POST', url: '/api/auth/waiter', payload: { establishment: 'demo', username: 'camarero-1', pin: '1234', clockIn: true } }));
});

describe('cerrar una cuenta sin cobrar', () => {
  it('impago: el cliente se fue; sin factura, la mesa queda por limpiar y cuenta en la caja', async () => {
    await call(admin, 'POST', '/api/cash/open', { floatCents: 5000 });
    const acc = await order('1', [{ productId: cana, qty: 2 }, { productId: tapa, qty: 1 }]);
    // Un camarero no puede: lo decide el encargado.
    expect((await call(waiter, 'POST', `/api/service/accounts/${acc}/close-unpaid`, { reason: 'impago', note: 'se fueron' })).statusCode).toBe(403);
    expect((await call(admin, 'POST', `/api/service/accounts/${acc}/close-unpaid`, { reason: 'impago' })).json().error).toBe('note_required');
    const r = await call(admin, 'POST', `/api/service/accounts/${acc}/close-unpaid`, { reason: 'impago', note: 'Se fueron sin pagar' });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json().unpaidCents).toBe(600);
    const a = await account(acc);
    expect(a).toMatchObject({ status: 'cancelled', closeReason: 'impago', unpaidCents: 600 });
    expect((await sql`select count(*)::int as n from documents where account_id = ${acc}`)[0].n).toBe(0);
    expect((await sql`select physical_state from tables where id = ${T['1']}`)[0].physical_state).toBe('dirty');
    const cash = (await call(admin, 'GET', '/api/cash/current')).json().summary;
    expect(cash).toMatchObject({ unpaidCents: 600, invitationsCents: 0, expectedCashCents: 5000 });
    // Ya no se puede cobrar ni volver a cerrar.
    expect((await call(admin, 'POST', `/api/service/accounts/${acc}/close-unpaid`, { reason: 'invitacion' })).json().error).toBe('account_closed');
  });

  it('invitación de toda la cuenta: no hace falta motivo y la mesa sigue ocupada', async () => {
    const acc = await order('1', [{ productId: cana, qty: 1 }]);
    const r = await call(admin, 'POST', `/api/service/accounts/${acc}/close-unpaid`, { reason: 'invitacion' });
    expect(r.statusCode, r.body).toBe(200);
    expect((await sql`select physical_state from tables where id = ${T['1']}`)[0].physical_state).toBe('paid_occupied');
    const s = (await call(admin, 'GET', `/api/reports/sales?from=2000-01-01&to=2100-01-01`)).json();
    expect(s.losses).toMatchObject({ invitationsCents: 150, unpaidCents: 0 });
    expect(s.losses.detail[0]).toMatchObject({ kind: 'Invitación (cuenta entera)', cents: 150 });
  });
});

describe('invitar productos sueltos', () => {
  it('descuenta lo invitado y sale en el ticket como «Invitación»', async () => {
    const acc = await order('1', [{ productId: cana, qty: 2 }, { productId: tapa, qty: 1 }]);
    const a0 = await account(acc);
    const canaItem = a0.items.find((i: { name: string }) => i.name === 'Caña').id;
    const r = await call(admin, 'POST', `/api/service/accounts/${acc}/invite`, { items: [{ itemId: canaItem, qty: 2 }] });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toMatchObject({ totalCents: 300, pendingCents: 300 });
    // No se puede invitar dos veces la misma unidad, ni toda la cuenta por esta vía.
    expect((await call(admin, 'POST', `/api/service/accounts/${acc}/invite`, { items: [{ itemId: canaItem, qty: 1 }] })).json().error).toBe('already_invited');
    const tapaItem = a0.items.find((i: { name: string }) => i.name === 'Tapa').id;
    expect((await call(admin, 'POST', `/api/service/accounts/${acc}/invite`, { items: [{ itemId: tapaItem, qty: 1 }] })).json().error).toBe('whole_account');
    const paid = await pay(acc, 'cash', 300);
    const [doc] = await sql`select * from documents where id = ${paid.documentId}`;
    expect(doc.total_cents).toBe(300);
    expect(doc.payload.discounts).toEqual([{ label: 'Invitación: 2 x Caña', amountCents: 300 }]);
    expect(documentTicket(doc).includes(Buffer.from(encode('Invitación: 2')))).toBe(true);
    const cash = (await call(admin, 'GET', '/api/reports/sales?from=2000-01-01&to=2100-01-01')).json();
    expect(cash.losses.invitationsCents).toBe(300);
  });
});

describe('anular una factura ya emitida', () => {
  it('impago con tarjeta: factura rectificativa en negativo, cobro devuelto y la venta deja de contar', async () => {
    await call(admin, 'POST', '/api/cash/open', { floatCents: 0 });
    const acc = await order('1', [{ productId: cana, qty: 2 }, { productId: tapa, qty: 1 }]);
    const paid = await pay(acc, 'card', 600);
    expect((await call(waiter, 'POST', `/api/service/documents/${paid.documentId}/void`, { reason: 'impago', note: 'Tarjeta rechazada' })).statusCode).toBe(403);
    expect((await call(admin, 'POST', `/api/service/documents/${paid.documentId}/void`, { reason: 'impago' })).json().error).toBe('note_required');
    const r = await call(admin, 'POST', `/api/service/documents/${paid.documentId}/void`, { reason: 'impago', note: 'Tarjeta rechazada' });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json().reopened).toBe(false);
    const [orig] = await sql`select status from documents where id = ${paid.documentId}`;
    expect(orig.status).toBe('voided');
    const [rect] = await sql`select * from documents where id = ${r.json().rectifying.id}`;
    expect(rect).toMatchObject({ type: 'rectifying', number: 1, total_cents: -600, rectifies_id: paid.documentId });
    expect(rect.series).toMatch(/^R\d{4}$/);
    expect(rect.payload.lines.map((l: { qty: number }) => l.qty).sort()).toEqual([-1, -2]);
    expect(rect.payload.vat[0]).toMatchObject({ rate: 10, totalCents: -600 });
    expect(rect.payload.payments).toEqual([{ method: 'card', amountCents: -600 }]);
    const ticket = documentTicket(rect).toString('latin1');
    expect(ticket).toContain('FACTURA RECTIFICATIVA');
    expect(ticket).toContain('Rectifica a: T');
    // No se anula dos veces.
    expect((await call(admin, 'POST', `/api/service/documents/${paid.documentId}/void`, { reason: 'impago', note: 'x' })).json().error).toBe('already_voided');
    const a = await account(acc);
    expect(a).toMatchObject({ status: 'cancelled', closeReason: 'impago', paidCents: 0 });
    const cash = (await call(admin, 'GET', '/api/cash/current')).json().summary;
    expect(cash.byMethod.card).toEqual({ count: 1, cents: 0 });
    expect(cash.voided).toEqual({ count: 1, cents: 600 });
    expect(cash.unpaidCents).toBe(600);
    expect(cash.vat.every((v: { totalCents: number }) => v.totalCents === 0)).toBe(true);
    const s = (await call(admin, 'GET', '/api/reports/sales?from=2000-01-01&to=2100-01-01')).json();
    expect(s.kpi).toMatchObject({ tickets: 0, total_cents: 0 });
    expect(s.losses.voided).toEqual({ count: 1, cents: 600 });
  });

  it('cobro erróneo: se anula, la cuenta se reabre y se vuelve a cobrar bien', async () => {
    await call(admin, 'POST', '/api/cash/open', { floatCents: 1000 });
    const acc = await order('1', [{ productId: tapa, qty: 1 }]);
    const first = await pay(acc, 'card', 300);
    const r = await call(admin, 'POST', `/api/service/documents/${first.documentId}/void`, { reason: 'error', note: 'Era en efectivo' });
    expect(r.json().reopened).toBe(true);
    expect(await account(acc)).toMatchObject({ status: 'open', pendingCents: 300 });
    const again = await pay(acc, 'cash', 300);
    const [doc] = await sql`select * from documents where id = ${again.documentId}`;
    expect(doc.payload.payments.map((p: { method: string; amountCents: number }) => [p.method, p.amountCents])).toEqual([['cash', 300]]);
    const cash = (await call(admin, 'GET', '/api/cash/current')).json().summary;
    expect(cash).toMatchObject({ expectedCashCents: 1300, unpaidCents: 0 });
    expect(cash.byMethod.card.cents).toBe(0);
    expect(cash.vat).toEqual([{ rate: 10, baseCents: 273, vatCents: 27, totalCents: 300 }]);
  });

  it('cuenta dividida: se anula solo la parte de una persona', async () => {
    const acc = await order('2', [{ productId: cana, qty: 2 }]);
    const a0 = await account(acc);
    const item = a0.items[0].id;
    const part = await call(admin, 'POST', `/api/service/accounts/${acc}/payments`, { idempotencyKey: `p-${++seq}-${Date.now()}`, method: 'card', amountCents: 150, items: [{ itemId: item, qty: 1 }] });
    const partDoc = part.json().documentIds[0];
    const rest = await pay(acc, 'cash', 150);
    expect(rest.documentId).toBeTruthy();
    const r = await call(admin, 'POST', `/api/service/documents/${partDoc}/void`, { reason: 'impago', note: 'No pagó su parte' });
    expect(r.statusCode, r.body).toBe(200);
    expect((await sql`select total_cents from documents where id = ${r.json().rectifying.id}`)[0].total_cents).toBe(-150);
    // La otra parte sigue cobrada.
    expect(await account(acc)).toMatchObject({ status: 'paid', paidCents: 150 });
  });
});
