import { get } from '@/services/api.client.js';
import { post } from '@/services/api.client.js';

export const systemApi = {
  getStatus: async () => {
    try {
      const res = await get('/system/status');
      return res.data;
    } catch {
      return null;
    }
  },

  getLockoutStatus: async () => {
    const res = await get('/auth/admin/lockout-status');
    return res;
  },

  requestAdminRecovery: async (email) => {
    const res = await post('/auth/admin/recovery', { email });
    return res;
  },

  resetAdminPassword: async (token, password) => {
    const res = await post('/auth/admin/reset', { token, password });
    return res;
  },
};