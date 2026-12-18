import type { Tx } from '../db.js';
import { sql } from '../db.js';
import { badRequest, conflict, notFound } from '../errors.js';
import { accountSummary } from './accounts.js';
import { audit } from './audit.js';
import { nextNumber } from './documents.js';
import { setPhysicalState } from './tables.js';

/**
 * Anulaciones (capítulo de caja):
 *  - Cerrar una cuenta sin cobrarla: impago (el cliente se fue sin pagar) o invitación de la casa. No hay factura.
 *  - Invitar productos sueltos: un descuento «Invitación» que sale en el ticket.
 *  - Anular una factura ya emitida: nunca se borra; se emite una factura rectificativa (serie R) con los importes
 *    en negativo y se devuelven sus cobros (cobros en negativo con la misma forma de pago), que descuentan de la caja.
 */
export type CloseReason = 'impago' | 'invitacion';
export type VoidReason = 'impago' | 'invitacion' | 'error';
export const REASON_LABEL: Record<VoidReason, string> = {
  impago: 'Impago',
  invitacion: 'Invitación de la casa',
  error: 'Cobro erróneo',
};

interface By { actor: string; userId: string | null }

/** Cierra una cuenta abierta sin cobrar lo pendiente. */
export async function closeUnpaid(est: string, accountId: string, reason: CloseReason, note: string, by: By) {
  return sql.begin(async (tx) => {
    const [acc] = await tx`select id, status, table_id from accounts where id = ${accountId} and establishment_id = ${est} for update`;
    if (!acc) throw notFound('Cuenta');
    if (acc.status !== 'open') throw conflict('account_closed', 'Esta cuenta ya está cobrada o cerrada');
    const [online] = await tx`select 1 from online_payments where account_id = ${accountId} and status in ('pending','processing')
                              and created_at > now() - interval '20 minutes'`;
    if (online) throw conflict('online_pending', 'Hay un pago online en curso. Espera la confirmación del banco o retira el QR.');
    // Un cobro «a cuenta» (por importe) no tiene ticket propio: hay que cobrar el resto o anular ese cobro antes.
    const [loose] = await tx`select 1 from payments p where p.account_id = ${accountId} and p.refund_of is null
                             and not exists (select 1 from payment_items pi where pi.payment_id = p.id)
                             and not exists (select 1 from payments r where r.refund_of = p.id)`;
    if (loose) throw conflict('has_payments', 'Esta cuenta tiene un cobro a cuenta. Cobra el resto o pide al encargado que lo anule.');
    const s = await accountSummary(tx, accountId, est);
    if (s.pendingCents <= 0) throw conflict('nothing_pending', 'No queda nada pendiente en esta cuenta');
    const paidSomething = s.paidCents > 0;
    await tx`update accounts set status = ${paidSomething ? 'paid' : 'cancelled'}, closed_at = now(),
               close_reason = ${reason}, close_note = ${note}, closed_by = ${by.actor}, unpaid_cents = ${s.pendingCents}
             where id = ${accountId}`;
    if (acc.table_id) {
      // Si se fueron sin pagar, la mesa queda por limpiar; si están invitados, siguen sentados.
      await setPhysicalState(tx, acc.table_id, reason === 'impago' ? 'dirty' : 'paid_occupied');
      await tx`update service_requests set status = 'attended', attended_at = now() where table_id = ${acc.table_id} and kind = 'pay' and status = 'open'`;
    }
    await audit(tx, est, by.actor, reason === 'impago' ? 'account.unpaid' : 'account.invited', { accountId, cents: s.pendingCents, note });
    return { accountId, unpaidCents: s.pendingCents, tableId: acc.table_id as string | null };
  });
}

