import { parseReservation } from '../models/reservation.js';
import { idFromPath } from '../models/validation.js';

export const createReservationController = (service) => ({
  async create(req, res) {
    const { created, reservation } = await service.create(req.user, parseReservation(req.body));
    res.status(created ? 201 : 200).json(reservation);
  },

  async release(req, res) {
    await service.release(req.user, idFromPath(req.params.id));
    res.status(204).end();
  },
});
