import { getSalespersonWorkspace } from '../services/salespersonWorkspaceService.js';

export async function salespersonWorkspaceController(req, res, next) {
  try { res.json(await getSalespersonWorkspace(req.user)); }
  catch (error) { next(error); }
}
