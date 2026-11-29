import api from './client.js';

export const reportApi = {
  getSalesMetadata: async () => {
    const response = await api.get('/reports/sales/metadata');
    return response.data;
  },

  exportSalesReport: async (payload) => {
    const response = await api.post('/reports/sales/export', payload, {
      responseType: 'blob',
    });
    return response;
  },
};
