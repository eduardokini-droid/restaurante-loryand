import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { sql } from '../src/db.js';
import { migrate } from '../src/migrate.js';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/auth.js';
import { resetRateLimits } from '../src/ratelimit.js';

let app: FastifyInstance;
const cookieOf = (r: { headers: Record<string, unknown> }) => String(r.headers['set-cookie']).split(';')[0];

beforeAll(async () => {
  await sql.unsafe('drop schema public cascade; create schema public;');
  await migrate();
  app = await buildApp();
});
afterAll(async () => { await app.close(); await sql.end(); });

describe('Platos fuera de carta', () => {
  it('se marcan en la carta y llegan al camarero y al cliente', async () => {
    resetRateLimits();
    const [e] = await sql`insert into establishments (slug, name) values ('fc', 'Fuera de carta') returning id`;
    await sql`insert into users (establishment_id, username, name, password_hash, role) values (${e.id}, 'admin', 'Admin', ${await hashPassword('secreto123')}, 'admin')`;
    const [t] = await sql`insert into tables (establishment_id, label) values (${e.id}, '1') returning qr_token`;
    const admin = cookieOf(await app.inject({ method: 'POST', url: '/api/auth/login', payload: { username: 'admin', password: 'secreto123' } }));
    const call = (method: string, url: string, payload?: object) => app.inject({ method: method as 'POST', url, payload, headers: { cookie: admin } });

    const normal = (await call('POST', '/api/admin/products', { name: 'Croquetas', priceCents: 900 })).json();
    expect(normal.off_menu).toBe(false);
    const especial = (await call('POST', '/api/admin/products', { name: 'Atún rojo', priceCents: 2200, offMenu: true })).json();
    expect(especial.off_menu).toBe(true);

    const pda = (await call('GET', '/api/service/menu')).json();
    expect(pda.products.find((p: any) => p.id === especial.id).off_menu).toBe(true);
    const cliente = (await app.inject({ method: 'GET', url: `/api/public/table/${t.qr_token}` })).json();
    expect(cliente.products.filter((p: any) => p.off_menu).map((p: any) => p.name)).toEqual(['Atún rojo']);

    // Al día siguiente se desmarca y deja de salir como fuera de carta.
    const r = await call('PATCH', `/api/admin/products/${especial.id}`, { offMenu: false });
    expect(r.json().off_menu).toBe(false);
    const despues = (await app.inject({ method: 'GET', url: `/api/public/table/${t.qr_token}` })).json();
    expect(despues.products.some((p: any) => p.off_menu)).toBe(false);
  });
});
