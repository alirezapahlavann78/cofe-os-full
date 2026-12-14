export const ALL_ROLES = ['CAFE_OWNER', 'CAFE_MANAGER', 'BARISTA', 'CAFE_STAFF'] as const;
export const MANAGERS = ['CAFE_OWNER', 'CAFE_MANAGER'] as const;
export const WASTE_ROLES = ['CAFE_OWNER', 'CAFE_MANAGER', 'BARISTA'] as const;
export interface Access { cafeId: string; userId: string; role: string }
export interface ConsumptionSnapshot {
  orderId: string; orderItemId: string; productId: string; productNameSnapshot: string;
  variantId?: string | null; quantity: number; recipeId?: string; recipeVersion?: number;
  branchId: string; warning?: string;
}
