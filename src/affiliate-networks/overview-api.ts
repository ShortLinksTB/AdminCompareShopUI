import type { AdminRequest } from '../bannedItemsApi';

export type OverviewGranularity = 'day' | 'month' | 'year';
export interface OverviewPoint { period: string; linksCreated: number; orders: number; revenue: number }
export interface AffiliateNetworkOverview {
  currentPeriod: { linksCreated: number; orders: number; revenue: number };
  previousPeriod: { hasData: boolean; linksCreated: number; orders: number; revenue: number };
  timeSeries: OverviewPoint[];
  lastSyncedAtUtc?: string | null;
  capabilities?: string[];
}
interface AffiliateNetworkOverviewResponse {
  networkCode: string;
  granularity: OverviewGranularity;
  from: string;
  to: string;
  currency: string;
  capabilities: string[];
  series: OverviewPoint[];
  totals: { linksCreated: number; orders: number; revenue: number };
  previousPeriod: { linksCreated: number; orders: number; revenue: number; hasData: boolean };
}
export class AffiliateNetworkOverviewError extends Error {
  constructor(message: string, readonly status?: number, readonly retryAfter?: string | null) { super(message); this.name = 'AffiliateNetworkOverviewError'; }
}

export async function getAffiliateNetworkOverview(admin: AdminRequest, code: string, granularity: OverviewGranularity, from: string, to: string, signal?: AbortSignal): Promise<AffiliateNetworkOverview> {
  const query = new URLSearchParams({ granularity, from, to });
  const response = await admin(`/admin/affiliate-networks/${encodeURIComponent(code)}/overview?${query}`, { signal });
  if (!response.ok) {
    let message = `Không tải được Overview (${response.status}).`;
    try { const body = await response.json() as { detail?: unknown; message?: unknown; title?: unknown }; const candidate = body.detail ?? body.message ?? body.title; if (typeof candidate === 'string') message = candidate; } catch { /* Giữ thông báo theo HTTP status. */ }
    throw new AffiliateNetworkOverviewError(message, response.status, response.headers.get('Retry-After'));
  }
  const payload = await response.json() as AffiliateNetworkOverviewResponse;
  return {
    currentPeriod: payload.totals,
    timeSeries: payload.series,
    previousPeriod: payload.previousPeriod,
    capabilities: payload.capabilities,
  };
}
