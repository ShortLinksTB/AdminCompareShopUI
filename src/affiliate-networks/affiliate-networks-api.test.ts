import { describe, expect, it, vi } from 'vitest';
import type { AdminRequest } from '../bannedItemsApi';
import { createAffiliateLinks, downloadAffiliateLinksCsv, getAffiliateLinks, getAffiliateNetworks, getCampaigns } from './affiliate-networks-api';

describe('affiliate networks API', () => {
  it('loads networks, approved campaigns and paged history using encoded codes and query filters', async () => {
    const admin: AdminRequest = vi.fn()
      .mockResolvedValueOnce(Response.json({ items: [{ code: 'access trade', name: 'AccessTrade', isEnabled: true, integrated: true }] }))
      .mockResolvedValueOnce(Response.json({ items: [{ id: 'c1', name: 'Campaign A' }] }))
      .mockResolvedValueOnce(Response.json({ items: [], page: 2, pageSize: 10, totalItems: 14 }));
    await expect(getAffiliateNetworks(admin)).resolves.toHaveLength(1);
    await expect(getCampaigns(admin, 'access trade')).resolves.toEqual([{ id: 'c1', name: 'Campaign A' }]);
    await expect(getAffiliateLinks(admin, 'access trade', { page: 2, pageSize: 10, campaignId: 'c1', status: 'failed', q: 'shoe' })).resolves.toMatchObject({ page: 2, totalItems: 14 });
    expect(admin).toHaveBeenNthCalledWith(1, '/admin/affiliate-networks', { signal: undefined });
    expect(admin).toHaveBeenNthCalledWith(2, '/admin/affiliate-networks/access%20trade/campaigns?approval=successful', { signal: undefined });
    expect(String(vi.mocked(admin).mock.calls[2][0])).toContain('campaignId=c1');
    expect(String(vi.mocked(admin).mock.calls[2][0])).toContain('page=2');
  });

  it('supports the legacy array response for networks', async () => {
    const admin: AdminRequest = vi.fn().mockResolvedValue(Response.json([{ code: 'at', name: 'AccessTrade', isEnabled: true, integrated: true }]));
    await expect(getAffiliateNetworks(admin)).resolves.toMatchObject([{ code: 'at' }]);
  });

  it('posts link form fields and maps rate-limit errors to an actionable message', async () => {
    const input = { campaignId: 'c1', urls: ['https://shop.example/p/1'], sub1: 'social' };
    const admin: AdminRequest = vi.fn()
      .mockResolvedValueOnce(Response.json([{ destinationUrl: input.urls[0], shortUrl: 'https://at.example/x' }]))
      .mockResolvedValueOnce(Response.json({}, { status: 429 }));
    await expect(createAffiliateLinks(admin, 'at', input)).resolves.toHaveLength(1);
    expect(admin).toHaveBeenNthCalledWith(1, '/admin/affiliate-networks/at/links', expect.objectContaining({ method: 'POST', body: JSON.stringify(input) }));
    await expect(getAffiliateNetworks(admin)).rejects.toMatchObject({ status: 429, message: expect.stringContaining('giới hạn tốc độ') });
  });

  it('requests CSV with active filters and returns the response blob', async () => {
    const csv = new Blob(['id,status']);
    const admin: AdminRequest = vi.fn().mockResolvedValue({ ok: true, status: 200, blob: async () => csv } as Response);
    const result = await downloadAffiliateLinksCsv(admin, 'at', { from: '2026-12-01', status: 'failed' });
    expect(result.size).toBe(csv.size);
    expect(String(vi.mocked(admin).mock.calls[0][0])).toContain('format=csv');
    expect(String(vi.mocked(admin).mock.calls[0][0])).toContain('from=2026-12-01');
  });
});
