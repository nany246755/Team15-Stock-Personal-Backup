import { parseSalesQuery } from '../models/salesQuery.js';
import { idFromPath } from '../models/validation.js';

export const createSalesHistoryController = (service) => ({
  async list(req, res) {
    res.json(await service.list(req.user, parseSalesQuery(req.query)));
  },

  async get(req, res) {
    res.json(await service.get(req.user, idFromPath(req.params.id)));
  },
});
