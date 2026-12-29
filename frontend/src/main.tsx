import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import './radio.css';
import './motion.css';
import './crowd.css';
import './phone.css';
import App from './App';

const Admin = lazy(() => import('./Admin'));

// The radio, or managing its songs at #admin. The players cannot be taken over by another page, so switching loads it anew.
const isAdmin = () => location.hash === '#admin';
const admin = isAdmin();
window.addEventListener('hashchange', () => { if (isAdmin() !== admin) location.reload(); });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {admin ? <Suspense fallback={null}><Admin /></Suspense> : <App />}
  </StrictMode>
);
