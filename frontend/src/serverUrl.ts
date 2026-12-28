const clean = (url: string | null) => (url && /^https?:\/\/[^\s/@]+/i.test(url) ? url.replace(/\/+$/, '') : '');

// Set when the page is built: the radio's public address, or "same" when the backend itself serves the page
const BUILT: string = import.meta.env.VITE_SERVER || '';
const DEFAULT = BUILT === 'same' ? window.location.origin : clean(BUILT) || 'http://localhost:3005';

/** The address saved in the settings, or the one the page was built for. */
export function getOwnBackendUrl(): string {
  try { return clean(localStorage.getItem('magixly-fm-server')) || DEFAULT; } catch { return DEFAULT; }
}

/** Where the radio's backend runs: ?server= in the link, then the address saved in the settings, then this computer. */
export function getInitialBackendUrl(): string {
  return clean(new URLSearchParams(window.location.search).get('server')) || getOwnBackendUrl();
}
