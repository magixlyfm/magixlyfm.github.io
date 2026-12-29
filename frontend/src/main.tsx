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
const isAdmin = () => /^#\/?admin\/?$/i.test(location.hash);
const admin = isAdmin();
const follow = () => { if (isAdmin() !== admin) location.reload(); };
window.addEventListener('hashchange', follow);
window.addEventListener('popstate', follow);
// An address changed by a script or an extension fires neither of those
(window as unknown as { navigation?: EventTarget }).navigation?.addEventListener('currententrychange', follow);
// A page kept in memory by the back button may have been the other one
window.addEventListener('pageshow', follow);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {admin ? <Suspense fallback={null}><Admin /></Suspense> : <App />}
  </StrictMode>
);