/** Invita unos productos de una cuenta abierta (no toda la cuenta: para eso está cerrarla como invitación). */
export async function inviteItems(est: string, accountId: string, sel: Array<{ itemId: string; qty: number }>, note: string, by: By) {
  return sql.begin(async (tx) => {
    const [acc] = await tx`select id, status from accounts where id = ${accountId} and establishment_id = ${est} for update`;
    if (!acc) throw notFound('Cuenta');
    if (acc.status !== 'open') throw conflict('account_closed', 'Esta cuenta ya está cobrada o cerrada');
    const s = await accountSummary(tx, accountId, est);
    const invited = new Map<string, number>();
    for (const d of s.discounts) if (d.kind === 'invitation') for (const x of d.items) invited.set(x.itemId, (invited.get(x.itemId) ?? 0) + x.qty);
    const merged = new Map<string, number>();
    for (const x of sel) merged.set(x.itemId, (merged.get(x.itemId) ?? 0) + x.qty);
    let amount = 0;
    const parts: string[] = [];
    for (const [itemId, qty] of merged) {
      const it = s.items.find((i) => i.id === itemId && i.status !== 'cancelled');
      if (!it) throw badRequest('Uno de los productos no pertenece a esta cuenta o está anulado');
      if (it.parentItemId) throw badRequest('Los platos de un menú se invitan con el menú completo');
      const left = it.qty - it.paidQty - (invited.get(itemId) ?? 0);
      if (qty > left) throw conflict('already_invited', `De «${it.name}» solo quedan ${left} sin pagar ni invitar`);
      amount += it.unitCents * qty;
      parts.push(`${qty} x ${it.name}`);
    }
    if (amount <= 0) throw badRequest('Elige qué productos se invitan');
    if (amount >= s.pendingCents) throw conflict('whole_account', 'Eso es toda la cuenta: usa «Cerrar sin cobrar → Invitación de la casa»');
    const label = `Invitación: ${parts.join(', ')}`.slice(0, 200);
    await tx`insert into account_discounts (account_id, label, amount_cents, kind, items)
             values (${accountId}, ${label}, ${amount}, 'invitation', ${tx.json([...merged].map(([itemId, qty]) => ({ itemId, qty })))})`;
    await audit(tx, est, by.actor, 'items.invite', { accountId, cents: amount, items: parts, note });
    return accountSummary(tx, accountId, est);
  });
}

const neg = (n: number) => (n === 0 ? 0 : -n);

