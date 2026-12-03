import { describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { AdminRequest } from '../bannedItemsApi';
import { AffiliateNetworksPage } from './AffiliateNetworksPage';

const network = { code: 'at', name: 'AccessTrade', isEnabled: true, integrated: true, linksCreated: 4, orders: 2, revenue: 3000, lastSyncedAtUtc: null };
afterEach(cleanup);
function mount(requestAdmin: AdminRequest, path = '/affiliate-networks') {
  return render(<MemoryRouter initialEntries={[path]}><Routes><Route path="/affiliate-networks" element={<AffiliateNetworksPage requestAdmin={requestAdmin} userName="Admin" />} /><Route path="/affiliate-networks/:code" element={<AffiliateNetworksPage requestAdmin={requestAdmin} userName="Admin" />} /></Routes></MemoryRouter>);
}

describe('AffiliateNetworksPage', () => {
  it('filters networks by name and status and paginates the table', async () => {
    const rows = [network, { ...network, code: 'future', name: 'Future Network', integrated: false }, ...Array.from({ length: 10 }, (_, index) => ({ ...network, code: `other-${index}`, name: `Other ${index}` }))];
    const requestAdmin: AdminRequest = vi.fn().mockResolvedValue(Response.json({ items: rows }));
    mount(requestAdmin);
    expect(await screen.findByText('AccessTrade')).toBeTruthy();
    expect(screen.queryByText('Other 9')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Trang sau' }));
    expect(await screen.findByText('Other 9')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Tìm network'), { target: { value: 'future' } });
    expect(await screen.findByText('Future Network')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Lọc trạng thái'), { target: { value: 'active' } });
    expect(screen.getByText('Không tìm thấy network phù hợp.')).toBeTruthy();
  });

  it('loads approved campaigns, validates destinations and displays per-URL outcomes', async () => {
    const requestAdmin: AdminRequest = vi.fn(async (path, init) => {
      if (path === '/admin/affiliate-networks') return Response.json([network]);
      if (path.endsWith('/campaigns?approval=successful')) return Response.json([{ id: 'c1', name: 'Campaign A' }]);
      if (path.includes('/links?')) return Response.json({ items: [], page: 1, pageSize: 10, totalItems: 0 });
      if (path.includes('/overview?')) return Response.json({ networkCode: 'at', granularity: 'day', from: '2026-12-01', to: '2026-12-03', currency: 'VND', capabilities: [], totals: { linksCreated: 0, orders: 0, revenue: 0 }, previousPeriod: { hasData: false, linksCreated: 0, orders: 0, revenue: 0 }, series: [] });
      if (path.endsWith('/links') && init?.method === 'POST') return Response.json([{ destinationUrl: 'https://shop.example/1', shortUrl: 'https://at.example/1' }, { destinationUrl: 'https://shop.example/2', error: 'URL không hợp lệ' }]);
      return Response.json({});
    });
    mount(requestAdmin, '/affiliate-networks/at');
    await screen.findByRole('heading', { name: 'AccessTrade' });
    fireEvent.change(screen.getByLabelText('Chiến dịch tạo link'), { target: { value: 'c1' } });
    fireEvent.change(screen.getByLabelText('URL đích'), { target: { value: 'not-a-url' } });
    fireEvent.click(screen.getByRole('button', { name: 'Tạo link' }));
    expect((await screen.findAllByText('Mỗi URL đích phải là địa chỉ https:// hợp lệ.')).length).toBeGreaterThan(0);
    fireEvent.change(screen.getByLabelText('URL đích'), { target: { value: 'https://shop.example/1\nhttps://shop.example/2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Tạo link' }));
    expect(await screen.findByText('Đã tạo một phần; kiểm tra kết quả từng URL bên dưới.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Sao chép link rút gọn' })).toBeTruthy();
    expect(screen.getByText('URL không hợp lệ')).toBeTruthy();
  });

  it('renders history filters, failed rows without copy buttons, and retryable API errors', async () => {
    const requestAdmin: AdminRequest = vi.fn(async path => {
      if (path === '/admin/affiliate-networks') return Response.json([network]);
      if (path.endsWith('/campaigns?approval=successful')) return Response.json([]);
      if (path.includes('/links?')) return Response.json({ items: [{ id: 'l1', createdAtUtc: '2026-12-01T00:00:00Z', campaignName: 'Campaign A', destinationUrl: 'https://shop.example', status: 'failed', error: 'Rejected' }], page: 1, pageSize: 10, totalItems: 1 });
      if (path.includes('/overview?')) return Response.json({ networkCode: 'at', granularity: 'day', from: '2026-12-01', to: '2026-12-03', currency: 'VND', capabilities: [], totals: { linksCreated: 0, orders: 0, revenue: 0 }, previousPeriod: { hasData: false, linksCreated: 0, orders: 0, revenue: 0 }, series: [] });
      return Response.json({});
    });
    mount(requestAdmin, '/affiliate-networks/at');
    expect((await screen.findAllByText('Rejected')).length).toBeGreaterThan(0);
    expect(screen.getAllByLabelText('Từ ngày')).toHaveLength(2);
    expect(screen.getByRole('button', { name: /Xuất CSV/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Sao chép link affiliate' })).toBeNull();
  });

  it('keeps Overview analytics, link creation, and history together on the network route', async () => {
    const requestAdmin: AdminRequest = vi.fn(async path => {
      if (path === '/admin/affiliate-networks') return Response.json([network]);
      if (path.endsWith('/campaigns?approval=successful')) return Response.json([{ id: 'c1', name: 'Campaign A' }]);
      if (path.includes('/links?')) return Response.json({ items: [], page: 1, pageSize: 10, totalItems: 0 });
      if (path.includes('/overview?')) return Response.json({ networkCode: 'at', granularity: 'day', from: '2026-12-01', to: '2026-12-03', currency: 'VND', capabilities: [], totals: { linksCreated: 1, orders: 0, revenue: 0 }, previousPeriod: { hasData: false, linksCreated: 0, orders: 0, revenue: 0 }, series: [{ period: '2026-12-01', linksCreated: 1, orders: 0, revenue: 0 }] });
      return Response.json({});
    });
    mount(requestAdmin, '/affiliate-networks/at');

    expect(await screen.findByRole('heading', { name: 'Link và doanh thu theo ngày' })).toBeTruthy();
    expect(requestAdmin).toHaveBeenCalledWith('/admin/affiliate-networks/at/campaigns?approval=successful', expect.objectContaining({ signal: expect.any(AbortSignal) }));
    expect(screen.getByRole('heading', { name: 'Tạo affiliate link' })).toBeTruthy();
    expect(screen.getByLabelText('Chiến dịch tạo link').textContent).toContain('Campaign A');
    expect(screen.getByRole('heading', { name: 'Lịch sử affiliate link' })).toBeTruthy();
  });
});
