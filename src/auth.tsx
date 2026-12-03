import Keycloak from 'keycloak-js';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { adminRequest, MissingRefreshTokenError } from './api-client';
import { clearPostLogout, consumePostLogout, consumeReturnPath, markPostLogout, safeReturnPath, storeReturnPath } from './auth-utils';
import { fetchPermissions } from './auth-service';
import { appConfig } from './app-config';
import { Button, Card } from './ui';
import './auth-login.css';
import './auth-forbidden.css';

type AuthStatus = 'loading' | 'authenticated' | 'anonymous' | 'logging-out' | 'error';
type PermissionState = 'loading' | 'ready' | 'error';
export type AuthContextValue = {
  status: AuthStatus;
  permissionState: PermissionState;
  permissions: string[];
  userName: string;
  error: string | null;
  callbackError: string | null;
  keycloak: Keycloak;
  retryPermissions: () => void;
  login: (returnTo?: string) => Promise<void>;
  logout: () => Promise<void>;
  clearSession: () => void;
  requestAdmin: (path: string, init?: RequestInit, options?: { redirectOnForbidden?: boolean }) => Promise<Response>;
  postLogout: boolean;
};

const callbackUrl = `${window.location.origin}/auth/callback`;
const silentSsoErrors = new Set(['login_required', 'interaction_required', 'consent_required', 'account_selection_required']);
const callbackRetryKey = 'compareshop-auth-callback-retried';
const keycloak = new Keycloak({
  url: appConfig.KEYCLOAK_URL,
  realm: appConfig.KEYCLOAK_REALM,
  clientId: appConfig.KEYCLOAK_CLIENT_ID,
});
let initialization: Promise<boolean> | undefined;
let postLogoutMarkerChecked = false;

function requestedPath(): string {
  const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  if (current === '/login' || current === '/auth/callback') return '/';
  return safeReturnPath(current);
}

export function AuthLoadingScreen({ message = 'Đang xác thực phiên đăng nhập…' }: { message?: string }) {
  return <main className="auth-canvas studio-login"><section className="auth-card" role="status"><Brand /><h1>{message}</h1><p>Vui lòng chờ trong giây lát để đăng nhập an toàn.</p><div className="auth-spinner" aria-label="Đang tải" /><div className="auth-status">Đang kết nối với Keycloak…</div></section></main>;
}

function Brand() {
  return <div className="auth-brand"><span className="auth-mark" aria-hidden="true">C</span><span>CompareShop<small>ADMIN CONSOLE</small></span></div>;
}

export function LoginPage({ returnTo: routeReturnTo }: { returnTo?: string } = {}) {
  const auth = useAuth();
  const [searchParams] = useSearchParams();
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const loginStarted = useRef(false);
  const beginLogin = useCallback(async () => {
    if (loginStarted.current) return;
    loginStarted.current = true;
    setStarting(true);
    setError(null);
    try {
      const returnTo = safeReturnPath(routeReturnTo || searchParams.get('returnTo') || requestedPath());
      await auth.login(returnTo);
    } catch {
      loginStarted.current = false;
      setStarting(false);
      setError('Không thể kết nối với Keycloak. Vui lòng thử lại.');
    }
  }, [auth, starting, routeReturnTo, searchParams]);

  useEffect(() => {
    if (auth.status === 'anonymous' && !auth.postLogout) void beginLogin();
    if (auth.status === 'error') setError('Không thể khởi tạo đăng nhập an toàn. Vui lòng thử lại.');
  }, [auth.status, beginLogin]);

  return <main className="auth-canvas studio-login">
    <Card as="section" className="auth-card studio-login-card">
    <Brand />
    <h1>{auth.postLogout ? 'Bạn đã đăng xuất' : 'Đang chuyển đến trang đăng nhập'}</h1>
    <p>{auth.postLogout ? 'Phiên làm việc đã được đóng. Đăng nhập lại khi bạn sẵn sàng.' : 'Vui lòng chờ trong giây lát để đăng nhập an toàn.'}</p>
    {starting && !error ? <><div className="auth-spinner" role="status" aria-label="Đang chuyển hướng" /><div className="auth-status">Đang kết nối với Keycloak…</div></> : error ? <div className="auth-error" role="alert">{error}</div> : auth.postLogout ? null : <div className="auth-status">Phiên đăng nhập chưa sẵn sàng.</div>}
    <Button className="studio-login-action" tone="primary" type="button" onClick={() => void beginLogin()} disabled={starting}>{auth.postLogout ? 'Đăng nhập lại' : 'Thử đăng nhập lại'}</Button>
    <p className="auth-foot">{auth.postLogout ? 'Bạn có thể đóng trang này hoặc đăng nhập lại.' : 'Nếu trang không tự mở, chọn nút phía trên để tiếp tục.'}</p>
    </Card>
  </main>;
}

