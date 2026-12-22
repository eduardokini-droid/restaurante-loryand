/* Necesario para poder instalar el programa como app en algunos navegadores (Samsung Internet, Edge).
   No guarda nada en caché: todo se pide siempre al servidor, así nunca se trabaja con datos o versiones viejas. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});
