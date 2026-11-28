import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import 'leaflet/dist/leaflet.css';
import './index.css';
import App from './App';
import { AdminPage } from './components/AdminPage';
import { SocialProvider } from './lib/social-context';
import { StagingBadge } from './components/StagingBadge';
import { markStagingDocument } from './lib/appEnv';

markStagingDocument();

const isAdmin = window.location.pathname.replace(/\/+$/, '') === '/admin';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <StagingBadge />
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
