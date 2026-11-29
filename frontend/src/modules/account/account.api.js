import { get, post, del } from '@/services/api.client.js';

export const accountApi = {
  getAccount: () => get('/account'),

  reauthenticate: () => post('/account/reauthenticate', {}),

  deleteAccount: (confirmation, consent) =>
    del('/account', { confirmation, consent }),
};