import { request } from "./client";
import type { Product, ProductInput, List, Filters } from "@/types";
type BackendProduct = Omit<Product, "rating"> & { rating: string | number };
const normalize = (product: BackendProduct): Product => ({
  ...product,
  rating: Number(product.rating),
});
export const productsApi = {
  categories: () => request<string[]>("/products/categories"),
  list: async (query: Filters = {}) => {
    const response = await request<List<BackendProduct>>("/products", { query });
    return { ...response, items: response.items.map(normalize) };
  },
  get: async (id: string) => normalize(await request<BackendProduct>(`/products/${id}`)),
  create: async (body: ProductInput) =>
    normalize(await request<BackendProduct>("/products", { method: "POST", body })),
  update: async (id: string, body: Partial<ProductInput>) =>
    normalize(await request<BackendProduct>(`/products/${id}`, { method: "PATCH", body })),
  archive: async (id: string) =>
    normalize(await request<BackendProduct>(`/products/${id}`, { method: "DELETE" })),
};
