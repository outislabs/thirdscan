import "server-only";

import { cgFetch, TTL } from "./client";
import type { CategoryListItem, CategoryOrder, CategoryWithMarketData } from "./types";

/** All category IDs and names (`/coins/categories/list`). */
export function getCategoriesList() {
  return cgFetch<CategoryListItem[]>("/coins/categories/list", {
    revalidate: TTL.categoriesList,
    tags: ["categories:list"],
  });
}

/** Categories with market data (`/coins/categories`). */
export function getCategories(order?: CategoryOrder) {
  return cgFetch<CategoryWithMarketData[]>("/coins/categories", {
    params: { order },
    revalidate: TTL.categories,
    tags: ["categories"],
  });
}
