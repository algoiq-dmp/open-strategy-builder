const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api";

interface FetchOptions extends RequestInit {
  skipAuth?: boolean;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public data?: any,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem("osf_token");
}

export async function apiFetch<T = any>(
  path: string,
  options: FetchOptions = {},
): Promise<T> {
  const { skipAuth, ...fetchOpts } = options;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(fetchOpts.headers as Record<string, string>),
  };

  if (!skipAuth) {
    const token = getToken();
    if (token) headers["Authorization"] = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...fetchOpts,
    headers,
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new ApiError(
      res.status,
      body.message || `Request failed (${res.status})`,
      body,
    );
  }

  if (res.status === 204) return undefined as T;
  return res.json();
}

export function apiGet<T = any>(path: string, opts?: FetchOptions) {
  return apiFetch<T>(path, { ...opts, method: "GET" });
}

export function apiPost<T = any>(path: string, body?: any, opts?: FetchOptions) {
  return apiFetch<T>(path, { ...opts, method: "POST", body: body ? JSON.stringify(body) : undefined });
}

export function apiPut<T = any>(path: string, body?: any, opts?: FetchOptions) {
  return apiFetch<T>(path, { ...opts, method: "PUT", body: body ? JSON.stringify(body) : undefined });
}

export function apiDelete<T = any>(path: string, opts?: FetchOptions) {
  return apiFetch<T>(path, { ...opts, method: "DELETE" });
}
