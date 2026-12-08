import type { Filters } from "@/types";
export const API_BASE_URL = (
  import.meta.env["VITE_API_BASE_URL"] || "http://127.0.0.1:8000"
).replace(/\/$/, "");
export const DEMO_MODE = import.meta.env["VITE_USE_MOCK_API"] === "true";
let accessToken: string | null = null;
let expiration = 0;
let onUnauthorized: () => void = () => {};
export function setAuth(token: string | null, expiresAt?: string) {
  accessToken = token;
  expiration = expiresAt ? Date.parse(expiresAt) : 0;
}
export function setUnauthorizedHandler(handler: () => void) {
  onUnauthorized = handler;
}
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details: unknown[] = [],
  ) {
    super(message);
    this.name = "ApiError";
  }
}
export function errorFromResponse(status: number, body: unknown): ApiError {
  const payload = body as {
    error?: { code?: string; message?: string; details?: unknown[] };
  } | null;
  const fallback: Record<number, string> = {
    401: "Your session has expired. Please sign in again.",
    403: "Permission denied. You do not have access to this operation.",
    404: "This resource is no longer available.",
    409: "This operation conflicts with the current workflow or approval state.",
    422: "Please check the values you entered.",
    502: "The provider is unavailable. Please try again manually.",
    503: "The service is temporarily unavailable. Please try again manually.",
    504: "The request timed out. Check workflow history before executing again.",
  };
  const message =
    status >= 500
      ? fallback[status] || "The service could not complete the request. Please try again manually."
      : payload?.error?.message || fallback[status] || "The request could not be completed.";
  return new ApiError(
    status,
    payload?.error?.code || `http_${status}`,
    message,
    payload?.error?.details || [],
  );
}
export async function request<T>(
  path: string,
  options: { method?: string; body?: unknown; query?: Filters; blob?: boolean } = {},
): Promise<T> {
  if (DEMO_MODE) {
    const { mockRequest } = await import("@/mocks/adapter");
    return mockRequest<T>(path, options);
  }
  if (accessToken && expiration && Date.now() >= expiration) {
    setAuth(null);
    onUnauthorized();
    throw errorFromResponse(401, null);
  }
  const url = new URL(`${API_BASE_URL}/api/v1${path}`);
  Object.entries(options.query || {}).forEach(([key, value]) => {
    if (value !== undefined && value !== "") url.searchParams.set(key, String(value));
  });
  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    path.endsWith("/execute") || path === "/intent/plan" ? 120000 : 45000,
  );
  try {
    const response = await fetch(url, {
      method: options.method || "GET",
      headers: {
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        ...(options.body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
      signal: controller.signal,
    });
    if (!response.ok) {
      const body: unknown = await response.json().catch(() => null);
      if (response.status === 401) {
        setAuth(null);
        onUnauthorized();
      }
      throw errorFromResponse(response.status, body);
    }
    if (options.blob) return (await response.blob()) as T;
    if (response.status === 204) return undefined as T;
    return (await response.json()) as T;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (error instanceof Error && error.name === "AbortError") throw errorFromResponse(504, null);
    throw new ApiError(
      0,
      "network_error",
      "Cannot reach the API. Check the connection and try again manually.",
    );
  } finally {
    clearTimeout(timeout);
  }
}
