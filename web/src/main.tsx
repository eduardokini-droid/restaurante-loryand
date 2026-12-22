import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import './styles.css';
import { SessionProvider } from './lib/session';
import { ToastProvider } from './components/ui';
import Home from './pages/Home';
import GestionLayout from './pages/GestionLayout';
import Personal from './pages/Personal';
import ClientMenu from './pages/ClientMenu';
import Reservar from './pages/Reservar';
import Tarjeta from './pages/Tarjeta';
import Pagar from './pages/Pagar';
import Recuperar from './pages/Recuperar';
import Legal from './pages/Legal';
import Factura from './pages/Factura';
import { InstallPrompt, registerServiceWorker } from './components/InstallPrompt';

registerServiceWorker();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <ToastProvider>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/carta/:token" element={<ClientMenu />} />
          <Route path="/reservar/:slug" element={<Reservar />} />
          <Route path="/tarjeta/:token" element={<Tarjeta />} />
          <Route path="/pagar/:token" element={<Pagar />} />
          <Route path="/legal/:slug" element={<Legal />} />
          <Route path="/factura/:token" element={<Factura />} />
          <Route path="/recuperar/:token" element={<Recuperar />} />
          <Route path="/gestion/*" element={<><SessionProvider><GestionLayout /></SessionProvider><InstallPrompt appName="Loryand Gestión" /></>} />
          <Route path="/personal" element={<><SessionProvider><Personal /></SessionProvider><InstallPrompt appName="Loryand Camareros" /></>} />
        </Routes>
      </ToastProvider>
    </BrowserRouter>
  </StrictMode>,
);
