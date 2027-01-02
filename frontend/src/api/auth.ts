import { apiPost, apiGet } from "./client";

export interface LoginResponse {
  token: string;
  refreshToken: string;
  expiresAt: string;
  user: {
    id: string;
    email: string;
    name: string;
    role: string;
    desk: string;
  };
}

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  role: string;
  desk: string;
  isActive: boolean;
  createdAt: string;
}

export function login(loginId: string, password: string) {
  return apiPost<LoginResponse>("/auth/login", { loginId, password }, { skipAuth: true });
}

export function register(
  email: string,
  name: string,
  password: string,
  role?: string,
  desk?: string,
) {
  return apiPost<LoginResponse>(
    "/auth/register",
    { email, name, password, role, desk },
    { skipAuth: true },
  );
}

export function getProfile() {
  return apiGet<UserProfile>("/auth/profile");
}

export function logout(refreshToken?: string) {
  return apiPost<void>("/auth/logout", refreshToken ? { refreshToken } : {}, { skipAuth: true });
}
