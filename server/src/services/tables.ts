import type { Tx } from '../db.js';

export type PhysicalState = 'free' | 'occupied' | 'paid_occupied' | 'dirty';

/**
 * Cambia el estado físico de una mesa y registra el periodo de ocupación.
 * La ocupación empieza al sentarse y termina cuando se levantan (o al liberarla directamente):
 * ese historial alimenta la estimación de espera de la lista de espera.
 */
export async function setPhysicalState(tx: Tx, tableId: string, state: PhysicalState, guests?: number | null) {
  const [t] = await tx`select physical_state, seats from tables where id = ${tableId} for update`;
  if (!t) return;
  // Al sentar se pueden indicar los comensales aunque la mesa ya estuviera ocupada (por ejemplo, al corregirlos).
  if ((state === 'occupied' || state === 'paid_occupied') && guests) await setGuests(tx, tableId, guests);
  if (t.physical_state === state) return;
  await tx`update tables set physical_state = ${state} where id = ${tableId}`;
  const occupiedNow = state === 'occupied' || state === 'paid_occupied';
  const wasOccupied = t.physical_state === 'occupied' || t.physical_state === 'paid_occupied';
  if (occupiedNow && !wasOccupied) {
    // Grupo nuevo: la carta vuelve a admitir pedidos (un cierre de acceso era para el grupo anterior).
    await tx`update tables set access_open = true where id = ${tableId}`;
    await tx`insert into table_occupancy (table_id, seats, started_at) values (${tableId}, ${t.seats}, now())
             on conflict (table_id) where ended_at is null do nothing`;
  }
  if (!occupiedNow && wasOccupied) {
    await tx`update table_occupancy set ended_at = now() where table_id = ${tableId} and ended_at is null`;
  }
  // Mesa libre o por limpiar: ya no hay comensales.
  if (!occupiedNow) await tx`update tables set guests = null where id = ${tableId}`;
  if (state === 'free') {
    // Al quedar libre se renueva la clave de la carta para que el grupo anterior no pueda pedir.
    await tx`update tables set access_code = lpad((floor(random()*10000))::int::text, 4, '0') where id = ${tableId}`;
  }
}

/** Comensales sentados en la mesa (también queda en el historial de ocupación). */
export async function setGuests(tx: Tx, tableId: string, guests: number | null) {
  await tx`update tables set guests = ${guests} where id = ${tableId}`;
  await tx`update table_occupancy set guests = ${guests} where table_id = ${tableId} and ended_at is null`;
}

/** Reparte un grupo entre varias mesas unidas, llenando cada una hasta sus plazas (lo que sobre, en la última). */
export async function seatGroup(tx: Tx, tableIds: string[], party: number) {
  const rows = await tx`select id, seats from tables where id in ${tx(tableIds)}`;
  const ordered = tableIds.map((id) => rows.find((r) => r.id === id)).filter(Boolean) as { id: string; seats: number }[];
  let left = party;
  for (let i = 0; i < ordered.length; i++) {
    const t = ordered[i];
    const n = i === ordered.length - 1 ? left : Math.min(left, t.seats);
    await setPhysicalState(tx, t.id, 'occupied', n > 0 ? n : null);
    left -= Math.max(0, n);
  }
}
