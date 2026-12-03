import { StrictMode } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BrowserRouter, useLocation } from 'react-router-dom';
import { App } from './App';

const keycloakMocks = vi.hoisted(() => ({ init: vi.fn(), login: vi.fn(), logout: vi.fn(), updateToken: vi.fn(), clearToken: vi.fn() }));

vi.mock('keycloak-js', () => ({
  default: class MockKeycloak {
    token = 'test-token-in-memory';
    tokenParsed = { name: 'Test Admin' };
    init = keycloakMocks.init;
    login = keycloakMocks.login;
    logout = keycloakMocks.logout;
    updateToken = keycloakMocks.updateToken;
    clearToken = keycloakMocks.clearToken;
  },
}));

function RouteProbe() {
  const location = useLocation();
  return <output data-testid="current-route">{location.pathname}{location.search}{location.hash}</output>;
}

function renderBrowserApp() {
  return render(<StrictMode><BrowserRouter><App /><RouteProbe /></BrowserRouter></StrictMode>);
}

function setBrowserPath(path: string) {
  window.history.replaceState({}, '', path);
}

beforeEach(() => {
  setBrowserPath('/login?returnTo=%2Fproducts');
  keycloakMocks.init.mockReset().mockImplementation(async () => window.location.pathname === '/auth/callback');
  keycloakMocks.login.mockReset().mockImplementation(async () => {
    // A top-level identity-provider round trip may lose tab state and cookies.
    window.sessionStorage.clear();
    document.cookie = 'compareshop-auth-return-to=; Path=/; Max-Age=0; SameSite=Lax';
  });
  keycloakMocks.logout.mockReset().mockResolvedValue(undefined);
  keycloakMocks.updateToken.mockReset().mockResolvedValue(undefined);
  keycloakMocks.clearToken.mockReset();
  window.sessionStorage.clear();
  window.localStorage.clear();
  document.cookie = 'compareshop-auth-return-to=; Path=/; Max-Age=0; SameSite=Lax';
  vi.stubGlobal('fetch', vi.fn().mockImplementation((input: RequestInfo | URL) => {
    const url = String(input);
    const body = url.includes('/admin/me/permissions')
      ? { permissions: ['products.read'] }
      : { items: [], pageNumber: 1, pageSize: 20, totalItems: 0 };
    return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }));
  }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.sessionStorage.clear();
  window.localStorage.clear();
  document.cookie = 'compareshop-auth-return-to=; Path=/; Max-Age=0; SameSite=Lax';
  setBrowserPath('/');
});

