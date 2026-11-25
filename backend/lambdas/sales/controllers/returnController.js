import { parseReturn, parseReturnsQuery } from '../models/return.js';
import { idFromPath } from '../models/validation.js';

export const createReturnController = (service) => ({
  async request(req, res) {
    const { created, saleReturn } = await service.request(req.user, parseReturn(req.body));
    res.status(created ? 201 : 200).json(saleReturn);
  },

  async list(req, res) {
    res.json(await service.list(req.user, parseReturnsQuery(req.query)));
  },

  async get(req, res) {
    res.json(await service.get(req.user, idFromPath(req.params.id)));
  },
});
