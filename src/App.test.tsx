import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { BrowserRouter, MemoryRouter, useLocation } from 'react-router-dom';
import { App } from './App';
import { getCountries } from './countries/countries-api';
import { getComplaints } from './complaints/complaints-api';

const auth = vi.hoisted(() => ({
  status: 'authenticated' as 'authenticated' | 'anonymous' | 'logging-out',
  permissionState: 'ready' as 'ready' | 'loading',
  permissions: ['dashboard.read'] as string[],
  requestAdmin: vi.fn(),
  logout: vi.fn(),
  userName: 'Test Admin',
}));

vi.mock('./auth', () => ({
  AuthProvider: ({ children }: { children: React.ReactNode }) => children,
  useAuth: () => ({
    status: auth.status, permissionState: auth.permissionState, permissions: auth.permissions,
    userName: auth.userName, logout: auth.logout, requestAdmin: auth.requestAdmin,
  }),
  AuthLoadingScreen: ({ message }: { message?: string }) => <div>{message}</div>,
  CallbackPage: () => null,
  ForbiddenPage: () => null,
  LoginPage: ({ returnTo }: { returnTo?: string }) => <div>Login page: {returnTo}</div>,
  NoPermissionsPage: () => <div>No permissions page</div>,
  PermissionFailure: () => null,
}));

vi.mock('./BannedItems', () => ({
  BannedItemsRoute: () => {
    const location = useLocation();
    return <div>Banned items page: {location.pathname}</div>;
  },
}));

vi.mock('./countries/countries-api', async () => ({
  ...(await vi.importActual<typeof import('./countries/countries-api')>('./countries/countries-api')),
  getCountries: vi.fn().mockResolvedValue([]),
}));
vi.mock('./complaints/complaints-api', async () => ({
  ...(await vi.importActual<typeof import('./complaints/complaints-api')>('./complaints/complaints-api')),
  getComplaints: vi.fn().mockResolvedValue({ items: [], page: 1, pageSize: 20, totalCount: 0 }),
}));

function renderApp(initialEntry = '/') {
  return render(<MemoryRouter initialEntries={[initialEntry]}><App /></MemoryRouter>);
}

it('renders SoGia throughout the Admin brand shell without the former brand in the DOM', () => {
  renderApp('/');

  expect(document.querySelector('.admin-brand')).toHaveTextContent('SoGiaAdmin console');
  expect(document.querySelector('.mobile-brand')).toHaveTextContent('SoGia Admin');
  expect(document.querySelector('.admin-breadcrumb')).toHaveTextContent('SoGia Admin');
  expect(document.body.textContent).not.toContain('GiaTot');
});

describe('Countries route', () => {
  it('shows Countries in navigation and renders the page for countries.read', async () => {
    auth.permissions = ['countries.read'];
    renderApp('/countries');
    expect(screen.getByRole('link', { name: /Countries/ })).toHaveAttribute('href', '/countries');
    expect(await screen.findByRole('heading', { name: 'Countries' })).toBeInTheDocument();
    expect(await screen.findByText('No countries yet')).toBeInTheDocument();
  });

  it('denies direct page access when countries.read is missing', () => {
    renderApp('/countries');
    expect(screen.queryByRole('heading', { name: 'Countries' })).not.toBeInTheDocument();
  });
});

