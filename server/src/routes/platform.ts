import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { sql } from '../db.js';
import { actorLabel, hashPassword, requireActor } from '../auth.js';
import { conflict, forbidden, notFound } from '../errors.js';
import { parse } from '../validate.js';
import { audit } from '../services/audit.js';
import { resetTestData, testDataCounts } from '../services/testData.js';

/** Funciones que se contratan por local. Configuración, mesas, personal, jornada y textos legales van siempre incluidos. */
export const FEATURES = ['tpv', 'pda', 'kitchen', 'bar', 'menu', 'cash', 'reservations', 'loyalty', 'stock', 'online'] as const;

function requireSuper(req: FastifyRequest) {
  const a = requireActor(req);
  if (a.kind !== 'user' || a.role !== 'superadmin') throw forbidden();
  return a;
}

/** Panel del gestor general de Loryand: alta de establecimientos y funciones contratadas. */
export default async function platformRoutes(app: FastifyInstance) {
  app.get('/api/platform/establishments', async (req) => {
    requireSuper(req);
    return sql`select e.id, e.slug, e.name, e.features, e.active, e.created_at, e.live_since,
                      (select count(*)::int from tables t where t.establishment_id = e.id and t.active) as active_tables
               from establishments e order by e.name`;
  });

  app.post('/api/platform/establishments', async (req) => {
    const a = requireSuper(req);
    const b = parse(z.object({
      name: z.string().min(1).max(120),
      slug: z.string().min(2).max(40).regex(/^[a-z0-9-]+$/, 'solo minúsculas, números y guiones'),
      admin: z.object({ name: z.string().min(1), username: z.string().min(3).max(40), password: z.string().min(8), email: z.string().trim().toLowerCase().email('Correo no válido').max(120).optional() }),
      features: z.array(z.enum(FEATURES)).default([...FEATURES]),
    }), req.body);
    return sql.begin(async (tx) => {
      const [dup] = await tx`select 1 from establishments where slug = ${b.slug}`;
      if (dup) throw conflict('slug_taken', 'Ese identificador ya existe');
      const [u] = await tx`select 1 from users where lower(username) = lower(${b.admin.username})`;
      if (u) throw conflict('username_taken', 'Ese usuario ya existe');
      const [e] = await tx`insert into establishments (name, slug, features) values (${b.name}, ${b.slug}, ${b.features}) returning *`;
      await tx`insert into users (establishment_id, username, name, password_hash, role, email)
               values (${e.id}, ${b.admin.username}, ${b.admin.name}, ${await hashPassword(b.admin.password)}, 'admin', ${b.admin.email ?? null})`;
      await audit(tx, e.id, actorLabel(a), 'establishment.create', { slug: b.slug });
      return e;
    });
  });

  app.patch('/api/platform/establishments/:id', async (req) => {
    const a = requireSuper(req);
    const { id } = parse(z.object({ id: z.string().uuid() }), req.params);
    const b = parse(z.object({ features: z.array(z.enum(FEATURES)), active: z.boolean(), name: z.string().min(1) }).partial(), req.body);
    const [e] = await sql`update establishments set ${sql(b as Record<string, unknown>)} where id = ${id} returning *`;
    if (!e) throw notFound('Establecimiento');
    await sql.begin((tx) => audit(tx, id, actorLabel(a), 'establishment.platform_update', b));
    return e;
  });

  // ---------- Datos de prueba y puesta en marcha ----------
  const estId = z.object({ id: z.string().uuid() });

  app.get('/api/platform/establishments/:id/test-data', async (req) => {
    requireSuper(req);
    const { id } = parse(estId, req.params);
    const [e] = await sql`select id, name, live_since from establishments where id = ${id}`;
    if (!e) throw notFound('Establecimiento');
    return { name: e.name, liveSince: e.live_since, counts: await testDataCounts(sql, id) };
  });

  /** Borra los datos de prueba de un local que aún no ha empezado a trabajar. */
  app.post('/api/platform/establishments/:id/reset-test-data', async (req) => {
    const a = requireSuper(req);
    const { id } = parse(estId, req.params);
    const b = parse(z.object({
      confirmName: z.string().max(120),
      reservations: z.boolean().default(true),
      timesheet: z.boolean().default(true),
      customers: z.boolean().default(false),
      goLive: z.boolean().default(true),
    }), req.body);
    return resetTestData(id, b.confirmName, b, actorLabel(a));
  });

  /** Marcar (o desmarcar) que el local ya trabaja de verdad. Desmarcarlo solo si aún no hay facturas desde entonces. */
  app.post('/api/platform/establishments/:id/live', async (req) => {
    const a = requireSuper(req);
    const { id } = parse(estId, req.params);
    const { live } = parse(z.object({ live: z.boolean() }), req.body);
    return sql.begin(async (tx) => {
      const [e] = await tx`select id, live_since from establishments where id = ${id} for update`;
      if (!e) throw notFound('Establecimiento');
      if (!live && e.live_since) {
        const [real] = await tx`select 1 from documents where establishment_id = ${id} and type <> 'proforma' and created_at >= ${e.live_since} limit 1`;
        if (real) throw conflict('has_invoices', 'Este local ya ha emitido facturas desde que empezó a trabajar: no se puede volver a modo de prueba');
      }
      const [u] = await tx`update establishments set live_since = ${live ? (e.live_since ?? new Date()) : null} where id = ${id} returning live_since`;
      await audit(tx, id, actorLabel(a), live ? 'establishment.go_live' : 'establishment.back_to_test', {});
      return { liveSince: u.live_since };
    });
  });
}
