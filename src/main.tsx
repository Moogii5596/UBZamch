import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import 'leaflet/dist/leaflet.css';
import './index.css';
import App from './App';
import { AdminPage } from './components/AdminPage';
import { SocialProvider } from './lib/social-context';

const isAdmin = window.location.pathname.replace(/\/+$/, '') === '/admin';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {isAdmin ? (
      <AdminPage />
    ) : (
      <SocialProvider>
        <App />
      </SocialProvider>
    )}
  </StrictMode>,
);

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Service worker бүртгэгдээгүй ч апп хэвийн ажиллана.
    });
  });
}
