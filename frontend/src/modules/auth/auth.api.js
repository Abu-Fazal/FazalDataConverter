import { get, post } from '@/services/api.client.js';
import { clearCsrfToken } from '@/services/csrf.js';
import { API_BASE } from '@/config/frontend.config.js';

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID;
const isMockAuth = !GOOGLE_CLIENT_ID || GOOGLE_CLIENT_ID.includes('your_google_client_id');

const RETURN_TO_KEY = 'fdc-auth-return';

/**
 * Starts the server-side Google OAuth redirect flow. The backend exchanges the
 * authorization code and sends the browser back to /login?auth=success.
 */
function startGoogleRedirect(returnTo = '/converter') {
  window.sessionStorage.setItem(RETURN_TO_KEY, returnTo);
  const query = returnTo ? `?returnTo=${encodeURIComponent(returnTo)}` : '';
  window.location.href = `${API_BASE}/auth/google${query}`;
}

/**
 * Auth API service.
 * Development uses the backend's simulated Google flow so a real session
 * cookie exists. Production uses the OAuth 2.0 redirect flow above.
 */
export const authApi = {
  googleLogin: async (returnTo = '/converter') => {
    if (!isMockAuth) {
      startGoogleRedirect(returnTo);
      return { success: false, redirecting: true };
    }

    try {
      const res = await post('/auth/google', { credential: 'dev-mock-credential' });
      if (res?.success && res.user) {
        clearCsrfToken();
        window.sessionStorage.setItem('fdc-user', JSON.stringify(res.user));
        return { success: true, user: res.user };
      }
      return { success: false };
    } catch (error) {
      // Backend configured with real Google credentials while this build was
      // not: switch to the redirect flow instead of failing the sign-in.
      if (error?.status === 401 || error?.status === 503) {
        startGoogleRedirect(returnTo);
        return { success: false, redirecting: true };
      }
      throw error;
    }
  },

  getStoredReturnTo: (fallback = '/converter') => {
    const stored = window.sessionStorage.getItem(RETURN_TO_KEY);
    if (!stored || !stored.startsWith('/') || stored.startsWith('//')) return fallback;
    return stored;
  },

  clearStoredReturnTo: () => {
    window.sessionStorage.removeItem(RETURN_TO_KEY);
  },

  // Drops the browser-side copies of the session (cached user + CSRF token)
  // without calling the API; used after a server-side global logout.
  forgetLocalSession: () => {
    window.sessionStorage.removeItem('fdc-user');
    clearCsrfToken();
  },

  adminLogin: async (email, password) => {
    const res = await post('/auth/admin/login', { email, password });
    if (res?.success && res.user) {
      clearCsrfToken();
      window.sessionStorage.setItem('fdc-user', JSON.stringify(res.user));
      return { success: true, user: res.user };
    }
    return { success: false };
  },

  getCurrentUser: async () => {
    try {
      const res = await get('/auth/me');
      if (res?.authenticated && res.user) {
        return { success: true, user: res.user };
      }
    } catch {
      // Backend unreachable: fall back to the cached dev session below.
    }
    const stored = window.sessionStorage.getItem('fdc-user');
    return stored
      ? { success: true, user: JSON.parse(stored) }
      : { success: false, user: null };
  },

  logout: async () => {
    authApi.forgetLocalSession();
    try {
      await post('/auth/logout');
    } catch {
      // Session cookie expires on its own when the backend is unreachable.
    }
    return { success: true };
  },
};