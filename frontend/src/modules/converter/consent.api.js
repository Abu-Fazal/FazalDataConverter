import { get, post } from '@/services/api.client.js';

/** Consent API (TRD §10.7.D): policy version status, acceptance and history. */
export const consentApi = {
  status: () => get('/consents/current'),
  accept: (version) => post('/consents/accept', { version }),
  history: () => get('/consents/history'),
};
