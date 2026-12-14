export const CAFE_ROLES = ['CAFE_OWNER', 'CAFE_MANAGER', 'BARISTA', 'CAFE_STAFF'] as const;

export type CafeRole = (typeof CAFE_ROLES)[number];

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  cafeId?: string;
  roles: CafeRole[];
}

export interface LoginRequest {
  email: string;
  password: string;
}
export interface RegisterRequest extends LoginRequest {
  name: string;
  phone?: string;
  cafeName?: string;
}
export interface CafeMembership {
  cafeId: string;
  cafeName: string;
  role: CafeRole;
}
export interface CurrentUser extends AuthUser {
  memberships: CafeMembership[];
  /** Selected via X-Cafe-Id, or implied for a single membership. */
  cafeId?: string;
}
export interface SessionResponse {
  user: CurrentUser;
}
export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}
export interface NativeSessionResponse extends SessionResponse, TokenPair {}
export interface RefreshRequest {
  refreshToken?: string;
} // omitted for HttpOnly web sessions
export type LogoutRequest = RefreshRequest;
export interface LogoutResponse {
  ok: true;
}
export interface ApiFailure {
  statusCode: number;
  message: string;
  code?: string;
  timestamp: string;
}
