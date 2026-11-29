import api from './client.js';

export const workspaceApi = {
  salesperson: () => api.get('/workspace/salesperson').then(({ data }) => data),
};
