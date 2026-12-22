import { useEffect, useState } from 'react';

/**
 * Aviso para instalar el programa como app (icono en la pantalla de inicio, a pantalla completa).
 *  - Android y ordenador (Chrome, Edge, Samsung Internet): botón «Instalar», que abre el diálogo del navegador.
 *  - iPhone y iPad (Safari): no hay botón posible; se explica «Compartir → Añadir a pantalla de inicio».
 * No sale si ya está instalada, ni durante 7 días tras pulsar «Ahora no».
 */
interface BeforeInstallPromptEvent extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }

let deferred: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e as BeforeInstallPromptEvent; listeners.forEach((l) => l()); });
  window.addEventListener('appinstalled', () => { deferred = null; listeners.forEach((l) => l()); });
}

/** Registra el service worker (sin caché) que algunos navegadores exigen para instalar. */
export function registerServiceWorker() {
  if ('serviceWorker' in navigator && /^\/(personal|gestion)/.test(location.pathname)) navigator.serviceWorker.register('/sw.js').catch(() => {});
}

const KEY = 'loryand.install.dismissed';
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const recentlyDismissed = () => { try { return Date.now() - Number(localStorage.getItem(KEY) ?? 0) < 7 * 864e5; } catch { return false; } };

export function InstallPrompt({ appName }: { appName: string }) {
  const [, force] = useState(0);
  const [hidden, setHidden] = useState(() => isStandalone() || recentlyDismissed());
  useEffect(() => { const l = () => force((n) => n + 1); listeners.add(l); return () => { listeners.delete(l); }; }, []);
  if (hidden) return null;
  const ios = isIos();
  if (!deferred && !ios) return null;

  const dismiss = () => { try { localStorage.setItem(KEY, String(Date.now())); } catch { /* sin almacenamiento */ } setHidden(true); };
  const install = async () => {
    if (!deferred) return;
    await deferred.prompt();
    const { outcome } = await deferred.userChoice;
    deferred = null;
    if (outcome === 'accepted') setHidden(true); else dismiss();
  };

  return (
    <div className="install-prompt" role="dialog" aria-label={`Instalar ${appName}`}>
      <img src="/icon-192.png" alt="" />
      <div className="install-text">
        <strong>Instala {appName} como una app</strong>
        {ios
          ? <span className="small">Pulsa <b>Compartir</b> <span aria-hidden="true">⬆︎</span> abajo y elige <b>«Añadir a pantalla de inicio»</b>. Se abrirá a pantalla completa, como una app.</span>
          : <span className="small">Tendrás su icono en la pantalla de inicio y se abrirá a pantalla completa, sin la barra del navegador.</span>}
        <span className="row" style={{ gap: '.4rem', marginTop: '.4rem' }}>
          {!ios && <button className="btn small primary" onClick={install}>Instalar</button>}
          <button className="btn small ghost" onClick={dismiss}>{ios ? 'Entendido' : 'Ahora no'}</button>
        </span>
      </div>
    </div>
  );
}
