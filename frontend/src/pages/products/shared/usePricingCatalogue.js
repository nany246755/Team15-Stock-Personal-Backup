import { useEffect, useState } from "react";
import { productApi } from "../../../services/productApi.js";

export function usePricingCatalogue() {
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let current = true;

    async function load() {
      setLoading(true);
      setError("");
      try {
        const [productResponse, categoryResponse] = await Promise.all([
          productApi.getAll(controller.signal),
          productApi.getCategories(controller.signal)
        ]);
        if (!current) return;
        const active = (productResponse.products ?? [])
          .filter((product) => product.active)
          .sort((a, b) => a.name.localeCompare(b.name) || a.sku.localeCompare(b.sku));
        setProducts(active);
        setCategories(categoryResponse.categories ?? []);
      } catch (cause) {
        if (current && cause.name !== "AbortError") setError(cause.message);
      } finally {
        if (current) setLoading(false);
      }
    }

    load();
    return () => {
      current = false;
      controller.abort();
    };
  }, [reloadKey]);

  return {
    products,
    categories,
    loading,
    error,
    refresh: () => setReloadKey((key) => key + 1)
  };
}
