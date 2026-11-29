import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import 'leaflet/dist/leaflet.css';
import './index.css';
import App from './App';
import { AdminPage } from './components/AdminPage';
import { TermsPage } from './components/TermsPage';
import { SocialProvider } from './lib/social-context';
import { StagingBadge } from './components/StagingBadge';
import { markStagingDocument } from './lib/appEnv';

markStagingDocument();

const path = window.location.pathname.replace(/\/+$/, '');
const isAdmin = path === '/admin';
const isTerms = path === '/terms';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <StagingBadge />
    {isAdmin ? (
      <AdminPage />
    ) : isTerms ? (
      <TermsPage />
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
