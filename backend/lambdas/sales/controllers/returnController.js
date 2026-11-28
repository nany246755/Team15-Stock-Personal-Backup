import { parseDecision, parseReturn, parseReturnsQuery } from '../models/return.js';
import { idFromPath } from '../models/validation.js';

export const createReturnController = (service) => ({
  async request(req, res) {
    const { created, saleReturn } = await service.request(req.user, parseReturn(req.body));
    res.status(created ? 201 : 200).json(saleReturn);
  },

  async list(req, res) {
    res.json(await service.list(req.user, parseReturnsQuery(req.query)));
  },

  // Owner only (see the routes).
  async approve(req, res) {
    res.json(await service.approve(req.user, idFromPath(req.params.id), parseDecision(req.body, { reasonRequired: false })));
  },

  async reject(req, res) {
    res.json(await service.reject(req.user, idFromPath(req.params.id), parseDecision(req.body, { reasonRequired: true })));
  },

  async get(req, res) {
    res.json(await service.get(req.user, idFromPath(req.params.id)));
  },
});
