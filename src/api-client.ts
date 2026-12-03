import type Keycloak from 'keycloak-js';
import { appConfig } from './app-config';

const apiBaseUrl = appConfig.API_BASE_URL.replace(/\/$/, '');

export class MissingRefreshTokenError extends Error {
  constructor() {
    super('Keycloak session has no refresh token.');
    this.name = 'MissingRefreshTokenError';
  }
}

function isMissingRefreshTokenError(error: unknown): boolean {
  return error instanceof Error && /no refresh token available/i.test(error.message);
}

export async function adminRequest(
  keycloak: Keycloak,
  path: string,
  init: RequestInit = {},
  onUnauthorized: () => void = () => undefined,
  onForbidden: () => void = () => undefined,
): Promise<Response> {
  const url = new URL(path, `${apiBaseUrl}/`);
  const method = (init.method || 'GET').toUpperCase();
  const isAdminEndpoint = url.pathname.startsWith('/admin/');
  const isCentralCountryRead = url.pathname === '/api/v1/countries' && method === 'GET';
  if (url.origin !== new URL(apiBaseUrl).origin || (!isAdminEndpoint && !isCentralCountryRead)) {
    throw new Error('Authenticated API requests must target same-origin /admin endpoints.');
  }

  try {
    await keycloak.updateToken(30);
  } catch (error) {
    if (isMissingRefreshTokenError(error)) throw new MissingRefreshTokenError();
    onUnauthorized();
    throw error;
  }

  const sendWithCurrentToken = () => {
    const headers = new Headers(init.headers);
    if (keycloak.token) headers.set('Authorization', `Bearer ${keycloak.token}`);
    return fetch(url, { ...init, headers, credentials: 'omit' });
  };

  let response = await sendWithCurrentToken();
  if (response.status === 401 && ['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    try {
      await keycloak.updateToken(-1);
      response = await sendWithCurrentToken();
    } catch (error) {
      onUnauthorized();
      throw error;
    }
  }
  if (response.status === 401) onUnauthorized();
  // A forbidden response to a read means this page cannot be accessed. For
  // mutations, return the response to the caller so it can show the failure
  // without unmounting an in-progress form or discarding its values.
  if (response.status === 403 && ['GET', 'HEAD', 'OPTIONS'].includes(method)) onForbidden();
  return response;
}
