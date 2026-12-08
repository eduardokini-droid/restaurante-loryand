import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { sql } from '../src/db.js';
import { migrate } from '../src/migrate.js';
import { buildApp } from '../src/app.js';
import { hashPassword, pinLookup } from '../src/auth.js';
import { resetRateLimits } from '../src/ratelimit.js';

let app: FastifyInstance;
let admin: string;
let waiter: string;
let product: string;
const T: Record<string, string> = {};
let seq = 0;
const cookieOf = (r: { headers: Record<string, unknown> }) => String(r.headers['set-cookie']).split(';')[0];
const call = (c: string, method: string, url: string, payload?: object) => app.inject({ method: method as 'POST', url, payload, headers: { cookie: c } });
const floor = async () => (await call(waiter, 'GET', '/api/service/floor')).json().tables as { label: string; guests: number | null; physical_state: string }[];
const guestsOf = async (label: string) => (await floor()).find((t) => t.label === label)?.guests ?? null;

beforeAll(async () => {
  await sql.unsafe('drop schema public cascade; create schema public;');
  await migrate();
  app = await buildApp();
});
afterAll(async () => { await app.close(); await sql.end(); });

beforeEach(async () => {
  resetRateLimits();
  await sql.unsafe('truncate establishments, users cascade');
  const [e] = await sql`insert into establishments (slug, name) values ('demo', 'Demo') returning id`;
  await sql`insert into users (establishment_id, username, name, password_hash, role) values (${e.id}, 'admin', 'Admin', ${await hashPassword('secreto123')}, 'admin')`;
  await sql`insert into waiters (establishment_id, code, name, pin_hash, pin_lookup) values (${e.id}, 1, 'Ana', ${await hashPassword('1234')}, ${pinLookup(e.id, '1234')})`;
  for (const [l, seats] of [['1', 4], ['2', 4], ['3', 2]] as const) {
    const [t] = await sql`insert into tables (establishment_id, label, seats) values (${e.id}, ${l}, ${seats}) returning id`;
    T[l] = t.id;
  }
  const [p] = await sql`insert into products (establishment_id, name, price_cents, vat_rate) values (${e.id}, 'Caña', 250, 10) returning id`;
  product = p.id;
  admin = cookieOf(await app.inject({ method: 'POST', url: '/api/auth/login', payload: { username: 'admin', password: 'secreto123' } }));
  waiter = cookieOf(await app.inject({ method: 'POST', url: '/api/auth/waiter', payload: { establishment: 'demo', username: 'camarero-1', pin: '1234', clockIn: true } }));
});

describe('comensales por mesa', () => {
  it('se indican al sentar, se cambian y se borran al levantarse', async () => {
    await call(waiter, 'POST', `/api/service/tables/${T['1']}/state`, { state: 'occupied', guests: 3 });
    expect(await guestsOf('1')).toBe(3);
    await call(waiter, 'POST', `/api/service/tables/${T['1']}/guests`, { guests: 4 });
    expect(await guestsOf('1')).toBe(4);
    const [occ] = await sql`select guests from table_occupancy where table_id = ${T['1']} and ended_at is null`;
    expect(occ.guests).toBe(4);
    await call(waiter, 'POST', `/api/service/tables/${T['1']}/state`, { state: 'dirty' });
    expect(await guestsOf('1')).toBeNull();
    // En una mesa libre no se pueden poner comensales sin sentarla.
    expect((await call(waiter, 'POST', `/api/service/tables/${T['2']}/guests`, { guests: 2 })).json().error).toBe('table_not_occupied');
  });

  it('se mantienen al cobrar y se van con la cuenta al cambiar de mesa', async () => {
    await call(waiter, 'POST', `/api/service/tables/${T['1']}/state`, { state: 'occupied', guests: 2 });
    const o = (await call(waiter, 'POST', '/api/service/orders', { clientRequestId: `g-${Date.now()}-${++seq}`, target: { tableId: T['1'] }, items: [{ productId: product, qty: 2 }] })).json();
    await call(waiter, 'POST', `/api/service/accounts/${o.accountId}/move`, { tableId: T['2'] });
    expect(await guestsOf('2')).toBe(2);
    expect(await guestsOf('1')).toBeNull();
    const acc = (await call(waiter, 'GET', `/api/service/accounts/${o.accountId}`)).json();
    await call(waiter, 'PATCH', '/api/service/items', { itemIds: acc.items.map((i: { id: string }) => i.id), status: 'delivered' });
    const pay = await call(waiter, 'POST', `/api/service/accounts/${o.accountId}/payments`, { idempotencyKey: `pago-${Date.now()}-${seq}`, method: 'cash', amountCents: acc.totalCents });
    expect(pay.statusCode, pay.body).toBe(200);
    const t2 = (await floor()).find((t) => t.label === '2')!;
    expect(t2).toMatchObject({ physical_state: 'paid_occupied', guests: 2 });
  });

  it('un grupo de la lista de espera en mesas unidas se reparte por plazas', async () => {
    const [e] = await sql`select id from establishments`;
    const [g] = await sql`insert into waitlist (establishment_id, name, party_size, status, table_ids) values (${e.id}, 'Grupo', 7, 'notified', ${[T['1'], T['3']]}) returning id`;
    expect((await call(waiter, 'POST', `/api/waitlist/${g.id}/seat`)).statusCode).toBe(200);
    expect(await guestsOf('1')).toBe(4);
    expect(await guestsOf('3')).toBe(3); // la última mesa recoge lo que sobra (se han juntado sillas)
  });

  it('una reserva sentada pone sus comensales', async () => {
    const date = new Date(Date.now() + 3600_000).toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' });
    const r = (await call(admin, 'POST', '/api/reservations', { name: 'Gil', partySize: 3, date, time: '23:30', tableIds: [T['2']] })).json();
    expect((await call(admin, 'PATCH', `/api/reservations/${r.id}`, { status: 'seated' })).statusCode).toBe(200);
    expect(await guestsOf('2')).toBe(3);
  });
});

describe('borrar mesas', () => {
  it('se borra una mesa creada por error, pero no una con cuentas', async () => {
    const [e] = await sql`select id from establishments`;
    await sql`insert into waitlist (establishment_id, name, party_size, table_ids) values (${e.id}, 'Grupo', 6, ${[T['2'], T['3']]})`;
    const del = await call(admin, 'DELETE', `/api/admin/tables/${T['3']}`);
    expect(del.statusCode, del.body).toBe(200);
    expect((await sql`select 1 from tables where id = ${T['3']}`).length).toBe(0);
    const [w] = await sql`select table_ids from waitlist`;
    expect(w.table_ids).toEqual([T['2']]);
    await call(waiter, 'POST', '/api/service/orders', { clientRequestId: `b-${Date.now()}-${++seq}`, target: { tableId: T['1'] }, items: [{ productId: product, qty: 1 }] });
    const used = await call(admin, 'DELETE', `/api/admin/tables/${T['1']}`);
    expect(used.statusCode).toBe(409);
    expect(used.json().error).toBe('table_has_history');
    // Un camarero no puede borrar mesas.
    expect((await call(waiter, 'DELETE', `/api/admin/tables/${T['2']}`)).statusCode).toBeGreaterThanOrEqual(401);
  });
});
