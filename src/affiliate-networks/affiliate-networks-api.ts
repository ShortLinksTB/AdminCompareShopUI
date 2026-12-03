import type { AdminRequest } from '../bannedItemsApi';

export interface AffiliateNetwork {
  code: string; name: string; isEnabled: boolean; integrated: boolean;
  capabilities?: string[]; lastSyncedAtUtc?: string | null;
  linksCreated?: number; orders?: number; revenue?: number;
}
export interface Campaign { id: string; name: string; merchantName?: string; }
export interface AffiliateLink {
  id: string; createdAtUtc: string; campaignName: string; destinationUrl: string;
  affiliateUrl?: string | null; shortUrl?: string | null; postCode?: string | null;
  sub1?: string | null; sub2?: string | null; sub3?: string | null; sub4?: string | null;
  createdBy?: string | null; status: string; error?: string | null;
}
export interface LinkPage { items: AffiliateLink[]; page: number; pageSize: number; totalItems: number; }
export interface CreateLinkInput { campaignId: string; urls: string[]; postCode?: string; utmSource?: string; utmMedium?: string; utmCampaign?: string; sub1?: string; sub2?: string; sub3?: string; sub4?: string; }
export interface CreateLinkResult { destinationUrl: string; affiliateUrl?: string | null; shortUrl?: string | null; error?: string | null; }

export class AffiliateNetworksApiError extends Error {
  constructor(message: string, readonly status?: number) { super(message); this.name = 'AffiliateNetworksApiError'; }
}

async function request<T>(admin: AdminRequest, path: string, init?: RequestInit): Promise<T> {
  const response = await admin(`/admin/affiliate-networks${path}`, init);
  if (!response.ok) {
    let message = response.status === 429 ? 'Network giới hạn tốc độ. Vui lòng thử lại sau.'
      : response.status === 403 ? 'Bạn không có quyền quản lý Affiliate Networks.'
        : response.status >= 500 ? 'Không kết nối được dịch vụ Affiliate Networks.' : `Yêu cầu thất bại (${response.status}).`;
    try {
      const body = await response.json() as { detail?: unknown; message?: unknown; title?: unknown };
      const detail = body.detail ?? body.message ?? body.title;
      if (typeof detail === 'string') message = detail;
    } catch { /* Keep the status-specific message when no JSON error body exists. */ }
    throw new AffiliateNetworksApiError(message, response.status);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

const root = (code: string) => `/${encodeURIComponent(code)}`;
export async function getAffiliateNetworks(admin: AdminRequest, signal?: AbortSignal): Promise<AffiliateNetwork[]> {
  const result = await request<AffiliateNetwork[] | { items: AffiliateNetwork[] }>(admin, '', { signal });
  return Array.isArray(result) ? result : result.items;
}
export async function getCampaigns(admin: AdminRequest, code: string, signal?: AbortSignal): Promise<Campaign[]> {
  const result = await request<Campaign[] | { items: Campaign[] }>(admin, `${root(code)}/campaigns?approval=successful`, { signal });
  return Array.isArray(result) ? result : result.items;
}
export const createAffiliateLinks = (admin: AdminRequest, code: string, input: CreateLinkInput) => request<CreateLinkResult[]>(admin, `${root(code)}/links`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) });
export function getAffiliateLinks(admin: AdminRequest, code: string, params: { from?: string; to?: string; campaignId?: string; status?: string; q?: string; page: number; pageSize: number }, signal?: AbortSignal) {
  const query = new URLSearchParams({ page: String(params.page), pageSize: String(params.pageSize) });
  for (const key of ['from', 'to', 'campaignId', 'status', 'q'] as const) if (params[key]) query.set(key, params[key]!);
  return request<LinkPage>(admin, `${root(code)}/links?${query}`, { signal });
}
export async function downloadAffiliateLinksCsv(admin: AdminRequest, code: string, params: { from?: string; to?: string; campaignId?: string; status?: string; q?: string }): Promise<Blob> {
  const query = new URLSearchParams({ format: 'csv' });
  for (const key of ['from', 'to', 'campaignId', 'status', 'q'] as const) if (params[key]) query.set(key, params[key]!);
  const response = await admin(`/admin/affiliate-networks${root(code)}/links?${query}`);
  if (!response.ok) throw new AffiliateNetworksApiError(response.status === 429 ? 'Network giới hạn tốc độ. Vui lòng thử lại sau.' : `Không thể xuất CSV (${response.status}).`, response.status);
  return response.blob();
}