describe('Complaints routes', () => {
  it('shows the content navigation and loads the actual /complaints route for complaints.manage', async () => {
    auth.permissions = ['complaints.manage'];
    renderApp('/complaints');
    expect(screen.getByRole('link', { name: /Khiếu nại/ })).toHaveAttribute('href', '/complaints');
    expect(await screen.findByRole('heading', { name: 'Quản lý khiếu nại' })).toBeInTheDocument();
    expect(document.querySelector('.admin-breadcrumb')).toHaveTextContent('Khiếu nại');
  });
  it('hides the navigation and denies direct complaint routes without the permission', () => {
    auth.permissions = ['dashboard.read'];
    renderApp('/complaints/c1');
    expect(screen.queryByRole('link', { name: 'Khiếu nại' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Chi tiết khiếu nại' })).not.toBeInTheDocument();
    expect(getComplaints).not.toHaveBeenCalled();
  });
});

function RouteProbe() {
  const location = useLocation();
  return <output data-testid="current-route">{location.pathname}{location.search}</output>;
}

afterEach(() => {
  cleanup();
  auth.permissions = ['dashboard.read'];
  auth.status = 'authenticated';
  auth.permissionState = 'ready';
  auth.requestAdmin.mockReset();
  vi.mocked(getCountries).mockResolvedValue([]);
  vi.mocked(getComplaints).mockResolvedValue({ items: [], page: 1, pageSize: 20, totalCount: 0 });
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  window.history.replaceState({}, '', '/');
  window.localStorage.removeItem('admin-studio-theme');
  window.localStorage.removeItem('giatot-admin-feature-flags');
});

describe('mobile application navigation', () => {
  it('adds route-specific help before Search in the shared header', () => {
    renderApp('/affiliate-links');

    const help = screen.getByRole('button', { name: 'Hướng dẫn trang này' });
    const search = screen.getByRole('button', { name: 'Mở thanh lệnh' });
    expect(help.compareDocumentPosition(search) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(auth.requestAdmin).not.toHaveBeenCalled();
    fireEvent.click(help);
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Affiliate Links');
    expect(screen.getByText('🔒 Chưa gắn permission — mọi admin đã đăng nhập đều xem được qua URL trực tiếp.')).toBeInTheDocument();
  });

  it('renders Feature Flags with Studio switches and preserves toggle behavior', () => {
    auth.permissions = ['feature_flags.read'];
    renderApp('/feature-flags');
    expect(screen.getByRole('heading', { name: 'Feature Flags' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Feature flag modules' })).toBeInTheDocument();
    expect(screen.getByText('16/16 features enabled')).toBeInTheDocument();
    const products = screen.getByRole('switch', { name: 'Enable Products' });
    expect(products).toBeChecked();
    fireEvent.click(products);
    expect(products).not.toBeChecked();
    expect(screen.getByText('15/16 features enabled')).toBeInTheDocument();
    expect(JSON.parse(window.localStorage.getItem('giatot-admin-feature-flags') || '{}')).toMatchObject({ products: false });
    const enableAll = screen.getByRole('button', { name: 'Enable all' });
    expect(enableAll).toHaveClass('studio-button-secondary');
    fireEvent.click(enableAll);
    expect(products).toBeChecked();
    expect(screen.getByText('16/16 features enabled')).toBeInTheDocument();
  });

  it('opens a permission-filtered command palette with Ctrl+K and navigates to selected page', () => {
    auth.permissions = ['dashboard.read', 'products.read', 'matching.read'];
    renderApp('/');
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    const palette = screen.getByRole('dialog', { name: 'Thanh lệnh' });
    expect(within(palette).getByRole('link', { name: /Products/ })).toBeInTheDocument();
    expect(within(palette).getByRole('link', { name: /Product Matching/ })).toBeInTheDocument();
    expect(within(palette).queryByRole('link', { name: /Users & Roles/ })).not.toBeInTheDocument();
    fireEvent.click(within(palette).getByRole('link', { name: /Products/ }));
    expect(screen.getByRole('heading', { name: 'Products' })).toBeInTheDocument();
  });

  it('persists a theme choice and handles unavailable local storage', () => {
    auth.permissions = ['dashboard.read'];
    renderApp('/');
    const toggle = screen.getByRole('button', { name: /Chuyển sang giao diện/i });
    fireEvent.click(toggle);
    expect(document.querySelector('.studio-shell')).toHaveAttribute('data-theme', 'dark');
    expect(window.localStorage.getItem('admin-studio-theme')).toBe('dark');
  });

  it('keeps theme changes working when local storage reads and writes throw', () => {
    auth.permissions = ['dashboard.read'];
    const getItem = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('storage blocked'); });
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('storage blocked'); });
    const mounted = renderApp('/');
    fireEvent.click(screen.getByRole('button', { name: 'Chuyển sang giao diện tối' }));
    expect(document.querySelector('.studio-shell')).toHaveAttribute('data-theme', 'dark');
    expect(setItem).toHaveBeenCalled();
    mounted.unmount();
    renderApp('/');
    // Without persistence, the selected theme lasts for this session; reload uses the system default.
    expect(document.querySelector('.studio-shell')).toHaveAttribute('data-theme', 'light');
    getItem.mockRestore(); setItem.mockRestore();
  });

  it('shows the pending matching count and notice only to users with matching permission', () => {
    auth.permissions = ['dashboard.read', 'matching.read'];
    auth.requestAdmin.mockResolvedValue(Response.json([{ id: 1 }, { id: 2 }, { id: 3 }]));
    renderApp('/');
    return screen.findByRole('link', { name: /Product Matching/ }).then(link => {
      expect(link).toHaveTextContent('3');
      fireEvent.click(screen.getByRole('button', { name: /Thông báo/ }));
      expect(screen.getByText(/3 mục đang chờ ghép/)).toBeInTheDocument();
    });
  });

  it('renders the shared component reference on its actual route for settings managers', () => {
    auth.permissions = ['settings.manage'];
    renderApp('/studio-components');
    expect(screen.getByRole('heading', { name: 'Studio components' })).toBeInTheDocument();
    expect(screen.getByText(/Component reference/)).toBeInTheDocument();
    expect(document.querySelector('.admin-breadcrumb')).toHaveTextContent('SoGia Admin / Studio components');
  });

  it('renders Settings on its existing /settings route', () => {
    auth.permissions = ['settings.manage'];
    renderApp('/settings');

    expect(screen.getByRole('heading', { name: 'Settings' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'General' })).toBeInTheDocument();
    expect(document.querySelector('.admin-breadcrumb')).toHaveTextContent('SoGia Admin / Settings');
    expect(auth.requestAdmin).toHaveBeenCalledWith('/admin/settings', expect.objectContaining({ signal: expect.any(AbortSignal) }), { redirectOnForbidden: false });
  });

  it('loads Files on the existing /files route for users with files.read', async () => {
    auth.permissions = ['files.read'];
    auth.requestAdmin.mockResolvedValue(Response.json({ items: [], pageNumber: 1, pageSize: 10, totalItems: 0 }));
    renderApp('/files');

    expect(screen.getByRole('heading', { name: 'Files' })).toBeInTheDocument();
    expect(document.querySelector('.admin-breadcrumb')).toHaveTextContent('SoGia Admin / Files');
    expect(await screen.findByText(/No files found/)).toBeInTheDocument();
    expect(auth.requestAdmin).toHaveBeenCalledWith('/admin/files?page=1&pageSize=10', expect.objectContaining({ signal: expect.any(AbortSignal) }));
  });

  it('loads Price History on the existing /price-history route with the authenticated API client', async () => {
    auth.requestAdmin.mockResolvedValue(Response.json({ items: [], pageNumber: 1, pageSize: 100, totalItems: 0 }));
    renderApp('/price-history');

    expect(screen.getByRole('heading', { name: 'Price History' })).toBeInTheDocument();
    expect(await screen.findByText('Choose a product and shop to view price history')).toBeInTheDocument();
    expect(auth.requestAdmin).toHaveBeenCalledWith('/admin/products?page=1&pageSize=100', expect.objectContaining({ signal: expect.any(AbortSignal) }));
  });

  it('shows the product details breadcrumb for a nested product route', () => {
    auth.permissions = ['products.read'];
    renderApp('/products/42');

    expect(document.querySelector('.admin-breadcrumb')).toHaveTextContent('SoGia Admin / Products / Product details');
  });

  it('denies the /files route without files.read and makes no Files API request', () => {
    render(<MemoryRouter initialEntries={['/files']}><App /><RouteProbe /></MemoryRouter>);

    expect(screen.getByTestId('current-route')).toHaveTextContent('/forbidden');
    expect(screen.queryByRole('heading', { name: 'Files' })).not.toBeInTheDocument();
    expect(auth.requestAdmin).not.toHaveBeenCalled();
  });

  it('loads Audit Logs at the real /audit-logs route using the authenticated API request', async () => {
    auth.permissions = ['audit_logs.read'];
    auth.requestAdmin.mockResolvedValue(new Response(JSON.stringify({ items: [], pageNumber: 1, pageSize: 50, totalItems: 0 }), { status: 200 }));
    renderApp('/audit-logs');

    expect(screen.getByRole('heading', { name: 'Audit Logs' })).toBeInTheDocument();
    expect(await screen.findByText('No audit logs found.')).toBeInTheDocument();
    expect(auth.requestAdmin).toHaveBeenCalledWith('/admin/audit-logs?page=1&pageSize=50', expect.any(Object));
  });

  it('loads Analytics at the existing /analytics route for admins with analytics.read', () => {
    auth.permissions = ['analytics.read'];
    renderApp('/analytics');

    expect(screen.getByRole('heading', { name: 'Analytics & Revenue' })).toBeInTheDocument();
    expect(document.querySelector('.admin-breadcrumb')).toHaveTextContent('SoGia Admin / Analytics');
    expect(auth.requestAdmin).not.toHaveBeenCalled();
  });

  it('shows Countries in the breadcrumb on the Countries route', async () => {
    auth.permissions = ['countries.read'];
    auth.requestAdmin.mockResolvedValue(Response.json({ items: [] }));
    renderApp('/countries');

    expect(screen.getByRole('heading', { name: 'Countries' })).toBeInTheDocument();
    expect(document.querySelector('.admin-breadcrumb')).toHaveTextContent('SoGia Admin / Countries');
    expect(await screen.findByText('No countries yet')).toBeInTheDocument();
  });

  it('loads the existing Offers route for admins with offers.read', async () => {
    auth.permissions = ['offers.read'];
    auth.requestAdmin.mockResolvedValue(new Response('', { status: 500 }));
    renderApp('/offers');

    expect(screen.getByRole('heading', { name: 'Offers & Prices' })).toBeInTheDocument();
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load offers');
  });

  it('loads Sync Jobs only for admins with sync_jobs.read', async () => {
    auth.permissions = ['sync_jobs.read'];
    auth.requestAdmin.mockResolvedValue(Response.json({ items: [], page: 1, pageSize: 25, totalItems: 0 }));
    renderApp('/sync-jobs');

    expect(screen.getByRole('heading', { name: 'Sync Jobs' })).toBeInTheDocument();
    expect(await screen.findByText('Chưa có Sync Job')).toBeInTheDocument();
    expect(auth.requestAdmin).toHaveBeenCalledWith('/admin/sync-jobs?page=1&pageSize=25', expect.objectContaining({ signal: expect.any(AbortSignal) }));
  });

  it('loads Categories on its real route only for admins with categories.read', async () => {
    auth.permissions = ['categories.read'];
    vi.mocked(getCountries).mockResolvedValue([{ id: 1, code: 'ID', name: 'Indonesia', isActive: true }]);
    auth.requestAdmin.mockResolvedValue(Response.json({ items: [{ id: 7, slug: 'audio', name: 'Audio', isActive: true, countryId: 1 }], pageNumber: 1, pageSize: 20, totalItems: 1 }));
    renderApp('/categories');

    expect(screen.getByRole('heading', { name: 'Categories' })).toBeInTheDocument();
    expect(await screen.findByText('Audio')).toBeInTheDocument();
    expect(auth.requestAdmin).toHaveBeenCalledWith('/admin/categories?page=1&pageSize=20&countryId=1', expect.objectContaining({ signal: expect.any(AbortSignal) }));
  });

  it('loads Home Showcase at its real /home-showcase route behind its dedicated permission', async () => {
    auth.permissions = ['home_showcase.read'];
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/home/showcase')) return Response.json({ featured: [], interestedComputers: [] });
      return Response.json({ items: [] });
    }));
    const emptySlots = Array.from({ length: 15 }, (_, index) => ({ slotIndex: index + 1, product: null }));
    auth.requestAdmin.mockResolvedValue(Response.json({
      draft: { featured: emptySlots, interestedComputers: emptySlots },
      published: { featured: emptySlots, interestedComputers: emptySlots },
    }));
    renderApp('/home-showcase');

    expect(await screen.findByRole('heading', { name: 'Trang chủ' })).toBeInTheDocument();
    expect(document.querySelector('.admin-breadcrumb')).toHaveTextContent('SoGia Admin / Trang chủ');
    expect(screen.getByRole('link', { name: /Trang chủ/ })).toHaveAttribute('href', '/home-showcase');
    expect(auth.requestAdmin).toHaveBeenCalledWith('/admin/home-showcase', expect.objectContaining({ signal: expect.any(AbortSignal) }));
  });

  it('loads Affiliate Platforms on /affiliate-platforms and adds its permission-gated Dữ liệu navigation link', async () => {
    auth.permissions = ['affiliate_platforms.read'];
    auth.requestAdmin.mockResolvedValue(Response.json([]));
    renderApp('/affiliate-platforms');
    expect(await screen.findByRole('heading', { name: 'Affiliate Platforms' })).toBeInTheDocument();
    expect(document.querySelector('.admin-breadcrumb')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Affiliate Platforms/ })).toHaveAttribute('href', '/affiliate-platforms');
    expect(auth.requestAdmin).toHaveBeenCalledWith('/admin/affiliate-platforms', expect.objectContaining({ signal: expect.any(AbortSignal) }));
  });

  it('does not request Affiliate Platforms when affiliate_platforms.read is absent', () => {
    renderApp('/affiliate-platforms');
    expect(auth.requestAdmin).not.toHaveBeenCalled();
    expect(screen.queryByRole('heading', { name: 'Affiliate Platforms' })).not.toBeInTheDocument();
  });

  it('does not request Home Showcase without its read permission', () => {
    renderApp('/home-showcase');
    expect(auth.requestAdmin).not.toHaveBeenCalled();
    expect(screen.queryByRole('heading', { name: 'Trang chủ' })).not.toBeInTheDocument();
  });

  it('does not load Categories when categories.read is absent', () => {
    renderApp('/categories');

    expect(auth.requestAdmin).not.toHaveBeenCalled();
    expect(screen.queryByRole('heading', { name: 'Categories' })).not.toBeInTheDocument();
  });

  it('does not request Sync Jobs when sync_jobs.read is absent', () => {
    renderApp('/sync-jobs');

    expect(auth.requestAdmin).not.toHaveBeenCalled();
    expect(screen.queryByRole('heading', { name: 'Sync Jobs' })).not.toBeInTheDocument();
  });

  it('restores the requested safe route when the login URL is opened with an authenticated session', () => {
    auth.permissions = ['products.read'];
    renderApp('/login?returnTo=%2Fproducts');

    expect(screen.getByRole('heading', { name: 'Products' })).toBeInTheDocument();
  });

  it('navigates an authenticated BrowserRouter login to returnTo before permissions finish loading', () => {
    auth.status = 'authenticated';
    auth.permissionState = 'loading';
    window.history.replaceState({}, '', '/login?returnTo=%2Fproducts');

    render(<BrowserRouter><App /><RouteProbe /></BrowserRouter>);

    expect(screen.getByTestId('current-route')).toHaveTextContent('/products');
    expect(screen.getByText('Đang tải quyền truy cập')).toBeInTheDocument();
  });

  it('keeps protocol-relative login return targets on the app root', () => {
    renderApp('/login?returnTo=%2F%2Fevil.example%2Fadmin');

    expect(screen.getByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
    expect(screen.queryByText(/evil\.example/)).not.toBeInTheDocument();
  });

  it('limits the Products theme scope class to the Products route', () => {
    auth.permissions = ['products.read', 'matching.read'];
    renderApp('/products');

    const adminShell = document.querySelector('.admin-shell');
    expect(adminShell).toHaveClass('products-route');
    expect(adminShell).toHaveAttribute('data-theme', 'light');

    fireEvent.click(screen.getByRole('link', { name: /Product Matching/ }));

    expect(adminShell).not.toHaveClass('products-route');
    expect(screen.getByRole('heading', { name: 'Product Matching' })).toBeInTheDocument();
  });

  it('keeps the login page visible while the user is anonymous', () => {
    auth.status = 'anonymous';
    renderApp('/login?returnTo=%2Fproducts');

    expect(screen.getByText('Login page: /products')).toBeInTheDocument();
  });

  it('passes only the safe fallback from LoginRoute into the login action', () => {
    auth.status = 'anonymous';
    renderApp('/login?returnTo=%2F%2Fevil.example%2Fadmin');

    expect(screen.getByText('Login page: /')).toBeInTheDocument();
  });

  it('shows the logout progress screen instead of navigating to a return target', () => {
    auth.status = 'logging-out';
    renderApp('/login?returnTo=%2Fproducts');

    expect(screen.getByText('Đang đăng xuất')).toBeInTheDocument();
  });

  it('opens an accessible drawer with Banned items for compliance readers and returns focus on Escape', () => {
    auth.permissions = ['compliance.read'];
    renderApp();

    const toggle = screen.getByRole('button', { name: 'Open navigation' });
    fireEvent.click(toggle);

    expect(screen.getByRole('dialog', { name: 'Application navigation' })).toHaveAttribute('aria-modal', 'true');
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('link', { name: /Banned items/ })).toBeInTheDocument();
    expect(within(screen.getByRole('dialog', { name: 'Application navigation' })).getByRole('button', { name: 'Close navigation' })).toHaveFocus();

    fireEvent.keyDown(window, { key: 'Escape' });

    expect(screen.queryByRole('dialog', { name: 'Application navigation' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open navigation' })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByRole('button', { name: 'Open navigation' })).toHaveFocus();
  });

  it('keeps Banned items out of navigation when the user lacks compliance.read', () => {
    renderApp();
    fireEvent.click(screen.getByRole('button', { name: 'Open navigation' }));

    expect(screen.queryByRole('link', { name: /Banned items/ })).not.toBeInTheDocument();
  });

  it('shows an access notice instead of the admin shell when the account has no permissions', () => {
    auth.permissions = [];
    renderApp();
    expect(screen.getByText('No permissions page')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Open navigation' })).not.toBeInTheDocument();
  });

  it('shows only the nav items matching the account\'s granted permissions', () => {
    auth.permissions = ['products.read', 'dashboard.read'];
    renderApp();
    fireEvent.click(screen.getByRole('button', { name: 'Open navigation' }));

    expect(screen.getByRole('link', { name: /Products/ })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Offers & Prices/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Users & Roles/ })).not.toBeInTheDocument();
  });

  it('wraps keyboard focus at both ends of the open drawer', () => {
    renderApp();
    fireEvent.click(screen.getByRole('button', { name: 'Open navigation' }));

    const close = within(screen.getByRole('dialog', { name: 'Application navigation' })).getByRole('button', { name: 'Close navigation' });
    const logout = screen.getByRole('button', { name: 'Đăng xuất' });
    close.focus();
    fireEvent.keyDown(window, { key: 'Tab', shiftKey: true });
    expect(logout).toHaveFocus();
    fireEvent.keyDown(window, { key: 'Tab' });
    expect(close).toHaveFocus();
  });

  it('closes from the drawer close control and restores focus to the hamburger', () => {
    renderApp();
    fireEvent.click(screen.getByRole('button', { name: 'Open navigation' }));
    const dialog = screen.getByRole('dialog', { name: 'Application navigation' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close navigation' }));

    expect(screen.queryByRole('dialog', { name: 'Application navigation' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open navigation' })).toHaveFocus();
  });

  it('closes from the backdrop', () => {
    renderApp();
    fireEvent.click(screen.getByRole('button', { name: 'Open navigation' }));
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss navigation overlay' }));

    expect(screen.queryByRole('dialog', { name: 'Application navigation' })).not.toBeInTheDocument();
  });

  it('closes the drawer after selecting a route', () => {
    auth.permissions = ['compliance.read'];
    renderApp();
    fireEvent.click(screen.getByRole('button', { name: 'Open navigation' }));
    fireEvent.click(screen.getByRole('link', { name: /Banned items/ }));

    expect(screen.getByText('Banned items page: /banned-items')).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Application navigation' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open navigation' })).toHaveFocus();
  });

  it('exposes Light and Dark controls in the mobile header and preserves both theme states', () => {
    renderApp();
    const themeControls = screen.getByRole('group', { name: 'Color theme' });
    const light = within(themeControls).getByRole('button', { name: 'Light' });
    const dark = within(themeControls).getByRole('button', { name: 'Dark' });

    expect(light).toHaveAttribute('aria-pressed', 'true');
    expect(dark).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(dark);
    expect(dark).toHaveAttribute('aria-pressed', 'true');
    expect(document.querySelector('.admin-shell')).toHaveClass('dark');
    expect(document.querySelector('.admin-shell')).toHaveAttribute('data-theme', 'dark');
    fireEvent.click(light);
    expect(light).toHaveAttribute('aria-pressed', 'true');
    expect(document.querySelector('.admin-shell')).not.toHaveClass('dark');
    expect(document.querySelector('.admin-shell')).toHaveAttribute('data-theme', 'light');

    fireEvent.click(screen.getByRole('button', { name: 'Open navigation' }));
    fireEvent.click(screen.getByRole('button', { name: 'Đăng xuất' }));
    expect(auth.logout).toHaveBeenCalledOnce();
  });
});

describe('dashboard API integration', () => {
  const productPage = (totalItems: number) => Response.json({
    items: [{ id: 7, slug: 'catalog-phone', name: 'Catalog Phone', brand: null, description: null, seoTitle: null, seoDescription: null, categoryId: 3, isActive: true }],
    pageNumber: 1, pageSize: 20, totalItems,
  });
  it('renders exactly three KPIs and never requests sync-job data for the removed metric', async () => {
    auth.permissions = ['products.read', 'offers.read', 'shops.read'];
    auth.requestAdmin.mockImplementation(async path => path.startsWith('/admin/products')
      ? productPage(5)
      : path.startsWith('/admin/shops')
        ? Response.json({ items: [], pageNumber: 1, pageSize: 1, totalItems: 3 })
        : Response.json({ items: [], pageNumber: 1, pageSize: 1, totalItems: 3, counts: { all: 3, outlier: 1, stale: 0, outOfStock: 0, inactive: 1 } }));

    renderApp('/');

    expect(await screen.findByText('All catalog products')).toBeInTheDocument();
    const productsCard = screen.getByText('Products total').closest('article')!;
    const offersCard = screen.getByText('Offers active').closest('article')!;
    expect(within(productsCard).getByText('5')).toBeInTheDocument();
    expect(within(offersCard).getByText('2')).toBeInTheDocument();
    expect(within(offersCard).getByText('of 3 offers')).toBeInTheDocument();
    expect(await screen.findByText('All partner shops')).toBeInTheDocument();
    expect(screen.getAllByRole('article')).toHaveLength(3);
    expect(screen.queryByRole('heading', { name: 'Traffic & affiliate clicks' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Data health' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Offers flagged as outlier' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Matching queue' })).not.toBeInTheDocument();
    expect(auth.requestAdmin).toHaveBeenCalledWith('/admin/products?page=1&pageSize=20', expect.objectContaining({ signal: expect.any(AbortSignal) }));
    expect(auth.requestAdmin).toHaveBeenCalledWith('/admin/offers?page=1&pageSize=1&sort=attention&staleHours=72', expect.objectContaining({ signal: expect.any(AbortSignal) }));
    expect(auth.requestAdmin).toHaveBeenCalledWith('/admin/shops?page=1&pageSize=1', expect.objectContaining({ signal: expect.any(AbortSignal) }));
    expect(auth.requestAdmin.mock.calls.some(([path]) => path.includes('pageSize=100'))).toBe(false);
    expect(auth.requestAdmin.mock.calls.some(([path]) => path.startsWith('/admin/sync-jobs'))).toBe(false);
  });

  it('shows denied states without requesting datasets when their read permissions are absent', async () => {
    auth.permissions = ['dashboard.read'];
    renderApp('/');

    expect(await screen.findByText('You do not have permission to view products.')).toBeInTheDocument();
    expect(auth.requestAdmin).not.toHaveBeenCalled();
  });

  it('aborts the remaining KPI reads on unmount and ignores late responses', async () => {
    auth.permissions = ['products.read', 'offers.read'];
    const signals: AbortSignal[] = [];
    const resolvers: Array<(response: Response) => void> = [];
    auth.requestAdmin.mockImplementation((_path, init) => {
      signals.push(init?.signal as AbortSignal);
      return new Promise(resolve => resolvers.push(resolve));
    });

    const view = renderApp('/');
    expect(signals).toHaveLength(2);
    view.unmount();
    expect(signals.every(signal => signal.aborted)).toBe(true);
    resolvers[0](productPage(8));
    resolvers[1](Response.json({ items: [], pageNumber: 1, pageSize: 1, totalItems: 0, counts: { all: 0, outlier: 0, stale: 0, outOfStock: 0, inactive: 0 } }));
    await Promise.resolve();
  });
});
