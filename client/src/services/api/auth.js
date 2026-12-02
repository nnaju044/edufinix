import api, { refreshSession } from './client.js';

export const authApi = {
  login: (credentials) => api.post('/auth/login', credentials).then(({ data }) => data),
  refresh: () => refreshSession(),
  logout: () => api.post('/auth/logout'),
  me: () => api.get('/auth/me').then(({ data }) => data),
  changePassword: (passwords) => api.post('/auth/change-password', passwords).then(({ data }) => data),
};
