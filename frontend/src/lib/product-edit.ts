import type { Product, ProductInput } from "@/types";

/** Keep server-owned fields out of product form state and PATCH bodies. */
export function editableProduct(product: Product): ProductInput {
  return {
    name: product.name,
    description: product.description,
    category: product.category,
    price: product.price,
    rating: product.rating,
    stock_quantity: product.stock_quantity,
    is_active: product.is_active,
  };
}

export function changedProductFields(product: Product, input: ProductInput): Partial<ProductInput> {
  const original = editableProduct(product);
  const changed: Partial<ProductInput> = {};
  for (const key of Object.keys(original) as (keyof ProductInput)[]) {
    if (input[key] !== original[key]) {
      // Every value comes from the allowlisted editable ProductInput fields.
      (changed as Record<string, unknown>)[key] = input[key];
    }
  }
  return changed;
}
