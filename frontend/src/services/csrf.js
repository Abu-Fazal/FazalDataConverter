import { API_BASE } from '@/config/frontend.config.js';

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

let token = null;
let inflight = null;

export const CSRF_HEADER = 'X-CSRF-Token';

export function requiresCsrf(method) {
  return STATE_CHANGING_METHODS.has(String(method || 'GET').toUpperCase());
}

export function clearCsrfToken() {
  token = null;
  inflight = null;
}

/** Fetches the session token once and reuses it for every state-changing call. */
export function ensureCsrfToken() {
  if (token) return Promise.resolve(token);
  if (!inflight) {
    inflight = fetch(`${API_BASE}/auth/csrf`, { credentials: 'include' })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        token = data?.csrfToken || null;
        return token;
      })
      .catch(() => null)
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
}