describe('application OIDC browser return flow', () => {
  it('preserves returnTo across the initial silent SSO login_required callback and interactive login', async () => {
    let finishSilentSso!: (authenticated: boolean) => void;
    keycloakMocks.init.mockReset().mockImplementationOnce(() => new Promise(resolve => { finishSilentSso = resolve; }));

    const initialLogin = renderBrowserApp();
    await waitFor(() => expect(keycloakMocks.init).toHaveBeenCalledWith(expect.objectContaining({ onLoad: 'check-sso', redirectUri: `${window.location.origin}/auth/callback` })));
    const savedPath = JSON.parse(window.localStorage.getItem('compareshop-auth-return-to-fallback') || '{}') as { path?: string; expiresAt?: number };
    expect(savedPath.path).toBe('/products');
    expect(Object.keys(savedPath).sort()).toEqual(['expiresAt', 'path']);
    expect(JSON.stringify(savedPath)).not.toMatch(/token|identity/i);

    // Keycloak's initial check-sso can return to the same callback route with login_required before interactive login starts.
    initialLogin.unmount();
    await act(async () => { finishSilentSso(false); });
    await act(async () => { await Promise.resolve(); });
    keycloakMocks.init.mockImplementation(async () => window.location.pathname === '/auth/callback' && !new URLSearchParams(window.location.search).has('error'));

    setBrowserPath('/auth/callback?error=login_required&state=silent-state');
    const silentCallback = renderBrowserApp();
    await waitFor(() => expect(keycloakMocks.login).toHaveBeenCalledWith(expect.objectContaining({ redirectUri: `${window.location.origin}/auth/callback` })));
    expect(screen.getByTestId('current-route')).toHaveTextContent('/login?returnTo=%2Fproducts');
    expect(window.localStorage.getItem('compareshop-auth-return-to-fallback')).toContain('/products');

    // The following full-page Keycloak return starts a fresh app at the successful callback route.
    silentCallback.unmount();
    window.sessionStorage.clear();
    document.cookie = 'compareshop-auth-return-to=; Path=/; Max-Age=0; SameSite=Lax';
    setBrowserPath('/auth/callback?code=authorization-code&state=interactive-state');
    renderBrowserApp();

    expect(await screen.findByRole('heading', { name: 'Products' })).toBeInTheDocument();
    expect(screen.getByTestId('current-route')).toHaveTextContent('/products');
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
    expect(document.cookie).not.toContain('compareshop-auth-return-to=');
    expect(keycloakMocks.clearToken).not.toHaveBeenCalled();
  });

  it('stops after one silent SSO callback retry and offers login and logout actions', async () => {
    keycloakMocks.init.mockReset().mockResolvedValue(false);
    keycloakMocks.login.mockImplementation(async () => undefined);
    setBrowserPath('/auth/callback?error=login_required');
    const firstCallback = renderBrowserApp();

    await waitFor(() => expect(screen.getByTestId('current-route')).toHaveTextContent('/login?returnTo=%2F'));
    expect(window.sessionStorage.getItem('compareshop-auth-callback-retried')).toBe('1');
    firstCallback.unmount();

    setBrowserPath('/auth/callback?error=login_required');
    renderBrowserApp();
    expect(await screen.findByRole('heading', { name: 'Không thể hoàn tất đăng nhập' })).toBeInTheDocument();
    expect(screen.getByText(/Keycloak không thể hoàn tất phiên đăng nhập \(login_required\)/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Đăng nhập lại' })).toHaveAttribute('href', '/login');
    expect(screen.getByRole('button', { name: 'Đăng xuất' })).toBeInTheDocument();
    expect(keycloakMocks.login).toHaveBeenCalledOnce();

    cleanup();
    window.sessionStorage.clear();
    keycloakMocks.login.mockClear();
    setBrowserPath('/auth/callback?error=login_required');
    renderBrowserApp();
    await waitFor(() => expect(screen.getByTestId('current-route')).toHaveTextContent('/login?returnTo=%2F'));
    expect(window.sessionStorage.getItem('compareshop-auth-callback-retried')).toBe('1');
    expect(keycloakMocks.login).toHaveBeenCalledOnce();
  });

  it('keeps a successful callback authenticated, loads empty permissions, and shows an access notice without relogin', async () => {
    keycloakMocks.init.mockReset().mockResolvedValue(true);
    setBrowserPath('/auth/callback#state=valid-state&code=valid-code');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ permissions: [] })));

    renderBrowserApp();

    expect(await screen.findByRole('heading', { name: 'Chưa được cấp quyền truy cập' })).toBeInTheDocument();
    expect(screen.getByTestId('current-route')).toHaveTextContent('/');
    await waitFor(() => expect(vi.mocked(fetch).mock.calls.some(([input]) => String(input).includes('/admin/me/permissions'))).toBe(true));
    expect(keycloakMocks.login).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Đăng xuất' })).toBeInTheDocument();
  });

  it('stops the login loop and explains a missing refresh token after a successful callback', async () => {
    keycloakMocks.init.mockReset().mockResolvedValue(true);
    keycloakMocks.updateToken.mockReset().mockRejectedValue(new Error('Unable to update token, no refresh token available.'));
    setBrowserPath('/auth/callback#state=valid-state&code=valid-code');

    renderBrowserApp();

    expect(await screen.findByRole('heading', { name: 'Không thể làm mới phiên đăng nhập' })).toBeInTheDocument();
    expect(screen.getByText(/không có refresh token nên không thể làm mới/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Đăng xuất' })).toBeInTheDocument();
    expect(screen.getByTestId('current-route')).toHaveTextContent('/');
    expect(keycloakMocks.login).not.toHaveBeenCalled();
    expect(keycloakMocks.clearToken).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('restores /products through the real LoginRoute and callback route after tab state and cookies are lost', async () => {
    const loginPage = renderBrowserApp();
    await waitFor(() => expect(keycloakMocks.login).toHaveBeenCalledWith(expect.objectContaining({ redirectUri: `${window.location.origin}/auth/callback` })));
    expect(window.localStorage.getItem('compareshop-auth-return-to-fallback')).toContain('/products');

    // Model the full document navigation Keycloak performs: the app mounts again at its callback URL.
    loginPage.unmount();
    window.sessionStorage.clear();
    setBrowserPath('/auth/callback');
    renderBrowserApp();

    expect(await screen.findByRole('heading', { name: 'Products' })).toBeInTheDocument();
    expect(screen.getByTestId('current-route')).toHaveTextContent('/products');
    expect(window.sessionStorage.length).toBe(0);
    expect(window.localStorage.length).toBe(0);
    expect(document.cookie).not.toContain('compareshop-auth-return-to=');
    expect(keycloakMocks.clearToken).not.toHaveBeenCalled();
  });

  it('restores a directly opened /blog route after the authenticated check-sso callback', async () => {
    setBrowserPath('/blog?status=Published#articles');
    let finishSilentSso!: (authenticated: boolean) => void;
    keycloakMocks.init.mockReset().mockImplementationOnce(() => new Promise(resolve => { finishSilentSso = resolve; }));
    const directEntry = renderBrowserApp();

    await waitFor(() => expect(keycloakMocks.init).toHaveBeenCalled());
    expect(window.localStorage.getItem('compareshop-auth-return-to-fallback')).toContain('/blog?status=Published#articles');

    directEntry.unmount();
    await act(async () => { finishSilentSso(false); });
    await act(async () => { await Promise.resolve(); });
    window.sessionStorage.clear();
    document.cookie = 'compareshop-auth-return-to=; Path=/; Max-Age=0; SameSite=Lax';
    setBrowserPath('/auth/callback?code=authorization-code&state=keycloak-state');
    keycloakMocks.init.mockReset().mockResolvedValue(true);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ permissions: ['articles.read'] })));
    renderBrowserApp();

    await waitFor(() => expect(screen.getByTestId('current-route')).toHaveTextContent('/blog?status=Published'));
    expect(screen.getByTestId('current-route')).toHaveTextContent('#articles');
    expect(await screen.findByRole('heading', { name: 'Blog' })).toBeInTheDocument();
    expect(window.localStorage.getItem('compareshop-auth-return-to-fallback')).toBeNull();
  });

  it('keeps a protocol-relative return target on the application origin after login', async () => {
    setBrowserPath('/login?returnTo=%2F%2Fevil.example%2Fadmin');
    const loginPage = renderBrowserApp();
    await waitFor(() => expect(keycloakMocks.login).toHaveBeenCalled());
    loginPage.unmount();
    setBrowserPath('/auth/callback?code=authorization-code&state=keycloak-state');
    renderBrowserApp();

    expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
    expect(screen.getByTestId('current-route')).toHaveTextContent('/');
    expect(screen.queryByText(/evil\.example/)).not.toBeInTheDocument();
    expect(window.localStorage.length).toBe(0);
    expect(document.cookie).not.toContain('compareshop-auth-return-to=');
  });

  it('does not refetch permissions or show the permissions loading screen when switching sections', async () => {
    let permissionFetches = 0;
    vi.stubGlobal('fetch', vi.fn().mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);
      const isPermissions = url.includes('/admin/me/permissions');
      if (isPermissions) permissionFetches++;
      const body = isPermissions
        ? { permissions: ['dashboard.read', 'products.read'] }
        : { items: [], pageNumber: 1, pageSize: 20, totalItems: 0 };
      return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    }));
    setBrowserPath('/');
    keycloakMocks.init.mockReset().mockResolvedValue(true);
    renderBrowserApp();

    await screen.findByRole('heading', { name: 'Dashboard' });
    expect(permissionFetches).toBe(1);

    fireEvent.click(screen.getByRole('button', { name: 'Open navigation' }));
    fireEvent.click(await screen.findByRole('link', { name: /Products/ }));

    await screen.findByRole('heading', { name: 'Products' });
    expect(screen.queryByText('Đang tải quyền truy cập')).not.toBeInTheDocument();
    expect(permissionFetches).toBe(1);
  });
});
