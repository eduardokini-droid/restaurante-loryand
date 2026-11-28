import { useState } from 'react';
import { PHYSICAL_LABEL, ZONE_LABEL, money } from '../lib/format';
import type { FloorTable } from './Floor';

export type PlanTable = FloorTable & { pos_x: number | null; pos_y: number | null; shape: string; join_group: string | null; guests?: number | null };
export type PlanMode = 'figuras' | 'numeros';

const FILL: Record<string, string> = { free: '#ffffff', occupied: '#e4ead9', paid_occupied: '#fbefd5', dirty: '#e2ddd3' };
const STROKE: Record<string, string> = { free: '#c9c3b6', occupied: '#44573d', paid_occupied: '#b7791f', dirty: '#9a9488' };

/** Posición por defecto en cuadrícula para las mesas que aún no se han colocado en el plano. */
export const autoPos = (i: number) => ({ x: 8 + (i % 6) * 15, y: 12 + Math.floor(i / 6) * 22 });

/** Dónde van las sillas alrededor de la mesa (en las coordenadas del dibujo). */
function chairs(shape: string, n: number): { x: number; y: number; r: number }[] {
  const out: { x: number; y: number; r: number }[] = [];
  if (n <= 0) return out;
  if (shape === 'round') {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 - Math.PI / 2;
      out.push({ x: 50 + Math.cos(a) * 42, y: 50 + Math.sin(a) * 42, r: (a * 180) / Math.PI + 90 });
    }
    return out;
  }
  const along = (count: number, from: number, to: number, fixed: number, horizontal: boolean, rot: number) => {
    for (let i = 0; i < count; i++) {
      const t = from + ((i + 0.5) / count) * (to - from);
      out.push(horizontal ? { x: t, y: fixed, r: rot } : { x: fixed, y: t, r: rot });
    }
  };
  if (shape === 'rect') {
    // Mesa alargada: la mayoría en los lados largos; una en cada cabecera a partir de 6.
    const ends = n >= 6 ? 2 : 0;
    const top = Math.ceil((n - ends) / 2);
    along(top, 25, 135, 8, true, 0);
    along(n - ends - top, 25, 135, 92, true, 180);
    if (ends) { out.push({ x: 8, y: 50, r: 270 }); out.push({ x: 152, y: 50, r: 90 }); }
    return out;
  }
  // Cuadrada: se reparten por los cuatro lados (arriba, abajo, izquierda, derecha).
  const side = [0, 0, 0, 0];
  for (let i = 0; i < n; i++) side[[0, 1, 2, 3][i % 4]]++;
  along(side[0], 22, 78, 8, true, 0);
  along(side[1], 22, 78, 92, true, 180);
  along(side[2], 22, 78, 8, false, 270);
  along(side[3], 22, 78, 92, false, 90);
  return out;
}

/** Mesa dibujada con su forma, sus sillas y los comensales (sillas ocupadas en color). */
export function TableFigure({ t, mode }: { t: PlanTable; mode: PlanMode }) {
  const w = t.shape === 'rect' ? 160 : 100;
  const guests = t.guests ?? 0;
  const seats = chairs(t.shape, t.seats);
  const occupied = t.physical_state === 'occupied' || t.physical_state === 'paid_occupied';
  const alert = t.requests.length > 0 || t.ready > 0;
  const pending = t.total_cents - t.paid_cents;
  const fill = FILL[t.physical_state] ?? '#fff';
  const stroke = alert ? '#c0643f' : STROKE[t.physical_state] ?? '#999';
  const extra = guests > t.seats ? guests - t.seats : 0;
  const people = guests ? `${guests}/${t.seats}` : `${t.seats} pl.`;
  return (
    <svg viewBox={`0 0 ${w} 100`} width="100%" height="100%" role="img"
      aria-label={`Mesa ${t.label}, ${PHYSICAL_LABEL[t.physical_state]}${guests ? `, ${guests} comensales de ${t.seats}` : `, ${t.seats} plazas`}`}>
      {mode === 'figuras' && seats.map((c, i) => (
        <rect key={i} x={c.x - 7} y={c.y - 5} width={14} height={10} rx={3}
          transform={`rotate(${c.r} ${c.x} ${c.y})`}
          fill={occupied && i < guests ? '#44573d' : '#ffffff'} stroke={occupied && i < guests ? '#34442f' : '#b9b3a6'} strokeWidth={1.5} />
      ))}
      {t.shape === 'round'
        ? <circle cx={50} cy={50} r={mode === 'figuras' ? 31 : 44} fill={fill} stroke={stroke} strokeWidth={alert ? 4 : 2.5} />
        : <rect x={mode === 'figuras' ? 17 : 4} y={mode === 'figuras' ? 17 : 4} width={mode === 'figuras' ? w - 34 : w - 8} height={mode === 'figuras' ? 66 : 92}
            rx={8} fill={fill} stroke={stroke} strokeWidth={alert ? 4 : 2.5} />}
      <text x={w / 2} y={mode === 'figuras' ? 47 : 44} textAnchor="middle" fontSize={mode === 'figuras' ? 20 : 26} fontWeight={800} fill="#23271f">{t.label}</text>
      <text x={w / 2} y={mode === 'figuras' ? 64 : 70} textAnchor="middle" fontSize={mode === 'figuras' ? 12 : 17} fontWeight={occupied ? 700 : 400} fill={occupied ? '#34442f' : '#6b6f66'}>
        {occupied && pending > 0 && mode === 'numeros' ? `${people} · ${money(pending)}` : people}{extra ? ` (+${extra})` : ''}
      </text>
      {alert && <circle cx={w - (mode === 'figuras' ? 22 : 12)} cy={mode === 'figuras' ? 22 : 12} r={8} fill="#c0643f" />}
    </svg>
  );
}

