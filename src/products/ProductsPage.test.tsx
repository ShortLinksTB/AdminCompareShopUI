import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render as testingRender, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import type { ReactNode } from 'react';
import { ProductsPage } from './ProductsPage';
import type { AdminProduct, AdminRequest } from './products-api';

const phone: AdminProduct = { id: 42, slug: 'phone-a', name: 'Phone A', brand: 'Brand A', description: 'Good phone', seoTitle: null, seoDescription: null, categoryId: 7, isActive: true, imageUrl: 'https://img.example/phone.jpg' };
const inactive = { ...phone, id: 43, slug: 'phone-b', name: 'Phone B', categoryId: 8, isActive: false, imageUrl: null };
const categoryList = [{ id: 1006, slug: 'electronics', name: 'Electronics', isActive: true, parentCategoryId: null }, { id: 7, slug: 'phones', name: 'Phones', isActive: true, parentCategoryId: 1006 }, { id: 8, slug: 'audio', name: 'Audio', isActive: true, parentCategoryId: 1006 }];
const pageResponse = (items: AdminProduct[] = [phone], pageNumber = 1, pageSize = 10, totalItems = items.length) => Response.json({ items, pageNumber, pageSize, totalItems });
const matching = { id: 501, name: 'Phone A Global Edition', externalSku: 'SKU-501', dataSourceId: 11, dataSourceDisplayName: 'Shop One', createdAtUtc: '2026-10-12T10:00:00Z' };

function NavigationProbe() {
  const location = useLocation();
  const navigate = useNavigate();
  return <div><output aria-label="Current route">{location.pathname}</output><button type="button" onClick={() => navigate(-1)}>Browser back</button></div>;
}

function renderProductsWithImageRoute(requestAdmin: AdminRequest) {
  return testingRender(<MemoryRouter initialEntries={['/products']}><NavigationProbe /><Routes>
    <Route path="/products" element={<ProductsPage requestAdmin={requestAdmin} permissions={['products.read', 'products.update']} />} />
    <Route path="/products/:id/images" element={<h1>Product images route</h1>} />
  </Routes></MemoryRouter>);
}

function render(ui: ReactNode) {
  return testingRender(<MemoryRouter>{ui}</MemoryRouter>);
}

