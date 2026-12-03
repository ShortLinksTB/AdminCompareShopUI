import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AffiliateNetworkOverviewPage } from './AffiliateNetworkOverviewPage';

afterEach(cleanup);

const payload = { networkCode: 'accesstrade', granularity: 'day', from: '2026-12-01', to: '2026-12-03', currency: 'VND', capabilities: ['overview'], totals: { linksCreated: 12, orders: 3, revenue: 245000 }, previousPeriod: { hasData: true, linksCreated: 10, orders: 2, revenue: 200000 }, series: [{ period: '2026-12-01', linksCreated: 12, orders: 3, revenue: 245000 }] };
function response(value: unknown, status = 200, headers?: HeadersInit) { return new Response(JSON.stringify(value), { status, headers }); }
describe('AffiliateNetworkOverviewPage', () => {
  it('renders all KPI comparisons and the time chart from the API', async () => {
    const requestAdmin = vi.fn().mockResolvedValue(response(payload));
    render(<AffiliateNetworkOverviewPage requestAdmin={requestAdmin} code="accesstrade" />);
    expect(await screen.findByText('12', { selector: 'strong' })).toBeInTheDocument();
    expect(screen.getByText('3', { selector: 'strong' })).toBeInTheDocument();
    expect(screen.getByText(/245\.000/)).toBeInTheDocument();
    expect(screen.getAllByText(/so với kỳ trước/)).toHaveLength(3);
    expect(screen.getByRole('list', { name: 'Link đã tạo và doanh thu theo ngày' })).toBeInTheDocument();
    expect(requestAdmin).toHaveBeenCalledWith(expect.stringContaining('/overview?granularity=day&'), expect.objectContaining({ signal: expect.any(AbortSignal) }));
  });
  it('requests new dates when granularity changes and reflects a period without prior data', async () => {
    const requestAdmin = vi.fn().mockImplementation(() => Promise.resolve(response({ ...payload, previousPeriod: { hasData: false, linksCreated: 0, orders: 0, revenue: 0 }, series: [] })));
    render(<AffiliateNetworkOverviewPage requestAdmin={requestAdmin} code="accesstrade" />);
    await screen.findAllByText(/Chưa có dữ liệu kỳ trước/);
    fireEvent.click(screen.getByRole('group', { name: 'Độ hạt thời gian' }).querySelectorAll('button')[1]);
    await waitFor(() => expect(requestAdmin).toHaveBeenLastCalledWith(expect.stringContaining('/overview?granularity=month&'), expect.anything()));
    expect(screen.getAllByText(/Chưa có dữ liệu kỳ trước/)).toHaveLength(3);
    expect(screen.getByText('Chưa có dữ liệu trong khoảng thời gian này.')).toBeInTheDocument();
  });
  it('shows rate limit messaging with Retry-After and supports retry', async () => {
    const requestAdmin = vi.fn().mockResolvedValueOnce(response({ detail: 'Bị giới hạn.' }, 429, { 'Retry-After': '30' })).mockResolvedValueOnce(response(payload));
    render(<AffiliateNetworkOverviewPage requestAdmin={requestAdmin} code="accesstrade" />);
    expect(await screen.findByRole('alert')).toHaveTextContent('thử lại sau 30');
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByRole('heading', { name: 'Link và doanh thu theo ngày' })).toBeInTheDocument();
  });
  it('shows empty state and sends sync request', async () => {
    const requestAdmin = vi.fn().mockResolvedValue(response({ ...payload, totals: { linksCreated: 0, orders: 0, revenue: 0 }, previousPeriod: { hasData: false, linksCreated: 0, orders: 0, revenue: 0 }, series: [] }));
    render(<AffiliateNetworkOverviewPage requestAdmin={requestAdmin} code="accesstrade" />);
    expect(await screen.findByText(/Chưa có dữ liệu để hiển thị/)).toBeInTheDocument();
    requestAdmin.mockResolvedValue(response({}));
    fireEvent.click(screen.getByRole('button', { name: /Đồng bộ ngay/ }));
    await waitFor(() => expect(requestAdmin).toHaveBeenCalledWith('/admin/affiliate-networks/accesstrade/sync', { method: 'POST' }));
  });
  it('reports forbidden and network failures clearly', async () => {
    const requestAdmin = vi.fn().mockResolvedValueOnce(response({}, 403)).mockRejectedValueOnce(new TypeError('offline'));
    const view = render(<AffiliateNetworkOverviewPage requestAdmin={requestAdmin} code="accesstrade" />);
    expect(await screen.findByRole('alert')).toHaveTextContent('không có quyền');
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Không kết nối được dịch vụ');
    view.unmount();
  });
  it('labels a nonzero value against a real zero baseline as new', async () => {
    const requestAdmin = vi.fn().mockResolvedValue(response({ ...payload, previousPeriod: { hasData: true, linksCreated: 0, orders: 0, revenue: 0 } }));
    render(<AffiliateNetworkOverviewPage requestAdmin={requestAdmin} code="accesstrade" />);
    expect(await screen.findAllByText(/Mới so với kỳ trước/)).toHaveLength(3);
  });
  it('updates the year range and marks declining values', async () => {
    const requestAdmin = vi.fn().mockImplementation(() => Promise.resolve(response({ ...payload, totals: { linksCreated: 4, orders: 1, revenue: 100 }, previousPeriod: { hasData: true, linksCreated: 8, orders: 2, revenue: 200 }, series: [{ period: '2026', linksCreated: 4, orders: 1, revenue: 100 }] })));
    render(<AffiliateNetworkOverviewPage requestAdmin={requestAdmin} code="accesstrade" />);
    fireEvent.click(screen.getByRole('group', { name: 'Độ hạt thời gian' }).querySelectorAll('button')[2]);
    expect(await screen.findByRole('list', { name: 'Link đã tạo và doanh thu theo năm' })).toBeInTheDocument();
    await waitFor(() => expect(requestAdmin).toHaveBeenLastCalledWith(expect.stringContaining('/overview?granularity=year&'), expect.anything()));
    expect(screen.getByLabelText('Từ ngày')).toHaveValue(`${new Date().getFullYear()}-01-01`);
    expect(screen.getAllByLabelText(/Giảm -50% so với kỳ trước/)).toHaveLength(3);
  });
});
