import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { sql } from '../src/db.js';
import { migrate } from '../src/migrate.js';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/auth.js';
import { resetRateLimits } from '../src/ratelimit.js';

let app: FastifyInstance;
let admin: string;
let gestor: string;
let est: string;
let other: string;
let seq = 0;
const cookieOf = (r: { headers: Record<string, unknown> }) => String(r.headers['set-cookie']).split(';')[0];
const call = (c: string, method: string, url: string, payload?: object) => app.inject({ method: method as 'POST', url, payload, headers: { cookie: c } });

/** Un pedido cobrado en efectivo: deja cuenta, pedido, cobro, ticket y caja. */
async function sale(table: string, product: string) {
  const o = (await call(admin, 'POST', '/api/service/orders', { clientRequestId: `d-${Date.now()}-${++seq}`, target: { tableId: table }, items: [{ productId: product, qty: 2 }] })).json();
  const r = await call(admin, 'POST', `/api/service/accounts/${o.accountId}/payments`, { idempotencyKey: `p-${Date.now()}-${++seq}`, method: 'cash', amountCents: 300 });
  expect(r.statusCode, r.body).toBe(200);
  return r.json();
}

beforeAll(async () => {
  await sql.unsafe('drop schema public cascade; create schema public;');
  await migrate();
  app = await buildApp();
});
afterAll(async () => { await app.close(); await sql.end(); });

beforeEach(async () => {
  resetRateLimits();
  await sql.unsafe('truncate establishments, users cascade');
  [{ id: est }] = await sql`insert into establishments (slug, name, settings) values ('tardeo', 'El Tardeo', '{"blockPaymentUntilDelivered": false}') returning id`;
  [{ id: other }] = await sql`insert into establishments (slug, name) values ('otro', 'Otro local') returning id`;
  await sql`insert into users (establishment_id, username, name, password_hash, role) values (${est}, 'admin', 'Admin', ${await hashPassword('secreto123')}, 'admin')`;
  await sql`insert into users (username, name, password_hash, role) values ('gestor', 'Gestor', ${await hashPassword('gestor-1234')}, 'superadmin')`;
  admin = cookieOf(await app.inject({ method: 'POST', url: '/api/auth/login', payload: { username: 'admin', password: 'secreto123' } }));
  gestor = cookieOf(await app.inject({ method: 'POST', url: '/api/auth/login', payload: { username: 'gestor', password: 'gestor-1234' } }));
});

