import { parseBarcode, parseProductQuery } from '../models/productList.js';

export const createProductListController = (service) => ({
  async list(req, res) {
    res.json({ products: await service.list(req.user, parseProductQuery(req.query)) });
  },

  async byBarcode(req, res) {
    res.json(await service.byBarcode(req.user, parseBarcode(req.params.barcode)));
  },
});
