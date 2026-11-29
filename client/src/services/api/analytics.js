import api from './client.js';

export const analyticsApi = {
  overview: (params) => api.get('/analytics/overview', { params }).then(({ data }) => data),
};
