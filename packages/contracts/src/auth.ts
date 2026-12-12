export const CAFE_ROLES = [
  "CAFE_OWNER",
  "CAFE_MANAGER",
  "BARISTA",
  "CAFE_STAFF",
] as const;

export type CafeRole = (typeof CAFE_ROLES)[number];

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  cafeId?: string;
  roles: CafeRole[];
}