describe('borrar datos de prueba de un local', () => {
  it('borra ventas, tickets y caja; conserva carta, mesas y personal; la numeración vuelve a empezar', async () => {
    const [t] = await sql`insert into tables (establishment_id, label) values (${est}, 'T01') returning id`;
    const [p] = await sql`insert into products (establishment_id, name, price_cents) values (${est}, 'Caña', 150) returning id`;
    const [item] = await sql`insert into stock_items (establishment_id, product_id, name, unit, stock) values (${est}, ${p.id}, 'Caña', 'ud', 100) returning id`;
    // Datos de otro local que no deben tocarse.
    const [t2] = await sql`insert into tables (establishment_id, label) values (${other}, '1') returning id`;
    const [a2] = await sql`insert into accounts (establishment_id, table_id) values (${other}, ${t2.id}) returning id`;
    await call(admin, 'POST', '/api/cash/open', { floatCents: 5000 });
    await sale(t.id, p.id);
    const first = await sale(t.id, p.id);
    expect((await sql`select number from documents where id = ${first.documentId}`)[0].number).toBe(2);

    // Solo el gestor.
    expect((await call(admin, 'GET', `/api/platform/establishments/${est}/test-data`)).statusCode).toBe(403);
    const info = (await call(gestor, 'GET', `/api/platform/establishments/${est}/test-data`)).json();
    expect(info.counts).toMatchObject({ accounts: 2, invoices: 2, payments: 2, cash_sessions: 1 });
    // Hay que escribir el nombre del local.
    expect((await call(gestor, 'POST', `/api/platform/establishments/${est}/reset-test-data`, { confirmName: 'Tardeo' })).json().error).toBe('confirm');

    const r = await call(gestor, 'POST', `/api/platform/establishments/${est}/reset-test-data`, { confirmName: 'el tardeo' });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toMatchObject({ live: true, deleted: { invoices: 2 } });
    const after = (await call(gestor, 'GET', `/api/platform/establishments/${est}/test-data`)).json();
    expect(after.counts).toMatchObject({ accounts: 0, orders: 0, invoices: 0, payments: 0, cash_sessions: 0, print_jobs: 0 });
    expect(after.liveSince).toBeTruthy();
    // Se conserva la configuración y el otro local.
    expect((await sql`select count(*)::int as n from products where establishment_id = ${est}`)[0].n).toBe(1);
    expect((await sql`select physical_state from tables where id = ${t.id}`)[0].physical_state).toBe('free');
    expect((await sql`select stock::int as s from stock_items where id = ${item.id}`)[0].s).toBe(100);
    expect((await sql`select count(*)::int as n from accounts where id = ${a2.id}`)[0].n).toBe(1);
    expect((await sql`select action from audit_log where establishment_id = ${est}`).map((x) => x.action)).toEqual(['establishment.reset_test_data']);

    // Ya en marcha: el primer ticket real es el 1 y no se puede volver a borrar.
    await call(admin, 'POST', '/api/cash/open', { floatCents: 5000 });
    const real = await sale(t.id, p.id);
    expect((await sql`select number from documents where id = ${real.documentId}`)[0].number).toBe(1);
    expect((await call(gestor, 'POST', `/api/platform/establishments/${est}/reset-test-data`, { confirmName: 'El Tardeo' })).json().error).toBe('live');
    // Ni volver a modo de prueba, porque ya hay facturas reales.
    expect((await call(gestor, 'POST', `/api/platform/establishments/${est}/live`, { live: false })).json().error).toBe('has_invoices');
  });

  it('se puede borrar sin marcarlo en marcha y volver a borrar más tarde', async () => {
    const [t] = await sql`insert into tables (establishment_id, label) values (${est}, 'T01') returning id`;
    const [p] = await sql`insert into products (establishment_id, name, price_cents) values (${est}, 'Caña', 150) returning id`;
    await sale(t.id, p.id);
    const r = await call(gestor, 'POST', `/api/platform/establishments/${est}/reset-test-data`, { confirmName: 'El Tardeo', goLive: false });
    expect(r.json().live).toBe(false);
    await sale(t.id, p.id);
    expect((await call(gestor, 'POST', `/api/platform/establishments/${est}/reset-test-data`, { confirmName: 'El Tardeo', goLive: false })).statusCode).toBe(200);
  });
});

describe('Gestor dentro de un local', () => {
  it('«/me» devuelve el local elegido (nombre, enlace y logotipo)', async () => {
    const [img] = await sql`insert into images (establishment_id, kind, mime, bytes, data) values (${est}, 'logo', 'image/png', 1, ${Buffer.from([0])}) returning id`;
    await sql`update establishments set logo_image_id = ${img.id} where id = ${est}`;
    const sinLocal = (await call(gestor, 'GET', '/api/auth/me')).json();
    expect(sinLocal.establishment).toBeNull();
    const r = await app.inject({ method: 'GET', url: '/api/auth/me', headers: { cookie: gestor, 'x-establishment-id': est } });
    expect(r.json().establishment).toMatchObject({ id: est, slug: 'tardeo', name: 'El Tardeo', logo_url: `/api/img/${img.id}` });
    // Un administrador sigue viendo siempre su propio local, aunque mande otra cabecera.
    const a = await app.inject({ method: 'GET', url: '/api/auth/me', headers: { cookie: admin, 'x-establishment-id': other } });
    expect(a.json().establishment.id).toBe(est);
  });
});