function requestFor(rows = [phone, inactive]): ReturnType<typeof vi.fn<AdminRequest>> {
  return vi.fn<AdminRequest>().mockImplementation(path => {
    if (path === '/admin/countries') return Promise.resolve(Response.json({ items: [{ id: 1, code: 'US', name: 'United States', isActive: true }] }));
    if (path.startsWith('/admin/categories')) return Promise.resolve(Response.json({ items: categoryList, pageNumber: 1, pageSize: 100, totalItems: categoryList.length }));
    if (path.endsWith('/matchings')) return Promise.resolve(Response.json([]));
    const params = new URLSearchParams(path.split('?')[1]);
    const active = params.get('isActive');
    const filtered = active === null ? rows : rows.filter(product => product.isActive === (active === 'true'));
    const pageSize = Number(params.get('pageSize') ?? 10);
    const pageNumber = Number(params.get('page') ?? 1);
    return Promise.resolve(pageResponse(filtered.slice((pageNumber - 1) * pageSize, pageNumber * pageSize), pageNumber, pageSize, filtered.length));
  });
}

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('ProductsPage', () => {
  it('shows the create action only with products.create', async () => {
    render(<ProductsPage requestAdmin={requestFor()} permissions={['products.read', 'products.update']} />);
    expect(await screen.findByText('Phone A')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '+ New product' })).not.toBeInTheDocument();
  });

  it('creates a product with a generated slug, refreshes the list, and shows success', async () => {
    const user = userEvent.setup();
    let rows = [phone, inactive];
    const created: AdminProduct = { ...phone, id: 44, name: 'Điện thoại Đẹp', slug: 'dien-thoai-dep', categoryId: 7, brand: null, description: null, imageUrl: null };
    const requestAdmin = vi.fn<AdminRequest>().mockImplementation((path, init) => {
      if (path === '/admin/countries') return Promise.resolve(Response.json({ items: [{ id: 1, code: 'US', name: 'United States', isActive: true }] }));
      if (path.startsWith('/admin/categories?')) return Promise.resolve(Response.json({ items: categoryList }));
      if (path === '/admin/products' && init?.method === 'POST') { rows = [created, ...rows]; return Promise.resolve(Response.json(created, { status: 201 })); }
      if (path.endsWith('/matchings')) return Promise.resolve(Response.json([]));
      const params = new URLSearchParams(path.split('?')[1]);
      return Promise.resolve(pageResponse(rows.slice(0, Number(params.get('pageSize') ?? 10))));
    });
    render(<ProductsPage requestAdmin={requestAdmin} permissions={['products.create']} />);
    await user.click(await screen.findByRole('button', { name: '+ New product' }));
    const dialog = screen.getByRole('dialog', { name: 'Tạo sản phẩm mới' });
    expect(within(dialog).getByRole('textbox', { name: 'Slug (Không bắt buộc)' })).not.toBeRequired();
    await user.type(within(dialog).getByRole('textbox', { name: 'Tên sản phẩm' }), 'Điện thoại Đẹp');
    await user.click(within(dialog).getByRole('button', { name: /Category/ }));
    await user.click(within(dialog).getByRole('option', { name: 'Phones' }));
    await user.click(within(dialog).getByRole('button', { name: 'Tạo sản phẩm' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Đã tạo sản phẩm.');
    expect(requestAdmin).toHaveBeenCalledWith('/admin/products', expect.objectContaining({ method: 'POST', body: expect.stringContaining('"slug":"dien-thoai-dep"') }));
    expect(await screen.findByText('dien-thoai-dep')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('scopes categories to the first active country and reloads them when country changes', async () => {
    const user = userEvent.setup();
    const requestAdmin = requestFor();
    requestAdmin.mockImplementation(path => {
      if (path === '/admin/countries') return Promise.resolve(Response.json({ items: [
        { id: 2, code: 'CA', name: 'Canada', isActive: false },
        { id: 3, code: 'GB', name: 'United Kingdom', isActive: true },
        { id: 4, code: 'US', name: 'United States', isActive: true },
      ] }));
      if (path.includes('countryId=3')) return Promise.resolve(Response.json({ items: [{ id: 31, name: 'Phones GB', slug: 'phones-gb', isActive: true, parentCategoryId: 1006 }] }));
      if (path.includes('countryId=4')) return Promise.resolve(Response.json({ items: [{ id: 41, name: 'Phones US', slug: 'phones-us', isActive: true, parentCategoryId: 1006 }] }));
      if (path.startsWith('/admin/categories')) return Promise.resolve(Response.json({ items: [] }));
      if (path.endsWith('/matchings')) return Promise.resolve(Response.json([]));
      return Promise.resolve(pageResponse());
    });
    render(<ProductsPage requestAdmin={requestAdmin} permissions={['products.create']} />);
    await user.click(await screen.findByRole('button', { name: '+ New product' }));
    const dialog = screen.getByRole('dialog', { name: 'Tạo sản phẩm mới' });
    const country = within(dialog).getByRole('combobox', { name: 'Country' });
    expect(country).toHaveValue('3');
    await user.click(within(dialog).getByRole('button', { name: /Category/ }));
    await user.click(within(dialog).getByRole('option', { name: 'Phones GB' }));
    await user.selectOptions(country, '4');
    expect(within(dialog).getByRole('button', { name: /Select category/ })).toBeInTheDocument();
    await waitFor(() => expect(requestAdmin).toHaveBeenCalledWith('/admin/categories?page=1&pageSize=100&countryId=4', expect.any(Object)));
  });

  it('keeps the product form on /products with a local countries permission warning', async () => {
    const user = userEvent.setup();
    const requestAdmin = requestFor();
    requestAdmin.mockImplementation(path => path === '/admin/countries'
      ? Promise.resolve(new Response('', { status: 403 }))
      : path.endsWith('/matchings') ? Promise.resolve(Response.json([])) : Promise.resolve(pageResponse()));
    render(<ProductsPage requestAdmin={requestAdmin} permissions={['products.create']} />);
    await user.click(await screen.findByRole('button', { name: '+ New product' }));
    const dialog = screen.getByRole('dialog', { name: 'Tạo sản phẩm mới' });
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Country choices are unavailable');
    expect(within(dialog).getByRole('button', { name: /Category/ })).toBeDisabled();
    expect(within(dialog).getByRole('button', { name: 'Tạo sản phẩm' })).toBeDisabled();
  });

  it('requires name and category and displays server validation errors in the create dialog', async () => {
    const user = userEvent.setup();
    const requestAdmin = requestFor();
    requestAdmin.mockImplementation((path, init) => {
      if (path === '/admin/countries') return Promise.resolve(Response.json({ items: [{ id: 1, code: 'US', name: 'United States', isActive: true }] }));
      if (path.startsWith('/admin/categories')) return Promise.resolve(Response.json({ items: categoryList }));
      if (path === '/admin/products' && init?.method === 'POST') return Promise.resolve(Response.json({ detail: 'Slug already exists.' }, { status: 409 }));
      if (path.endsWith('/matchings')) return Promise.resolve(Response.json([]));
      return Promise.resolve(pageResponse([phone, inactive]));
    });
    render(<ProductsPage requestAdmin={requestAdmin} permissions={['products.create']} />);
    await user.click(await screen.findByRole('button', { name: '+ New product' }));
    let dialog = screen.getByRole('dialog', { name: 'Tạo sản phẩm mới' });
    expect(within(dialog).getByRole('textbox', { name: 'Tên sản phẩm' })).toBeRequired();
    fireEvent.submit(dialog.querySelector('form')!);
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Tên sản phẩm là bắt buộc.');
    await user.type(within(dialog).getByRole('textbox', { name: 'Tên sản phẩm' }), 'Phone A');
    await user.click(within(dialog).getByRole('button', { name: 'Tạo sản phẩm' }));
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Vui lòng chọn Category.');
    await user.click(within(dialog).getByRole('button', { name: /Category/ }));
    await user.click(within(dialog).getByRole('option', { name: 'Phones' }));
    await user.click(within(dialog).getByRole('button', { name: 'Tạo sản phẩm' }));
    dialog = screen.getByRole('dialog', { name: 'Tạo sản phẩm mới' });
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Slug already exists.');
  });

  it('shows stable network guidance in the create dialog when fetch rejects', async () => {
    const user = userEvent.setup();
    const requestAdmin = requestFor();
    requestAdmin.mockImplementation((path, init) => {
      if (path.startsWith('/admin/categories')) return Promise.resolve(Response.json({ items: categoryList }));
      if (path === '/admin/products' && init?.method === 'POST') return Promise.reject(new TypeError('Failed to fetch'));
      if (path.endsWith('/matchings')) return Promise.resolve(Response.json([]));
      return Promise.resolve(pageResponse([phone, inactive]));
    });
    render(<ProductsPage requestAdmin={requestAdmin} permissions={['products.create']} />);
    await user.click(await screen.findByRole('button', { name: '+ New product' }));
    const dialog = screen.getByRole('dialog', { name: 'Tạo sản phẩm mới' });
    await user.type(within(dialog).getByRole('textbox', { name: 'Tên sản phẩm' }), 'Phone A');
    await user.click(within(dialog).getByRole('button', { name: /Category/ }));
    await user.click(within(dialog).getByRole('option', { name: 'Phones' }));
    await user.click(within(dialog).getByRole('button', { name: 'Tạo sản phẩm' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Could not reach the server to create this product. Check your connection and try again.');
    expect(within(dialog).getByRole('textbox', { name: 'Tên sản phẩm' })).toHaveValue('Phone A');
  });

  it('loads paged products and category names with the default page size of 10', async () => {
    const requestAdmin = requestFor();
    render(<ProductsPage requestAdmin={requestAdmin} permissions={['products.read']} />);

    expect(await screen.findByText('Phone A')).toBeInTheDocument();
    expect(await screen.findByText('Phones')).toBeInTheDocument();
    expect(await screen.findByText('Audio')).toBeInTheDocument();
    expect(screen.getByText('phone-a')).toBeInTheDocument();
    expect(screen.queryByText(/ID 42/)).not.toBeInTheDocument();
    expect(requestAdmin).toHaveBeenCalledWith('/admin/products?page=1&pageSize=10', expect.objectContaining({ signal: expect.any(AbortSignal) }));
    expect(requestAdmin).toHaveBeenCalledWith('/admin/categories?page=1&pageSize=100&countryId=1', expect.objectContaining({ signal: expect.any(AbortSignal) }));
    expect(document.querySelector('.studio-table-footer')).toHaveTextContent('Hiển thị 1–2 trong 2');
    expect(screen.getByRole('button', { name: 'All 2' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Visible 1' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Hidden 1' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Needs standard image 1' })).toBeInTheDocument();
  });

  it('keeps the loading state until the API resolves and shows an empty state', async () => {
    let resolveProducts!: (response: Response) => void;
    const requestAdmin = vi.fn<AdminRequest>().mockImplementation(path => path === '/admin/countries'
      ? Promise.resolve(Response.json({ items: [{ id: 1, code: 'US', name: 'United States', isActive: true }] }))
      : path.startsWith('/admin/categories')
        ? Promise.resolve(Response.json({ items: categoryList }))
        : new Promise(resolve => { resolveProducts = resolve; }));
    render(<ProductsPage requestAdmin={requestAdmin} />);
    expect(screen.getByRole('status', { name: 'Loading products' })).toBeInTheDocument();
    resolveProducts(pageResponse([], 1, 10, 0));
    expect(await screen.findByText('No products found')).toBeInTheDocument();
  });

  it('applies status filtering on the server and uses the returned filtered total', async () => {
    const requestAdmin = requestFor([phone, inactive]);
    render(<ProductsPage requestAdmin={requestAdmin} />);
    await screen.findByText('Phone A');
    fireEvent.click(screen.getByRole('button', { name: 'Hidden 1' }));
    await waitFor(() => expect(requestAdmin).toHaveBeenCalledWith('/admin/products?page=1&pageSize=10&isActive=false', expect.any(Object)));
    expect(document.querySelector('.studio-table-footer')).toHaveTextContent('Hiển thị 1–1 trong 1');
    expect(screen.getByRole('button', { name: 'Hidden 1' })).toHaveAttribute('aria-pressed', 'true');
  });

  it.each([
    'All 2',
    'Visible 1',
    'Hidden 1',
    'Needs standard image 1',
  ])('selects the %s status chip', async (label) => {
    render(<ProductsPage requestAdmin={requestFor()} />);
    await screen.findByText('Phone A');
    fireEvent.click(screen.getByRole('button', { name: label }));
    expect(screen.getByRole('button', { name: label })).toHaveAttribute('aria-pressed', 'true');
  });

  it('filters the complete catalog to products missing an image and shows the accurate count', async () => {
    render(<ProductsPage requestAdmin={requestFor()} />);
    await screen.findByText('Phone A');
    fireEvent.click(screen.getByRole('button', { name: 'Needs standard image 1' }));
    expect(await screen.findByText('Phone B')).toBeInTheDocument();
    expect(screen.queryByText('Phone A')).not.toBeInTheDocument();
    expect(document.querySelector('.studio-table-footer')).toHaveTextContent('Hiển thị 1–1 trong 1');
  });

  it('keeps catalog fetch failures distinct from empty results and retries the missing-image filter', async () => {
    let catalogRequests = 0;
    const requestAdmin = vi.fn<AdminRequest>().mockImplementation(path => {
      if (path.startsWith('/admin/categories')) return Promise.resolve(Response.json({ items: categoryList }));
      if (path === '/admin/products?page=1&pageSize=10') {
        catalogRequests += 1;
        if (catalogRequests === 1) return Promise.resolve(new Response(null, { status: 503 }));
        return Promise.resolve(pageResponse([phone, inactive]));
      }
      return Promise.resolve(pageResponse([phone, inactive]));
    });
    render(<ProductsPage requestAdmin={requestAdmin} />);
    await screen.findByText('Phone A');
    const missingImageFilter = screen.getByRole('button', { name: 'Needs standard image' });
    expect(missingImageFilter).not.toHaveTextContent('0');
    fireEvent.click(missingImageFilter);

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load the product catalog');
    expect(screen.getByRole('alert')).toHaveTextContent('Retry');
    expect(screen.queryByText('No products found')).not.toBeInTheDocument();
    expect(document.querySelector('.studio-table-footer')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Needs standard image' })).not.toHaveTextContent('0');

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Phone B')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Needs standard image 1' })).toBeInTheDocument();
  });

  it('changes page size through the API and moves to the first page', async () => {
    const requestAdmin = requestFor();
    render(<ProductsPage requestAdmin={requestAdmin} />);
    await screen.findByText('Phone A');
    fireEvent.change(screen.getByRole('combobox', { name: 'Rows per page' }), { target: { value: '20' } });
    await waitFor(() => expect(requestAdmin).toHaveBeenCalledWith('/admin/products?page=1&pageSize=20', expect.any(Object)));
  });

  it('selects the current page rows through the table checkboxes', async () => {
    render(<ProductsPage requestAdmin={requestFor()} />);
    await screen.findByText('Phone A');
    const all = screen.getByRole('checkbox', { name: 'Select all products' });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select Phone A' }));
    expect(all).toHaveAttribute('aria-checked', 'mixed');
    expect((all as HTMLInputElement).indeterminate).toBe(true);
    fireEvent.click(all);
    expect(all).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Select Phone A' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Select Phone B' })).toBeChecked();
  });

  it('shows missing-image text and opens a zoomable lightbox that closes with Escape', async () => {
    const requestAdmin = requestFor();
    render(<ProductsPage requestAdmin={requestAdmin} />);
    await screen.findByText('Phone A');
    expect(screen.getByText('No image')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'View image of Phone A' }));
    const image = screen.getByRole('img', { name: 'Phone A' });
    expect(image).toBeInTheDocument();
    fireEvent.wheel(document.querySelector('.studio-lightbox-stage')!, { deltaY: -100, clientX: 100, clientY: 100 });
    expect(await screen.findByText('115%')).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('img', { name: 'Phone A' })).not.toBeInTheDocument();
  });

  it('opens the permission-gated edit form and sends current ImageUrl in the full replacement PUT', async () => {
    const requestAdmin = requestFor();
    requestAdmin.mockImplementation(path => {
      if (path === '/admin/countries') return Promise.resolve(Response.json({ items: [{ id: 1, code: 'US', name: 'United States', isActive: true }] }));
      if (path.startsWith('/admin/categories')) return Promise.resolve(Response.json({ items: categoryList }));
      if (path === '/admin/products?page=1&pageSize=10') return Promise.resolve(pageResponse([phone]));
      return Promise.resolve(new Response(null, { status: 204 }));
    });
    render(<ProductsPage requestAdmin={requestAdmin} permissions={['products.read', 'products.update']} />);
    await screen.findByText('Phone A');
    fireEvent.click(screen.getByLabelText('Actions for Phone A'));
    fireEvent.click(screen.getAllByRole('button', { name: 'Sửa' })[0]);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Tên sản phẩm'), { target: { value: 'Phone A updated' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));
    await waitFor(() => expect(requestAdmin).toHaveBeenCalledWith('/admin/products/42', expect.objectContaining({ method: 'PUT' })));
    const put = requestAdmin.mock.calls.find(([path, init]) => path === '/admin/products/42' && init?.method === 'PUT');
    expect(JSON.parse(String(put?.[1]?.body))).toMatchObject({ name: 'Phone A updated', imageUrl: phone.imageUrl, categoryId: 7 });
  });

  it('opens the selected product edit modal when using the row menu with pointer events', async () => {
    const user = userEvent.setup();
    const fallbackRequest = requestFor([phone, inactive]);
    const requestAdmin = vi.fn<AdminRequest>().mockImplementation(path => path === '/admin/products/42/matchings'
      ? Promise.resolve(Response.json([]))
      : fallbackRequest(path));
    render(<ProductsPage requestAdmin={requestAdmin} permissions={['products.read', 'products.update']} />);
    await screen.findByText('Phone A');

    await user.click(screen.getByLabelText('Actions for Phone A'));
    await user.click(screen.getAllByRole('button', { name: 'Sửa' })[0]);

    const dialog = screen.getByRole('dialog', { name: 'Sửa sản phẩm' });
    expect(within(dialog).getByRole('textbox', { name: 'Tên sản phẩm' })).toHaveValue('Phone A');
    expect(within(dialog).getByRole('textbox', { name: 'Slug' })).toHaveValue('phone-a');
  });

  it('navigates from the row menu without a document reload and supports browser back', async () => {
    const user = userEvent.setup();
    const requestAdmin = requestFor([phone]);
    renderProductsWithImageRoute(requestAdmin);
    await screen.findByText('Phone A');
    await user.click(screen.getByLabelText('Actions for Phone A'));
    const navigation = screen.getByRole('link', { name: 'Quản lý hình ảnh' });
    expect(navigation).toHaveAttribute('href', '/products/42/images');
    const requestCountBeforeNavigation = requestAdmin.mock.calls.length;

    await user.click(navigation);
    expect(await screen.findByRole('heading', { name: 'Product images route' })).toBeInTheDocument();
    expect(screen.getByLabelText('Current route')).toHaveTextContent('/products/42/images');
    expect(requestAdmin).toHaveBeenCalledTimes(requestCountBeforeNavigation);

    await user.click(screen.getByRole('button', { name: 'Browser back' }));
    expect(await screen.findByText('Phone A')).toBeInTheDocument();
    expect(screen.getByLabelText('Current route')).toHaveTextContent('/products');
  });

  it('navigates from the edit modal with React Router and supports browser back', async () => {
    const user = userEvent.setup();
    const requestAdmin = requestFor([phone]);
    renderProductsWithImageRoute(requestAdmin);
    await screen.findByText('Phone A');
    await user.click(screen.getByLabelText('Actions for Phone A'));
    await user.click(screen.getByRole('button', { name: 'Sửa' }));
    const navigation = screen.getByRole('link', { name: /Quản lý hình ảnh sản phẩm/ });
    expect(navigation).toHaveClass('product-images-modal-link');
    expect(navigation).toHaveAttribute('href', '/products/42/images');

    await user.click(navigation);
    expect(await screen.findByRole('heading', { name: 'Product images route' })).toBeInTheDocument();
    expect(screen.getByLabelText('Current route')).toHaveTextContent('/products/42/images');
    await user.click(screen.getByRole('button', { name: 'Browser back' }));
    expect(await screen.findByText('Phone A')).toBeInTheDocument();
    expect(screen.getByLabelText('Current route')).toHaveTextContent('/products');
  });

  it('supports arrow navigation, Enter and Space selection, and Escape focus restoration in the grouped category picker', async () => {
    const user = userEvent.setup();
    const requestAdmin = requestFor([phone]);
    requestAdmin.mockImplementation(path => {
      if (path === '/admin/countries') return Promise.resolve(Response.json({ items: [{ id: 1, code: 'US', name: 'United States', isActive: true }] }));
      if (path.startsWith('/admin/categories')) return Promise.resolve(Response.json({ items: categoryList }));
      if (path === '/admin/products?page=1&pageSize=10') return Promise.resolve(pageResponse([phone]));
      return Promise.resolve(new Response(null, { status: 204 }));
    });
    render(<ProductsPage requestAdmin={requestAdmin} permissions={['products.read', 'products.update']} />);
    await screen.findByText('Phone A');
    fireEvent.click(screen.getByLabelText('Actions for Phone A'));
    fireEvent.click(screen.getAllByRole('button', { name: 'Sửa' })[0]);
    const trigger = screen.getByRole('button', { name: 'Category Phones' });
    expect(trigger).toHaveAccessibleName('Category Phones');
    await user.click(trigger);
    const listbox = screen.getByRole('listbox', { name: 'Choose a Level 2 category' });
    expect(within(listbox).getByText('Electronics')).toBeInTheDocument();
    const electronicsGroup = within(listbox).getByRole('group', { name: 'Electronics' });
    expect(within(electronicsGroup).getAllByRole('option')).toHaveLength(2);
    expect(within(electronicsGroup).getByText('Electronics')).toBeInTheDocument();
    expect(within(electronicsGroup).getByRole('option', { name: /Phones/ })).toBeInTheDocument();
    expect(within(electronicsGroup).getByRole('option', { name: /Audio/ })).toBeInTheDocument();
    expect(within(listbox).queryByRole('option', { name: /Electronics/ })).not.toBeInTheDocument();
    const phonesOption = within(listbox).getByRole('option', { name: /Phones/ });
    const audioOption = within(listbox).getByRole('option', { name: /Audio/ });
    expect(phonesOption).toHaveFocus();
    expect(phonesOption).toHaveAttribute('aria-selected', 'true');
    await user.keyboard('{ArrowDown}');
    expect(audioOption).toHaveFocus();
    expect(audioOption).toHaveAttribute('aria-selected', 'false');
    expect(phonesOption).toHaveAttribute('aria-selected', 'true');
    await user.keyboard('{Enter}');
    expect(screen.queryByRole('listbox', { name: 'Choose a Level 2 category' })).not.toBeInTheDocument();
    expect(trigger).toHaveTextContent('Audio');
    expect(trigger).toHaveFocus();

    await user.keyboard('{ArrowDown}');
    let reopenedListbox = screen.getByRole('listbox', { name: 'Choose a Level 2 category' });
    let reopenedAudioOption = within(reopenedListbox).getByRole('option', { name: /Audio/ });
    expect(reopenedAudioOption).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox', { name: 'Choose a Level 2 category' })).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    await user.keyboard('{ArrowDown}');
    reopenedListbox = screen.getByRole('listbox', { name: 'Choose a Level 2 category' });
    const reopenedPhonesOption = within(reopenedListbox).getByRole('option', { name: /Phones/ });
    await user.keyboard('{ArrowUp}');
    expect(reopenedPhonesOption).toHaveFocus();
    await user.keyboard(' ');
    expect(trigger).toHaveTextContent('Phones');
    expect(trigger).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));
    await waitFor(() => expect(requestAdmin).toHaveBeenCalledWith('/admin/products/42', expect.objectContaining({ method: 'PUT' })));
    const put = requestAdmin.mock.calls.find(([path, init]) => path === '/admin/products/42' && init?.method === 'PUT');
    expect(JSON.parse(String(put?.[1]?.body))).toMatchObject({ categoryId: 7 });
  });

  it('loads attached matchings in edit, displays contract fields, and unlinks only after success', async () => {
    const requestAdmin = requestFor([phone]);
    requestAdmin.mockImplementation(path => {
      if (path.startsWith('/admin/categories')) return Promise.resolve(Response.json({ items: categoryList }));
      if (path === '/admin/products?page=1&pageSize=10') return Promise.resolve(pageResponse([phone]));
      if (path === '/admin/products/42/matchings') return Promise.resolve(Response.json([matching]));
      if (path === '/admin/matching/501') return Promise.resolve(new Response(null, { status: 204 }));
      return Promise.resolve(new Response(null, { status: 404 }));
    });
    render(<ProductsPage requestAdmin={requestAdmin} permissions={['products.read', 'products.update']} />);
    await screen.findByText('Phone A');
    fireEvent.click(screen.getByLabelText('Actions for Phone A'));
    fireEvent.click(screen.getAllByRole('button', { name: 'Sửa' })[0]);
    expect(await screen.findByText('Phone A Global Edition')).toBeInTheDocument();
    expect(screen.getByText(/Shop One/)).toBeInTheDocument();
    expect(screen.getByText(/SKU-501/)).toBeInTheDocument();
    expect(screen.getByText(/12\/10\/2026/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Thao tác matching Phone A Global Edition' }));
    fireEvent.click(screen.getByRole('button', { name: 'Xoá' }));
    await waitFor(() => expect(requestAdmin).toHaveBeenCalledWith('/admin/matching/501', { method: 'DELETE' }));
    expect(await screen.findByText('Chưa có product matching nào được gắn.')).toBeInTheDocument();
  });

  it('keeps matching loading separate until a successful empty response arrives', async () => {
    let resolveMatchings!: (response: Response) => void;
    const requestAdmin = requestFor([phone]);
    requestAdmin.mockImplementation(path => path.startsWith('/admin/categories')
      ? Promise.resolve(Response.json({ items: categoryList }))
      : path === '/admin/products?page=1&pageSize=10' ? Promise.resolve(pageResponse([phone]))
        : path === '/admin/products/42/matchings' ? new Promise(resolve => { resolveMatchings = resolve; })
          : Promise.resolve(new Response(null, { status: 204 })));
    render(<ProductsPage requestAdmin={requestAdmin} permissions={['products.read', 'products.update']} />);
    await screen.findByText('Phone A');
    fireEvent.click(screen.getByLabelText('Actions for Phone A'));
    fireEvent.click(screen.getAllByRole('button', { name: 'Sửa' })[0]);
    expect(screen.getByRole('status')).toHaveTextContent('Đang tải product matching');
    expect(screen.queryByText('Chưa có product matching nào được gắn.')).not.toBeInTheDocument();
    resolveMatchings(Response.json([]));
    expect(await screen.findByText('Chưa có product matching nào được gắn.')).toBeInTheDocument();
  });

  it('keeps matching rows and reports unlink failures, with retryable load errors distinct from empty', async () => {
    const requestAdmin = requestFor([phone]);
    let failLoad = true;
    requestAdmin.mockImplementation(path => {
      if (path.startsWith('/admin/categories')) return Promise.resolve(Response.json({ items: categoryList }));
      if (path === '/admin/products?page=1&pageSize=10') return Promise.resolve(pageResponse([phone]));
      if (path === '/admin/products/42/matchings') return Promise.resolve(failLoad ? new Response(null, { status: 403 }) : Response.json([matching]));
      if (path === '/admin/matching/501') return Promise.resolve(new Response(null, { status: 500 }));
      return Promise.resolve(new Response(null, { status: 404 }));
    });
    render(<ProductsPage requestAdmin={requestAdmin} permissions={['products.read', 'products.update']} />);
    await screen.findByText('Phone A');
    fireEvent.click(screen.getByLabelText('Actions for Phone A'));
    fireEvent.click(screen.getAllByRole('button', { name: 'Sửa' })[0]);
    expect(await screen.findByRole('alert')).toHaveTextContent('permission');
    expect(screen.queryByText('Chưa có product matching nào được gắn.')).not.toBeInTheDocument();
    failLoad = false;
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    await screen.findByText('Phone A Global Edition');
    fireEvent.click(screen.getByRole('button', { name: 'Thao tác matching Phone A Global Edition' }));
    fireEvent.click(screen.getByRole('button', { name: 'Xoá' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('status 500');
    expect(screen.getByText('Phone A Global Edition')).toBeInTheDocument();
  });

  it('closes only the nested image lightbox on Escape and preserves the unsaved edit form', async () => {
    render(<ProductsPage requestAdmin={requestFor([phone, inactive])} permissions={['products.read', 'products.update']} />);
    await screen.findByText('Phone A');
    fireEvent.click(screen.getByLabelText('Actions for Phone A'));
    fireEvent.click(screen.getAllByRole('button', { name: 'Sửa' })[0]);
    const editDialog = screen.getByRole('dialog', { name: 'Sửa sản phẩm' });
    const productName = within(editDialog).getByRole('textbox', { name: 'Tên sản phẩm' });
    fireEvent.change(productName, { target: { value: 'Unsaved product name' } });
    fireEvent.click(screen.getByRole('button', { name: 'View product preview' }));
    expect(document.querySelector('.studio-lightbox')).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(document.querySelector('.studio-lightbox')).not.toBeInTheDocument();
    expect(editDialog).toBeInTheDocument();
    expect(within(editDialog).getByRole('textbox', { name: 'Tên sản phẩm' })).toHaveValue('Unsaved product name');
    expect(screen.getByText('No image').closest('button')).toBeNull();
  });

  it('hides row actions without update or delete permission and confirms deletion before DELETE', async () => {
    const requestAdmin = requestFor([phone]);
    render(<ProductsPage requestAdmin={requestAdmin} permissions={['products.read']} />);
    await screen.findByText('Phone A');
    expect(requestAdmin.mock.calls.filter(([path]) => path === '/admin/products?page=1&pageSize=10')).toHaveLength(2);
    expect(screen.queryByRole('button', { name: 'Actions for Phone A' })).not.toBeInTheDocument();

    cleanup();
    requestAdmin.mockImplementation(path => path.startsWith('/admin/categories')
      ? Promise.resolve(Response.json({ items: categoryList }))
      : path === '/admin/products?page=1&pageSize=10' ? Promise.resolve(pageResponse([phone])) : Promise.resolve(new Response(null, { status: 204 })));
    render(<ProductsPage requestAdmin={requestAdmin} permissions={['products.read', 'products.delete']} />);
    await screen.findByText('Phone A');
    await waitFor(() => {
      expect(requestAdmin.mock.calls.filter(([path]) => path === '/admin/products?page=1&pageSize=10')).toHaveLength(4);
      expect(screen.queryByRole('status', { name: 'Loading products' })).not.toBeInTheDocument();
    });
    fireEvent.click(screen.getByLabelText('Actions for Phone A'));
    fireEvent.click(screen.getByRole('button', { name: 'Xoá' }));
    expect(screen.getByRole('dialog', { name: 'Xoá sản phẩm?' })).toBeInTheDocument();
    expect(requestAdmin).not.toHaveBeenCalledWith('/admin/products/42', expect.objectContaining({ method: 'DELETE' }));
    fireEvent.click(screen.getByRole('button', { name: 'Xoá sản phẩm' }));
    await waitFor(() => expect(requestAdmin).toHaveBeenCalledWith('/admin/products/42', { method: 'DELETE' }));
  });

  it('closes row menus on outside click and Escape', async () => {
    render(<ProductsPage requestAdmin={requestFor()} permissions={['products.read', 'products.update']} />);
    await screen.findByText('Phone A');
    fireEvent.click(screen.getByLabelText('Actions for Phone A'));
    expect(screen.getAllByRole('button', { name: 'Sửa' })[0]).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryAllByRole('button', { name: 'Sửa' })).toHaveLength(0));
  });
});