/**
 * Sala vista como el plano del local: cada mesa en su sitio, con su forma y sus comensales.
 * Al tocar una mesa se abre como en la lista.
 */
export function FloorPlan({ tables, onPick, mode }: { tables: PlanTable[]; onPick: (t: PlanTable) => void; mode: PlanMode }) {
  // Primero la zona con más mesas (normalmente el salón); el resto, por número de mesas.
  const count = (z: string) => tables.filter((t) => t.zone === z).length;
  const zones = [...new Set(tables.map((t) => t.zone))].sort((x, y) => count(y) - count(x));
  const [zone, setZone] = useState<string | null>(() => { try { return localStorage.getItem('loryand.sala.zona'); } catch { return null; } });
  const pickZone = (z: string) => { setZone(z); try { localStorage.setItem('loryand.sala.zona', z); } catch { /* */ } };
  const current = zone && zones.includes(zone) ? zone : zones[0];
  const inZone = tables.filter((t) => t.zone === current);
  if (!tables.length) return <p className="muted">No hay mesas activas. Créalas en Gestión → Mesas.</p>;
  const sum = (f: (t: PlanTable) => number) => inZone.reduce((s, t) => s + f(t), 0);
  return (
    <div className="stack">
      <div className="spread">
        <div className="chips">{zones.map((z) => <button key={z} className={`chip ${z === current ? 'on' : ''}`} onClick={() => pickZone(z)}>{ZONE_LABEL[z] ?? z}</button>)}</div>
        <span className="small muted"><strong>{sum((t) => t.guests ?? 0)}</strong> comensales · {inZone.filter((t) => t.physical_state !== 'free').length} de {inZone.length} mesas ocupadas · {sum((t) => t.seats)} plazas</span>
      </div>
      <div className="floor-plan-scroll">
        <div className="floor-plan">
          {inZone.map((t, i) => {
            const p = t.pos_x != null && t.pos_y != null ? { x: t.pos_x, y: t.pos_y } : autoPos(i);
            return (
              <button key={t.id} className="floor-plan-table" onClick={() => onPick(t)}
                style={{ left: `${p.x}%`, top: `${p.y}%`, width: t.shape === 'rect' ? '16%' : '10%', aspectRatio: t.shape === 'rect' ? '1.6 / 1' : '1 / 1' }}
                title={`Mesa ${t.label} · ${PHYSICAL_LABEL[t.physical_state]}${t.guests ? ` · ${t.guests} comensales` : ''}`}>
                <TableFigure t={t} mode={mode} />
              </button>
            );
          })}
        </div>
      </div>
      <div className="row small muted" style={{ gap: '.8rem' }}>
        {Object.entries(PHYSICAL_LABEL).map(([k, v]) => <span key={k} className="row" style={{ gap: '.3rem' }}><span style={{ width: 14, height: 14, borderRadius: 4, background: FILL[k], border: `2px solid ${STROKE[k]}`, display: 'inline-block' }} />{v}</span>)}
        <span className="row" style={{ gap: '.3rem' }}><span style={{ width: 12, height: 12, borderRadius: 99, background: '#c0643f', display: 'inline-block' }} />Platos listos o aviso del cliente</span>
        {mode === 'figuras' && <span className="row" style={{ gap: '.3rem' }}><span style={{ width: 14, height: 10, borderRadius: 3, background: '#44573d', display: 'inline-block' }} />Silla ocupada</span>}
      </div>
    </div>
  );
}

/** Interruptor Plano / Lista y Sillas / Números, recordado en cada dispositivo. */
export function useFloorView() {
  const read = (k: string, d: string) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
  const [view, setViewState] = useState<'plano' | 'lista'>(() => read('loryand.sala.vista', 'plano') as 'plano' | 'lista');
  const [mode, setModeState] = useState<PlanMode>(() => read('loryand.sala.modo', 'figuras') as PlanMode);
  const setView = (v: 'plano' | 'lista') => { setViewState(v); try { localStorage.setItem('loryand.sala.vista', v); } catch { /* */ } };
  const setMode = (m: PlanMode) => { setModeState(m); try { localStorage.setItem('loryand.sala.modo', m); } catch { /* */ } };
  const switcher = (
    <span className="row" style={{ gap: '.3rem' }} role="group" aria-label="Vista de la sala">
      <button className={`chip ${view === 'plano' ? 'on' : ''}`} onClick={() => setView('plano')}>Plano</button>
      <button className={`chip ${view === 'lista' ? 'on' : ''}`} onClick={() => setView('lista')}>Lista</button>
      {view === 'plano' && <>
        <span className="muted">·</span>
        <button className={`chip ${mode === 'figuras' ? 'on' : ''}`} onClick={() => setMode('figuras')}>Sillas</button>
        <button className={`chip ${mode === 'numeros' ? 'on' : ''}`} onClick={() => setMode('numeros')}>Números</button>
      </>}
    </span>
  );
  return { view, mode, switcher };
}
