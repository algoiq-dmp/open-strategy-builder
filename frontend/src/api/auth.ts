import { apiPost, apiGet } from "./client";

export interface LoginResponse {
  token: string;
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

export function login(email: string, password: string) {
  return apiPost<LoginResponse>("/auth/login", { email, password }, { skipAuth: true });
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
