import { get, post } from '@/services/api.client.js';

/** User reports API (TRD §10.7.E). */
export const reportsApi = {
  submit: (payload) => post('/reports', payload),
  mine: () => get('/reports'),
};