export function CallbackPage() {
  const auth = useAuth();
  const navigate = useNavigate();
  const retryAlreadyUsed = window.sessionStorage.getItem(callbackRetryKey) === '1';
  const redirectToLogin = auth.status === 'anonymous' && auth.callbackError !== null && silentSsoErrors.has(auth.callbackError) && !retryAlreadyUsed;
  useEffect(() => {
    if (auth.status === 'authenticated') {
      const target = consumeReturnPath();
      navigate(target, { replace: true });
    } else if (redirectToLogin) {
      window.sessionStorage.setItem(callbackRetryKey, '1');
      const target = consumeReturnPath();
      navigate(`/login?returnTo=${encodeURIComponent(target)}`, { replace: true });
    }
  }, [auth.status, navigate, redirectToLogin]);
  if (auth.status === 'error' || (auth.status === 'anonymous' && !redirectToLogin)) return <main className="auth-canvas"><section className="auth-card"><Brand /><h1>Không thể hoàn tất đăng nhập</h1><p>{auth.callbackError ? `Keycloak không thể hoàn tất phiên đăng nhập (${auth.callbackError}). Hãy đăng nhập lại hoặc đăng xuất khỏi phiên hiện tại.` : 'Phiên đăng nhập chưa được xác nhận. Hãy đăng nhập lại hoặc đăng xuất khỏi phiên hiện tại.'}</p><div className="auth-actions"><a className="auth-primary" href="/login" onClick={() => window.sessionStorage.removeItem(callbackRetryKey)}>Đăng nhập lại</a><button className="auth-secondary" type="button" onClick={() => void auth.logout()}>Đăng xuất</button></div></section></main>;
  return <AuthLoadingScreen message="Đang hoàn tất đăng nhập" />;
}

export function ForbiddenPage() {
  const { logout } = useAuth();
  return <main className="auth-canvas studio-forbidden"><Card as="section" aria-labelledby="forbidden-title" className="auth-card auth-forbidden studio-forbidden-card">
    <Brand /><div className="auth-error-icon" role="img" aria-label="Không được phép">!</div>
    <h1 id="forbidden-title">Bạn không có quyền truy cập</h1>
    <p>Tài khoản hiện tại không được phép xem trang này. Hãy quay lại hoặc đăng xuất để dùng tài khoản khác.</p>
    <div className="auth-actions"><Button tone="primary" className="studio-forbidden-primary" onClick={() => window.history.length > 1 ? window.history.back() : window.location.assign('/')}>Quay lại</Button><Button tone="secondary" className="studio-forbidden-secondary" onClick={() => void logout()}>Đăng xuất</Button></div>
  </Card></main>;
}

export function PermissionFailure() {
  const { retryPermissions, logout, error } = useAuth();
  const missingRefreshToken = error?.includes('không có refresh token') === true;
  return <main className="auth-canvas"><section className="auth-card"><Brand /><h1>{missingRefreshToken ? 'Không thể làm mới phiên đăng nhập' : 'Không tải được quyền truy cập'}</h1><p>{missingRefreshToken ? error : 'Không thể xác nhận quyền hiện tại. Các tính năng được bảo vệ đang tạm ẩn.'}</p><div className="auth-actions">{!missingRefreshToken && <button className="auth-primary" onClick={retryPermissions}>Thử lại</button>}<button className="auth-secondary" type="button" onClick={() => void logout()}>Đăng xuất</button></div></section></main>;
}

