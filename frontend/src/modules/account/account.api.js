import { get, post, del } from '@/services/api.client.js';

export const accountApi = {
  getAccount: () => get('/account'),

  listSessions: () => get('/account/sessions'),

  revokeSession: (sid) => del(`/account/sessions/${encodeURIComponent(sid)}`),

  revokeOtherSessions: () => post('/account/sessions/revoke-others', {}),

  revokeAllSessions: () => post('/account/sessions/revoke-all', {}),

  reauthenticate: () => post('/account/reauthenticate', {}),

  deleteAccount: (confirmation, consent) =>
    del('/account', { confirmation, consent }),
};