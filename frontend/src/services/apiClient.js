// Every request to our backend goes through here, with the signed-in user's access token.

export class ApiError extends Error {
  constructor(status, { code, message, requestId, details } = {}) {
    super(message ?? 'Something went wrong. Try again.');
    this.status = status;
    this.code = code ?? 'UNKNOWN';
    this.requestId = requestId;
    this.details = details;
  }
}

export function createApiClient({ baseUrl = '/api', getAccessToken, refresh, onSignedOut, fetchImpl }) {
  async function send(method, path, { query, body } = {}, token) {
    const search = query ? `?${new URLSearchParams(Object.entries(query).filter(([, value]) => value !== undefined && value !== null && value !== ''))}` : '';
    try {
      return await fetchImpl(`${baseUrl}${path}${search}`, {
        method,
        headers: { Authorization: `Bearer ${token}`, ...(body !== undefined && { 'Content-Type': 'application/json' }) },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw new ApiError(0, { code: 'NETWORK_ERROR', message: 'The server cannot be reached. Check your connection and try again.' });
    }
  }

  async function request(method, path, options, read = (response) => response.json()) {
    let response = await send(method, path, options, await getAccessToken());
    // The token may have ended a moment ago: refresh once and try again.
    if (response.status === 401) {
      const token = await refresh().catch(() => null);
      if (token) response = await send(method, path, options, token);
    }
    if (response.status === 401) {
      onSignedOut();
      throw new ApiError(401, { code: 'UNAUTHENTICATED', message: 'Your session ended. Sign in again.' });
    }
    if (response.status === 204) return null;
    if (!response.ok) {
      const data = await response.json().catch(() => null);
      throw new ApiError(response.status, data?.error);
    }
    return read(response).catch(() => null);
  }

  return {
    get: (path, query) => request('GET', path, { query }),
    // For downloads such as a CSV report.
    getText: (path, query) => request('GET', path, { query }, (response) => response.text()),
    post: (path, body) => request('POST', path, { body }),
    delete: (path) => request('DELETE', path),
  };
}
