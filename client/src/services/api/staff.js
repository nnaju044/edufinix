import api from './client.js';

export const staffApi = {
  list: (params) => api.get('/users/staff', { params }).then(({ data }) => data),
  create: (data) => api.post('/users/staff', data).then(({ data }) => data),
  update: (id, data) => api.patch(`/users/staff/${id}`, data).then(({ data }) => data),
  setActive: (id, active) => api.patch(`/users/staff/${id}/active`, { active }).then(({ data }) => data),
  resetPassword: (id, password, requirePasswordChange = true) =>
    api.post(`/users/staff/${id}/reset-password`, { password, requirePasswordChange }).then(({ data }) => data),
};
