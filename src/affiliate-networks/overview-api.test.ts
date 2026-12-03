import { afterEach, describe, expect, it, vi } from 'vitest';
import { AffiliateNetworkOverviewError, getAffiliateNetworkOverview } from './overview-api';

afterEach(() => vi.restoreAllMocks());
const admin = vi.fn();
describe('getAffiliateNetworkOverview', () => {
  it('requests the selected period with encoded network code and signal', async () => {
    const controller = new AbortController();
    admin.mockResolvedValue(new Response(JSON.stringify({ currentPeriod: {}, previousPeriod: {}, timeSeries: [] }), { status: 200 }));
    await getAffiliateNetworkOverview(admin, 'access trade', 'month', '2026-11-01', '2026-11-30', controller.signal);
    expect(admin).toHaveBeenCalledWith('/admin/affiliate-networks/access%20trade/overview?granularity=month&from=2026-11-01&to=2026-11-30', { signal: controller.signal });
  });
  it('preserves status, server message and Retry-After for API errors', async () => {
    admin.mockResolvedValue(new Response(JSON.stringify({ detail: 'Thử lại sau.' }), { status: 429, headers: { 'Retry-After': '30' } }));
    await expect(getAffiliateNetworkOverview(admin, 'accesstrade', 'day', '2026-12-01', '2026-12-03')).rejects.toMatchObject<Partial<AffiliateNetworkOverviewError>>({ message: 'Thử lại sau.', status: 429, retryAfter: '30' });
  });
  it('falls back to an HTTP message when error response is not JSON', async () => {
    admin.mockResolvedValue(new Response('offline', { status: 503 }));
    await expect(getAffiliateNetworkOverview(admin, 'accesstrade', 'year', '2026-01-01', '2026-12-31')).rejects.toThrow('Không tải được Overview (503).');
  });
});
