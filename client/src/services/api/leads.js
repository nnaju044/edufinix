import api from './client.js';

export const leadApi = {
  list: (params) => api.get('/leads', { params }).then(({ data }) => data),
  get: (id) => api.get(`/leads/${encodeURIComponent(id)}`).then(({ data }) => data.lead),
  create: (values) => api.post('/leads', values).then(({ data }) => data.lead),
  update: (id, values) => api.patch(`/leads/${encodeURIComponent(id)}`, values).then(({ data }) => data.lead),
  assign: (id, assignedTo) => api.patch(`/leads/${encodeURIComponent(id)}/assign`, { assignedTo }).then(({ data }) => data),
  batchAssign: (leadIds, assignedTo) => api.post('/leads/batch-assign', { leadIds, assignedTo }).then(({ data }) => data),
  batchUnassign: (leadIds) => api.post('/leads/batch-unassign', { leadIds }).then(({ data }) => data),
  changeStatus: (id, status, description) => api.patch(`/leads/${encodeURIComponent(id)}/status`, { status, description }).then(({ data }) => data.lead),
  logCallAttempt: (id, remarks) => api.post(`/leads/${encodeURIComponent(id)}/call-attempt`, { remarks }).then(({ data }) => data),
  events: (id, params = {}) => api.get(`/leads/${encodeURIComponent(id)}/events`, { params }).then(({ data }) => data),
  notes: (id, params = {}) => api.get(`/leads/${encodeURIComponent(id)}/notes`, { params }).then(({ data }) => data),
  addNote: (id, body) => api.post(`/leads/${encodeURIComponent(id)}/notes`, { body }).then(({ data }) => data.note),
  followUps: (id, params = {}) => api.get(`/leads/${encodeURIComponent(id)}/follow-ups`, { params }).then(({ data }) => data),
  createFollowUp: (id, values) => api.post(`/leads/${encodeURIComponent(id)}/follow-ups`, values).then(({ data }) => data.followUp),
  completeFollowUp: (id, outcome) => api.patch(`/follow-ups/${encodeURIComponent(id)}/complete`, { outcome }).then(({ data }) => data.followUp),
  assignees: () => api.get('/users/assignees').then(({ data }) => data.items),

  // Payments
  recordPayment: (id, values) => api.post(`/leads/${encodeURIComponent(id)}/payments`, values).then(({ data }) => data),
  payments: (id, params = {}) => api.get(`/leads/${encodeURIComponent(id)}/payments`, { params }).then(({ data }) => data),

  // Office Visits
  scheduleOfficeVisit: (id, values) => api.post(`/leads/${encodeURIComponent(id)}/office-visits`, values).then(({ data }) => data.visit),
  updateOfficeVisit: (visitId, values) => api.patch(`/office-visits/${encodeURIComponent(visitId)}`, values).then(({ data }) => data.visit),
  officeVisits: (id, params = {}) => api.get(`/leads/${encodeURIComponent(id)}/office-visits`, { params }).then(({ data }) => data),
};
