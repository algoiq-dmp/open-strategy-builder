import { apiGet, apiPost, apiPut, apiDelete } from "./client";

export interface AdminUser {
  id: string;
  email: string;
  name: string;
  role: string;
  desk: string;
  isActive: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface AdminRole {
  id: string;
  name: string;
  displayName: string;
  description: string | null;
  level: number;
  permissions: string[];
  isSystem: boolean;
  createdAt: string;
  updatedAt: string;
}

// Users
export function listUsers(search?: string) {
  const q = search ? `?search=${encodeURIComponent(search)}` : "";
  return apiGet<AdminUser[]>(`/users${q}`);
}

export function getUser(id: string) {
  return apiGet<AdminUser>(`/users/${id}`);
}

export function createUser(data: { email: string; name: string; password: string; role?: string; desk?: string }) {
  return apiPost<AdminUser>("/users", data);
}

export function updateUser(id: string, data: { name?: string; role?: string; desk?: string; isActive?: boolean }) {
  return apiPut<AdminUser>(`/users/${id}`, data);
}

export function deleteUser(id: string) {
  return apiDelete(`/users/${id}`);
}

// Roles
export function listRoles() {
  return apiGet<AdminRole[]>("/roles");
}

export function getRole(id: string) {
  return apiGet<AdminRole>(`/roles/${id}`);
}

export function createRole(data: { name: string; displayName: string; description?: string; level?: number; permissions?: string[] }) {
  return apiPost<AdminRole>("/roles", data);
}

export function updateRole(id: string, data: { displayName?: string; description?: string; level?: number; permissions?: string[] }) {
  return apiPut<AdminRole>(`/roles/${id}`, data);
}

export function deleteRole(id: string) {
  return apiDelete(`/roles/${id}`);
}
