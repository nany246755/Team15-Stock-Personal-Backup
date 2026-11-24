import { parseCheckout } from '../models/checkout.js';

export const createCheckoutController = (service) => ({
  async checkout(req, res) {
    const { created, sale } = await service.checkout(req.user, parseCheckout(req.body));
    res.status(created ? 201 : 200).json(sale);
  },
});
