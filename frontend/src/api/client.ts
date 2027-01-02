const DEFAULT_API_PORT = process.env.NEXT_PUBLIC_API_PORT || "8031";

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);

function hostForUrl(hostname: string): string {
  // IPv6 literals must be bracketed inside a URL authority.
  return hostname.includes(":") && !hostname.startsWith("[") ? `[${hostname}]` : hostname;
}

export interface ApiLocationLike {
  hostname: string;
  protocol: string;
}

/**
 * Resolve the API origin.
 *
 * `NEXT_PUBLIC_API_URL` is baked at build time, which breaks LAN access: a
 * browser on 192.168.x.x cannot reach `localhost:8031`. When the page itself is
 * served from a non-loopback host we keep the configured path but swap in the
 * page's hostname, so one build works from this machine and from any device on
 * the network.
 *
 * Loopback pages must call the API on the SAME loopback hostname as the page:
 * auth cookies are host-scoped, so a page at 127.0.0.1:8030 talking to
 * localhost:8031 would receive a cookie that the 127.0.0.1 middleware never
 * sees (login loops back to /login). Explicit remote API hosts are respected.
 */
export function resolveApiBase(
  locationOverride?: ApiLocationLike | null,
  configuredOverride?: string,
): string {
  const configured =
    configuredOverride ||
    process.env.NEXT_PUBLIC_API_URL ||
    `http://localhost:${DEFAULT_API_PORT}/api`;

  const loc =
    locationOverride !== undefined
      ? locationOverride
      : typeof window !== "undefined"
        ? window.location
        : null;
  if (!loc) return configured;

  const { hostname, protocol } = loc;

  try {
    const url = new URL(configured);
    const configuredIsLoopback = LOOPBACK_HOSTS.has(url.hostname);
    const apiPort = url.port || DEFAULT_API_PORT;
    const apiPath = url.pathname.replace(/\/$/, "") || "/api";

    if (protocol === "https:") {
      // Explicit HTTPS API origin (remote or same-origin) is respected as-is.
      if (url.protocol === "https:" && !configuredIsLoopback) return configured;
      if (url.protocol === "https:") {
        // HTTPS loopback API: keep its port/path; align loopback hostname with
        // the page so host-scoped auth cookies work, or use the page host on LAN.
        if (LOOPBACK_HOSTS.has(hostname) && hostname === url.hostname) return configured;
        return `${url.protocol}//${hostForUrl(hostname)}:${apiPort}${apiPath}`;
      }
      // An HTTP API URL cannot be called from an HTTPS page (mixed content):
      // route through the TLS reverse proxy, honouring the configured path and
      // an optional NEXT_PUBLIC_TLS_PORT override.
      const tlsPort = process.env.NEXT_PUBLIC_TLS_PORT || "8040";
      return `https://${hostForUrl(hostname)}:${tlsPort}${apiPath}`;
    }

    // Respect an explicitly configured non-loopback API host.
    if (!configuredIsLoopback) return configured;

    if (LOOPBACK_HOSTS.has(hostname)) {
      // Same loopback host as configured -> keep exact origin (preserves port).
      if (hostname === url.hostname) return configured;
      // Different loopback alias (127.0.0.1 vs localhost vs ::1): bind the API
      // to the page's own hostname so auth cookies are shared with middleware.
      return `${url.protocol}//${hostForUrl(hostname)}:${apiPort}${apiPath}`;
    }

    // Non-loopback page (LAN): keep protocol/port/path, swap in the page host.
    return `${url.protocol}//${hostForUrl(hostname)}:${apiPort}${apiPath}`;
  } catch {
    return configured;
  }
}

const API_BASE = resolveApiBase();

/** Every request is bounded. An unresponsive backend must never hang the UI. */
const DEFAULT_TIMEOUT_MS = 8000;

interface FetchOptions extends RequestInit {
  skipAuth?: boolean;
  /** Milliseconds before the request is aborted. Defaults to 8s. */
  timeout?: number;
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

export async function apiFetch<T = any>(
  path: string,
  options: FetchOptions = {},
): Promise<T> {
  const { timeout = DEFAULT_TIMEOUT_MS, signal, ...fetchOpts } = options;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(fetchOpts.headers as Record<string, string>),
  };

  // Browser auth is carried by HttpOnly cookies. Bearer remains available to
  // external API clients that set the header themselves.
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeout);

  // Honour an externally supplied signal as well as the timeout.
  const onExternalAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener("abort", onExternalAbort, { once: true });
  }

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...fetchOpts,
      headers,
      credentials: "include",
      signal: controller.signal,
    });
  } catch (err) {
    if (timedOut) {
      throw new ApiError(408, `Request timed out after ${timeout}ms`);
    }
    if (err instanceof Error && err.name === "AbortError") {
      throw new ApiError(499, "Request cancelled");
    }
    throw err;
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener("abort", onExternalAbort);
  }

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    if (res.status === 401 && !options.skipAuth && typeof window !== "undefined") {
      try {
        window.dispatchEvent(new CustomEvent("osf:unauthorized", { detail: { path } }));
      } catch {
        // ignore environments without CustomEvent support
      }
    }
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

export function apiPatch<T = any>(path: string, body?: any, opts?: FetchOptions) {
  return apiFetch<T>(path, { ...opts, method: "PATCH", body: body ? JSON.stringify(body) : undefined });
}

export function apiDelete<T = any>(path: string, opts?: FetchOptions) {
  return apiFetch<T>(path, { ...opts, method: "DELETE" });
}

/**
 * Multipart upload helper (FormData). Does not set Content-Type so the browser
 * adds the multipart boundary. Bounded by `timeout` (default 120s because OCR
 * and the LLM interpretation can take a while).
 */
export async function apiUpload<T = any>(
  path: string,
  formData: FormData,
  opts: { timeout?: number; signal?: AbortSignal } = {},
): Promise<T> {
  const timeout = opts.timeout ?? 120000;
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeout);
  const onExternalAbort = () => controller.abort();
  if (opts.signal) {
    if (opts.signal.aborted) controller.abort();
    else opts.signal.addEventListener("abort", onExternalAbort, { once: true });
  }
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method: "POST",
      body: formData,
      credentials: "include",
      signal: controller.signal,
    });
  } catch (err) {
    if (timedOut) throw new ApiError(408, `Upload timed out after ${timeout}ms`);
    if (err instanceof Error && err.name === "AbortError") throw new ApiError(499, "Upload cancelled");
    throw err;
  } finally {
    clearTimeout(timer);
    if (opts.signal) opts.signal.removeEventListener("abort", onExternalAbort);
  }
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new ApiError(res.status, body.message || `Upload failed (${res.status})`, body);
  }
  return res.json();
}