export function NoPermissionsPage() {
  const { logout } = useAuth();
  return <main className="auth-canvas"><section className="auth-card"><Brand /><h1>Chưa được cấp quyền truy cập</h1><p>Tài khoản đã đăng nhập thành công nhưng hiện chưa được cấp quyền sử dụng Admin Console. Hãy liên hệ quản trị viên hoặc đăng xuất.</p><div className="auth-actions"><button className="auth-secondary" type="button" onClick={() => void logout()}>Đăng xuất</button></div></section></main>;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  // react-router's navigate identity is not stable across route changes.
  // Reading it through a ref (instead of a useCallback dependency) keeps
  // refreshPermissions/requestAdmin stable across navigation, so switching
  // sections doesn't retrigger the permissions fetch and loading screen.
  const navigateRef = useRef(navigate);
  useEffect(() => { navigateRef.current = navigate; }, [navigate]);
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [permissionState, setPermissionState] = useState<PermissionState>('loading');
  const [permissions, setPermissions] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [callbackError, setCallbackError] = useState<string | null>(null);
  const [permissionAttempt, setPermissionAttempt] = useState(0);
  const [postLogout, setPostLogout] = useState(false);

  useEffect(() => {
    let active = true;
    if (window.location.pathname === '/auth/callback') {
      const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
      const queryError = new URLSearchParams(window.location.search).get('error');
      setCallbackError(hashParams.get('error') || queryError);
    }
    if (!postLogoutMarkerChecked) {
      postLogoutMarkerChecked = true;
      if (consumePostLogout()) setPostLogout(true);
    }
    // check-sso may redirect through the callback before LoginPage starts an interactive login.
    if (window.location.pathname === '/login') {
      const requestedReturnPath = new URLSearchParams(window.location.search).get('returnTo');
      if (requestedReturnPath !== null) storeReturnPath(safeReturnPath(requestedReturnPath));
    }
    // check-sso may send a directly opened protected route through the
    // callback URL. Preserve that route before Keycloak changes location.
    const { pathname, search, hash } = window.location;
    if (pathname !== '/' && pathname !== '/login' && pathname !== '/auth/callback' && pathname !== '/forbidden') {
      storeReturnPath(`${pathname}${search}${hash}`);
    }
    initialization ??= keycloak.init({ onLoad: 'check-sso', pkceMethod: 'S256', checkLoginIframe: false, redirectUri: callbackUrl });
    const currentInitialization = initialization;
    currentInitialization.then((authenticated) => {
      if (active) {
        if (authenticated) window.sessionStorage.removeItem(callbackRetryKey);
        setStatus(authenticated ? 'authenticated' : 'anonymous');
      }
    }).catch(() => {
      if (active) { setError('Keycloak initialization failed'); setStatus('error'); }
    }).finally(() => {
      if (initialization === currentInitialization) initialization = undefined;
    });
    return () => { active = false; };
  }, []);

  const refreshPermissions = useCallback(async () => {
    if (status !== 'authenticated') return;
    setPermissionState('loading');
    setPermissions([]);
    setError(null);
    try {
      const loadedPermissions = await fetchPermissions(keycloak, () => {
        keycloak.clearToken();
        setStatus('anonymous');
      }, () => navigateRef.current('/forbidden', { replace: true }));
      setPermissions(loadedPermissions);
      setPermissionState('ready');
    } catch (reason) {
      setPermissions([]);
      setError(reason instanceof MissingRefreshTokenError
        ? 'Phiên đăng nhập không có refresh token nên không thể làm mới. Hãy đăng xuất và báo quản trị viên kiểm tra cấu hình đăng nhập.'
        : reason instanceof Error ? reason.message : 'Permission request failed');
      setPermissionState('error');
      if (reason instanceof Error && (reason.message.includes('refresh') || reason.message.includes('token')) && !(reason instanceof MissingRefreshTokenError)) {
        keycloak.clearToken();
        setStatus('anonymous');
      }
    }
  }, [status, permissionAttempt]);

  useEffect(() => { void refreshPermissions(); }, [refreshPermissions]);

  const login = useCallback((returnTo?: string) => {
    setPostLogout(false);
    clearPostLogout();
    if (returnTo) storeReturnPath(safeReturnPath(returnTo));
    return keycloak.login({ redirectUri: callbackUrl, scope: 'openid profile email' });
  }, []);
  const logout = useCallback(() => {
    setPermissions([]);
    setPermissionState('loading');
    setStatus('logging-out');
    markPostLogout();
    return keycloak.logout({ redirectUri: `${window.location.origin}/login` }).catch((reason: unknown) => {
      clearPostLogout();
      setError(reason instanceof Error ? reason.message : 'Keycloak logout failed');
      setStatus('error');
    });
  }, []);
  const clearSession = useCallback(() => {
    keycloak.clearToken();
    setPermissions([]);
    setStatus('anonymous');
    setPermissionState('loading');
  }, []);
  const requestAdmin = useCallback((path: string, init?: RequestInit, options?: { redirectOnForbidden?: boolean }) => adminRequest(keycloak, path, init, clearSession, () => { if (options?.redirectOnForbidden !== false) navigateRef.current('/forbidden', { replace: true }); }), [clearSession]);
  const value = useMemo<AuthContextValue>(() => ({
    status, permissionState, permissions, callbackError,
    postLogout,
    userName: status === 'authenticated' ? String(keycloak.tokenParsed?.name || keycloak.tokenParsed?.preferred_username || keycloak.tokenParsed?.email || 'Admin') : 'Admin',
    error, keycloak, retryPermissions: () => setPermissionAttempt(value => value + 1), login, logout, clearSession, requestAdmin,
  }), [status, permissionState, permissions, callbackError, postLogout, error, login, logout, clearSession, requestAdmin]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);
export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used within AuthProvider');
  return value;
}
