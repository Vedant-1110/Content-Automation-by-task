export class ApiError extends Error {
  status: number;
  details?: Record<string, unknown>;
  constructor(message: string, status: number, details?: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

const AUTH_TOKEN_KEY = 'rewamp-auth-token';
const DEFAULT_GET_TIMEOUT_MS = 25000;
const DEFAULT_MUTATION_TIMEOUT_MS = 120000;
const DEFAULT_UPLOAD_TIMEOUT_MS = 300000;
const DEFAULT_CACHE_TTL_MS = 30000;

interface CacheEntry {
  data: unknown;
  expiresAt: number;
}

const responseCache = new Map<string, CacheEntry>();
const inFlightGets = new Map<string, Promise<unknown>>();

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(AUTH_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null): void {
  try {
    if (token) {
      localStorage.setItem(AUTH_TOKEN_KEY, token);
    } else {
      localStorage.removeItem(AUTH_TOKEN_KEY);
      clearApiCache();
    }
  } catch {
    // Ignore storage errors
  }
}

export function clearApiCache(): void {
  responseCache.clear();
  inFlightGets.clear();
}

export function invalidateApiCache(prefix?: string): void {
  if (!prefix) {
    responseCache.clear();
    return;
  }
  for (const key of responseCache.keys()) {
    if (key.includes(prefix)) {
      responseCache.delete(key);
    }
  }
}

export interface ApiFetchOptions extends RequestInit {
  timeoutMs?: number;
  skipCache?: boolean;
  cacheTtlMs?: number;
}

export async function apiFetch<T>(path: string, options: ApiFetchOptions = {}): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const isUpload =
    (typeof FormData !== 'undefined' && options.body instanceof FormData) ||
    path.includes('/upload') ||
    path.includes('/schedule') ||
    path.includes('/retry');
  const defaultTimeout =
    method === 'GET'
      ? DEFAULT_GET_TIMEOUT_MS
      : isUpload
        ? DEFAULT_UPLOAD_TIMEOUT_MS
        : DEFAULT_MUTATION_TIMEOUT_MS;

  const {
    timeoutMs = defaultTimeout,
    skipCache = false,
    cacheTtlMs = DEFAULT_CACHE_TTL_MS,
    ...fetchOptions
  } = options;

  const token = getStoredToken();
  const cacheKey = `${token || 'anon'}:${path}`;

  if (method === 'GET' && !skipCache) {
    const cached = responseCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data as T;
    }
    const existing = inFlightGets.get(cacheKey);
    if (existing) {
      return existing as Promise<T>;
    }
  }

  if (method !== 'GET') {
    const resourceRoot = path.split('/').slice(0, 2).join('/');
    invalidateApiCache(resourceRoot);
  }

  const execute = async (): Promise<T> => {
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    try {
      const isFormData = typeof FormData !== 'undefined' && fetchOptions.body instanceof FormData;
      const res = await fetch(`/api${path}`, {
        ...fetchOptions,
        signal: fetchOptions.signal && (method !== 'GET' || skipCache)
          ? AbortSignal.any([controller.signal, fetchOptions.signal])
          : controller.signal,
        credentials: 'include',
        headers: {
          ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(fetchOptions.headers || {}),
        },
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 401) {
          clearApiCache();
        }
        throw new ApiError(
          data.error || `Request failed (${res.status})`,
          res.status,
          data && typeof data === 'object' ? (data as Record<string, unknown>) : undefined
        );
      }

      if (method === 'GET' && !skipCache && cacheTtlMs > 0) {
        responseCache.set(cacheKey, {
          data,
          expiresAt: Date.now() + cacheTtlMs,
        });
      }
      return data as T;
    } catch (err) {
      if ((err as Error)?.name === 'AbortError' && timedOut) {
        throw new ApiError('Request timed out. Please try again.', 408);
      }
      throw err;
    } finally {
      clearTimeout(timer);
      if (method === 'GET') {
        inFlightGets.delete(cacheKey);
      }
    }
  };

  const sharedPromise =
    method === 'GET' && !skipCache ? inFlightGets.get(cacheKey) : undefined;
  const basePromise = (sharedPromise as Promise<T> | undefined) ?? execute();
  if (method === 'GET' && !skipCache && !sharedPromise) {
    inFlightGets.set(cacheKey, basePromise);
  }

  const externalSignal = fetchOptions.signal;
  if (!externalSignal) {
    return basePromise;
  }

  return new Promise<T>((resolve, reject) => {
    if (externalSignal.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const onAbort = () => reject(new DOMException('Aborted', 'AbortError'));
    externalSignal.addEventListener('abort', onAbort, { once: true });
    basePromise.then(
      (val) => {
        externalSignal.removeEventListener('abort', onAbort);
        resolve(val);
      },
      (err) => {
        externalSignal.removeEventListener('abort', onAbort);
        reject(err);
      }
    );
  });
}
