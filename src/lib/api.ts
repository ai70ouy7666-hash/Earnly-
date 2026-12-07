// Auth token lives strictly in JS memory (never localStorage or sessionStorage).
// Server also sets an HttpOnly cookie for safe reload persistence.
let memoryAuthToken: string | null = null;

export function setMemoryAuthToken(token: string | null) {
  memoryAuthToken = token;
}

export function formatCurrency(cents: number): string {
  const abs = Math.abs(cents) / 100;
  return `$${abs.toFixed(2)}`;
}

export function formatSignedCurrency(cents: number): string {
  const sign = cents < 0 ? '-' : '+';
  const abs = Math.abs(cents) / 100;
  return `${sign} $${abs.toFixed(2)}`;
}

export async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  headers.set('X-Requested-With', 'XMLHttpRequest');
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (memoryAuthToken) {
    headers.set('Authorization', `Bearer ${memoryAuthToken}`);
  }

  const response = await fetch(url, {
    ...options,
    headers,
    credentials: 'same-origin',
  });

  const contentType = response.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await response.json() : null;

  if (!response.ok) {
    const message =
      (data && typeof data.error === 'string' && data.error) ||
      `Request failed (${response.status})`;
    const err = new Error(message) as Error & { code?: string };
    if (data && typeof data.code === 'string') {
      err.code = data.code;
    }
    throw err;
  }

  return data as T;
}
