export const createSalesDashboardController = (service) => ({
  async cashier(req, res) {
    // Today's numbers change with every sale, so the browser must not keep an old copy.
    res.set('Cache-Control', 'no-store').json(await service.cashier(req.user));
  },
});
