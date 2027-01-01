import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Remove static SEO fallback first so it can never flash, then clear boot class
document.getElementById('static-seo-shell')?.remove();
document.documentElement.classList.remove('js-booting');
(window as Window & { __NAFYAD_BOOTED__?: boolean }).__NAFYAD_BOOTED__ = true;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