/** Anula una factura (ticket o factura completa) emitiendo su rectificativa y devolviendo sus cobros. */
export async function voidDocument(est: string, documentId: string, reason: VoidReason, note: string, by: By) {
  return sql.begin(async (tx) => {
    await tx`select id from establishments where id = ${est} for update`;
    const [d] = await tx`select * from documents where id = ${documentId} and establishment_id = ${est} for update`;
    if (!d) throw notFound('Factura');
    if (d.type !== 'simplified' && d.type !== 'full') throw conflict('not_invoice', 'Solo se pueden anular tickets y facturas');
    if (d.status === 'replaced') throw conflict('replaced', 'Este ticket se convirtió en factura completa: anula la factura completa');
    if (d.status !== 'valid') throw conflict('already_voided', 'Esta factura ya está anulada');

    // Cobros que cubre la factura: el suyo si es de una cuenta dividida; si no, los de la cuenta que no son por productos.
    const payments = d.payment_id
      ? await tx`select * from payments where id = ${d.payment_id}`
      : await tx`select p.* from payments p where p.account_id = ${d.account_id} and p.amount_cents > 0
                 and not exists (select 1 from payment_items pi where pi.payment_id = p.id)`;
    const toRefund = [];
    for (const p of payments) {
      const [r] = await tx`select 1 from payments where refund_of = ${p.id}`;
      if (!r) toRefund.push(p);
    }
    const [session] = await tx`select id from cash_sessions where establishment_id = ${est} and status = 'open'`;
    const refunds = [];
    for (const p of toRefund) {
      const [r] = await tx`
        insert into payments (establishment_id, account_id, method, amount_cents, idempotency_key, user_id, cash_session_id, refund_of)
        values (${est}, ${p.account_id}, ${p.method}, ${-p.amount_cents}, ${`refund-${p.id}`}, ${by.userId}, ${session?.id ?? null}, ${p.id})
        returning id, method, amount_cents`;
      refunds.push({ method: r.method, amountCents: r.amount_cents });
    }
    // Las unidades pagadas por productos dejan de estar pagadas.
    if (toRefund.length) await tx`delete from payment_items where payment_id in ${tx(toRefund.map((p) => p.id))}`;

    const src = d.payload;
    const payload = {
      ...src,
      lines: (src.lines ?? []).map((l: { qty: number }) => ({ ...l, qty: neg(l.qty) })),
      discounts: (src.discounts ?? []).map((x: { amountCents: number }) => ({ ...x, amountCents: neg(x.amountCents) })),
      vat: (src.vat ?? []).map((v: { baseCents: number; vatCents: number; totalCents: number }) => ({ ...v, baseCents: neg(v.baseCents), vatCents: neg(v.vatCents), totalCents: neg(v.totalCents) })),
      payments: refunds,
      rectifies: { series: d.series, number: d.number, date: d.created_at },
      reasonCode: reason,
      reason: note ? `${REASON_LABEL[reason]}: ${note}` : REASON_LABEL[reason],
    };
    const { series, number } = await nextNumber(tx, est, 'rectifying');
    const [r] = await tx`
      insert into documents (establishment_id, account_id, type, series, number, total_cents, payload, rectifies_id)
      values (${est}, ${d.account_id}, 'rectifying', ${series}, ${number}, ${neg(d.total_cents)}, ${tx.json(payload as never)}, ${d.id})
      returning id, series, number, total_cents, created_at`;
    await tx`update documents set status = 'voided' where id = ${d.id}`;

    // La cuenta: si fue un cobro erróneo se reabre para cobrarla bien; si no, queda cerrada con el motivo.
    let reopened = false;
    if (d.account_id) {
      const [acc] = await tx`select id, status, table_id from accounts where id = ${d.account_id} for update`;
      const [{ valid }] = await tx`select count(*)::int as valid from documents where account_id = ${d.account_id} and status = 'valid' and type in ('simplified','full')`;
      if (reason === 'error') {
        const [busy] = acc.table_id
          ? await tx`select 1 from accounts where table_id = ${acc.table_id} and status = 'open' and id <> ${acc.id}`
          : await tx`select 1 from accounts a2 join accounts a on lower(a.bar_name) = lower(a2.bar_name)
                     where a.id = ${acc.id} and a2.establishment_id = ${est} and a2.status = 'open' and a2.id <> a.id`;
        if (!busy) {
          await tx`update accounts set status = 'open', closed_at = null where id = ${acc.id}`;
          if (acc.table_id) await setPhysicalState(tx, acc.table_id, 'occupied');
          reopened = true;
        }
      }
      if (!reopened) {
        await tx`update accounts set status = ${valid > 0 ? 'paid' : 'cancelled'}, close_reason = ${reason},
                   close_note = ${note}, closed_by = ${by.actor} where id = ${acc.id}`;
      }
    }
    await audit(tx, est, by.actor, 'document.void', { documentId: d.id, rectifyingId: r.id, reason, note, cents: d.total_cents });
    return { rectifying: r, reopened, accountId: d.account_id as string | null };
  });
}

/** Pérdidas de un periodo: invitaciones, impagos y facturas anuladas. */
export async function lossesBetween(q: typeof sql | Tx, est: string, from: Date | string, to: Date | string) {
  const [closed] = await q`
    select coalesce(sum(unpaid_cents) filter (where close_reason = 'invitacion'), 0)::int as invited,
           coalesce(sum(unpaid_cents) filter (where close_reason = 'impago'), 0)::int as unpaid
    from accounts where establishment_id = ${est} and unpaid_cents > 0 and closed_at between ${from} and ${to}`;
  const [inv] = await q`
    select coalesce(sum(d.amount_cents), 0)::int as cents from account_discounts d join accounts a on a.id = d.account_id
    where a.establishment_id = ${est} and d.kind = 'invitation' and d.created_at between ${from} and ${to}`;
  const [rect] = await q`
    select count(*)::int as count, coalesce(sum(-total_cents), 0)::int as cents,
           coalesce(sum(-total_cents) filter (where payload->>'reasonCode' = 'invitacion'), 0)::int as invited,
           coalesce(sum(-total_cents) filter (where payload->>'reasonCode' = 'impago'), 0)::int as unpaid
    from documents where establishment_id = ${est} and type = 'rectifying' and created_at between ${from} and ${to}`;
  return {
    invitationsCents: closed.invited + inv.cents + rect.invited,
    unpaidCents: closed.unpaid + rect.unpaid,
    voided: { count: rect.count, cents: rect.cents },
  };
}
