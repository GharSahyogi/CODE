// Shared transport for the website and future React Native clients.
export class ApiError extends Error {
  constructor(message, status, code, like) { super(message); this.name = 'ApiError'; this.status = status; this.code = code; this.like = like; }
}
export function createApiClient({ baseUrl = '', fetchImpl = globalThis.fetch, getToken = () => null } = {}) {
  const base = baseUrl.replace(/\/$/, '');
  if (base && !base.startsWith('https://') && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(base)) {
    throw new Error('Use HTTPS for the API, or localhost for development.');
  }
  return async function request(path, body, { signal, query } = {}) {
    if (!/^[a-z][a-z0-9/-]*$/.test(path) || path.includes('//')) throw new Error('Invalid API path.');
    const token = await getToken();
    const suffix = query ? '?' + new URLSearchParams(query) : '';
    let response;
    try { response = await fetchImpl(`${base}/api/v1/${path}${suffix}`, {
      method: body === undefined ? 'GET' : 'POST', credentials: token ? 'omit' : 'same-origin', signal,
      headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) })
    }); }
    catch (error) {
      if (error.name === 'AbortError') throw error;
      throw new ApiError('We couldn’t reach GharSahyogi. Check your connection and try again.', 0, 'offline');
    }
    let result;
    try { result = await response.json(); }
    catch { throw new ApiError('The service returned an unexpected response. Please try again.', response.status); }
    if (!response.ok) throw new ApiError(result.error || 'Please try again.', response.status, result.code, result.like);
    return result;
  };
}
