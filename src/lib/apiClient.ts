/**
 * Centralized API Client for PredictWise backend routes.
 */

export function getApiAccessToken(): string | null {
  return null;
}

export async function apiFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  return fetch(input, init);
}
