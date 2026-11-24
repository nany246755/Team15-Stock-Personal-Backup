const SKU_PREFIXES = Object.freeze({
  Beverages: "BEV-",
  Snacks: "SNK-",
  Dairy: "DRY-",
  Household: "HOU-"
});

export function validateProductIdentifiers(data) {
  const errors = {};

  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return {
      valid: false,
      errors: { body: "A product object is required." }
    };
  }

  const name = typeof data.name === "string" ? data.name.trim() : "";
  const sku = typeof data.sku === "string" ? data.sku.trim().toUpperCase() : "";
  const category = typeof data.category === "string" ? data.category.trim() : "";
  const barcode = typeof data.barcode === "string" ? data.barcode.trim() : "";

  if (!name) {
    errors.name = "Product name is required.";
  } else if (name.length > 160) {
    errors.name = "Product name must be 160 characters or fewer.";
  }

  if (!category) {
    errors.category = "Product category is required.";
  } else if (!Object.hasOwn(SKU_PREFIXES, category)) {
    errors.category = "Invalid product category.";
  }

  if (!sku) {
    errors.sku = "SKU is required.";
  } else if (sku.length > 80) {
    errors.sku = "SKU must be 80 characters or fewer.";
  } else if (Object.hasOwn(SKU_PREFIXES, category)) {
    const prefix = SKU_PREFIXES[category];
    if (!sku.startsWith(prefix) || !/^[A-Z0-9]+$/.test(sku.slice(prefix.length))) {
      errors.sku = `SKU for ${category} must look like ${prefix}001 (letters and numbers only after the prefix).`;
    }
  }

  if (!barcode) {
    errors.barcode = "Barcode is required.";
  } else if (!/^[0-9]+$/.test(barcode)) {
    errors.barcode = "Barcode must contain digits only.";
  } else if (barcode.length > 100) {
    errors.barcode = "Barcode must be 100 digits or fewer.";
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    value: { name, sku, category, barcode }
  };
}
