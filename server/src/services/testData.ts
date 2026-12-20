import { sql, type Tx } from '../db.js';
import { conflict, notFound } from '../errors.js';
import { audit } from './audit.js';

/**
 * Datos de prueba de un local (antes de abrir): ventas, tickets, caja, impresiones…
 * Se conservan la carta, las mesas, el plano, el personal, las impresoras, el logotipo y los datos del negocio,
 * y también la facturación de Loryand al local (contrato, facturas y remesas).
 */
export async function testDataCounts(q: typeof sql | Tx, est: string) {
  const [c] = await q`
    select
      (select count(*)::int from accounts where establishment_id = ${est}) as accounts,
      (select count(*)::int from orders where establishment_id = ${est}) as orders,
      (select count(*)::int from documents where establishment_id = ${est} and type <> 'proforma') as invoices,
      (select min(created_at) from documents where establishment_id = ${est} and type <> 'proforma') as first_invoice,
      (select max(created_at) from documents where establishment_id = ${est} and type <> 'proforma') as last_invoice,
      (select count(*)::int from payments where establishment_id = ${est}) as payments,
      (select count(*)::int from cash_sessions where establishment_id = ${est}) as cash_sessions,
      (select count(*)::int from print_jobs where establishment_id = ${est}) as print_jobs,
      (select count(*)::int from reservations where establishment_id = ${est}) as reservations,
      (select count(*)::int from waitlist where establishment_id = ${est}) as waitlist,
      (select count(*)::int from shifts s join waiters w on w.id = s.waiter_id where w.establishment_id = ${est}) as shifts,
      (select count(*)::int from customers where establishment_id = ${est}) as customers`;
  return c;
}

export interface ResetOptions { reservations: boolean; timesheet: boolean; customers: boolean; goLive: boolean }

export async function resetTestData(est: string, confirmName: string, o: ResetOptions, actor: string) {
  return sql.begin(async (tx) => {
    const [e] = await tx`select id, name, live_since from establishments where id = ${est} for update`;
    if (!e) throw notFound('Establecimiento');
    if (e.live_since) throw conflict('live', 'Este local ya está en marcha: sus facturas no se pueden borrar. Usa la anulación con factura rectificativa.');
    if (confirmName.trim().toLowerCase() !== String(e.name).trim().toLowerCase()) throw conflict('confirm', 'Escribe el nombre del local exactamente para confirmar');
    const before = await testDataCounts(tx, est);

    // Almacén: se deshacen los descuentos de existencias por ventas de prueba (las compras y ajustes se quedan).
    await tx`update stock_items si set stock = si.stock - m.qty
             from (select item_id, sum(qty) as qty from stock_movements where establishment_id = ${est} and kind in ('sale','sale_reversal') group by item_id) m
             where si.id = m.item_id`;
    await tx`delete from stock_movements where establishment_id = ${est} and kind in ('sale','sale_reversal')`;
    // Cupones: se devuelven los usos gastados en las pruebas.
    await tx`update coupons c set uses = greatest(0, c.uses - u.n)
             from (select ad.coupon_id, count(*)::int as n from account_discounts ad join accounts a on a.id = ad.account_id
                   where a.establishment_id = ${est} and ad.coupon_id is not null group by ad.coupon_id) u
             where c.id = u.coupon_id`;

    await tx`delete from print_jobs where establishment_id = ${est}`;
    await tx`delete from online_payments where establishment_id = ${est}`;
    await tx`delete from service_requests where establishment_id = ${est}`;
    await tx`delete from message_log where establishment_id = ${est}`;
    await tx`delete from documents where establishment_id = ${est}`;
    await tx`delete from payments where establishment_id = ${est}`;
    await tx`delete from accounts where establishment_id = ${est}`;          // pedidos, productos pedidos y descuentos van con ella
    await tx`delete from orders where establishment_id = ${est}`;
    await tx`delete from cash_sessions where establishment_id = ${est}`;     // con sus entradas y salidas de efectivo
    await tx`delete from table_occupancy where table_id in (select id from tables where establishment_id = ${est})`;
    await tx`update tables set physical_state = 'free', guests = null where establishment_id = ${est}`;
    if (o.reservations) {
      await tx`delete from consent_log where establishment_id = ${est} and subject_kind in ('reservation','waitlist')`;
      await tx`delete from reservations where establishment_id = ${est}`;
      await tx`delete from waitlist where establishment_id = ${est}`;
    }
    if (o.timesheet) await tx`delete from shifts where waiter_id in (select id from waiters where establishment_id = ${est})`;
    if (o.customers) {
      await tx`delete from consent_log where establishment_id = ${est} and subject_kind = 'customer'`;
      await tx`delete from customers where establishment_id = ${est}`;
    }
    await tx`delete from audit_log where establishment_id = ${est}`;
    if (o.goLive) await tx`update establishments set live_since = now() where id = ${est}`;
    await audit(tx, est, actor, 'establishment.reset_test_data', { before, options: o });
    return { deleted: before, live: o.goLive };
  });
}
