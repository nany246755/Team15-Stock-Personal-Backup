
import {
  findActiveShop,
  findShopProducts,
} from "../repositories/shop.repository.js";

export async function getShopStockOverview(shopCode) {
  const shop = await findActiveShop(shopCode);

  if (!shop) {
    return null;
  }

  const records = await findShopProducts(shop.id);

  const products = records.map((product) => {
    const available = product.onHand - product.reserved;

    const status =
      available <= 0
        ? "Out of Stock"
        : available <= product.reorderPoint
          ? "Low Stock"
          : "In Stock";

    return {
      ...product,
      available,
      status,
    };
  });

  return {
    shop: {
      id: shop.id,
      code: shop.code,
      name: shop.name,
    },
    summary: {
      totalProducts: products.length,
      availableUnits: products.reduce(
        (total, product) => total + product.available,
        0
      ),
      lowStockCount: products.filter(
        (product) => product.status === "Low Stock"
      ).length,
      outOfStockCount: products.filter(
        (product) => product.status === "Out of Stock"
      ).length,
    },
    products,
  };
}
