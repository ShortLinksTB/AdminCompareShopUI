import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, Card, PageHeader } from '../ui';
import { AffiliateNetworkOverviewError, getAffiliateNetworkOverview, type AffiliateNetworkOverview, type OverviewGranularity, type OverviewPoint } from './overview-api';
import './affiliate-network-overview.css';

const TZ = 'Asia/Ho_Chi_Minh';
const money = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 });
const integer = new Intl.NumberFormat('vi-VN');
function localToday() { return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); }
function initialRange(granularity: OverviewGranularity, date = localToday()) {
  const [year, month, day] = date.split('-').map(Number);
  if (granularity === 'year') return { from: `${year}-01-01`, to: `${year}-12-31` };
  if (granularity === 'month') return { from: `${year}-${String(month).padStart(2, '0')}-01`, to: `${year}-${String(month).padStart(2, '0')}-${new Date(Date.UTC(year, month, 0)).getUTCDate()}` };
  return { from: `${year}-${String(month).padStart(2, '0')}-01`, to: date };
}
function changeLabel(current: number, previous: number) {
  if (previous === 0) return current === 0 ? '0%' : 'Mới';
  const percent = ((current - previous) / Math.abs(previous)) * 100;
  return `${percent > 0 ? '+' : ''}${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }).format(percent)}%`;
}
function Kpi({ title, value, current, previous, hasPrevious, note }: { title: string; value: string; current: number; previous: number; hasPrevious: boolean; note?: string }) {
  const positive = current >= previous;
  return <Card as="article" className="affiliate-overview-kpi"><small>{title}</small><strong>{value}</strong>{hasPrevious ? <span className={`affiliate-overview-change ${positive ? 'is-up' : 'is-down'}`} aria-label={`${positive ? 'Tăng' : 'Giảm'} ${changeLabel(current, previous)} so với kỳ trước`}>{positive ? '↑' : '↓'} {changeLabel(current, previous)} so với kỳ trước</span> : <span className="affiliate-overview-no-previous">Chưa có dữ liệu kỳ trước · Chưa thể so sánh</span>}{note && <small className="affiliate-overview-note">{note}</small>}</Card>;
}
function SeriesChart({ points, granularity }: { points: OverviewPoint[]; granularity: OverviewGranularity }) {
  const maxLinks = Math.max(1, ...points.map(point => point.linksCreated));
  const maxRevenue = Math.max(1, ...points.map(point => point.revenue));
  const label = (value: string) => {
    const date = new Date(`${value}${value.length === 7 ? '-01' : value.length === 4 ? '-01-01' : ''}T12:00:00+07:00`);
    return new Intl.DateTimeFormat('vi-VN', granularity === 'day' ? { day: '2-digit', month: '2-digit', timeZone: TZ } : granularity === 'month' ? { month: 'short', timeZone: TZ } : { year: 'numeric', timeZone: TZ }).format(date);
  };
  if (!points.length) return <div className="affiliate-overview-empty">Chưa có dữ liệu trong khoảng thời gian này.</div>;
  return <div className="affiliate-overview-chart" role="list" aria-label={`Link đã tạo và doanh thu theo ${granularity === 'day' ? 'ngày' : granularity === 'month' ? 'tháng' : 'năm'}`}>
    {points.map((point, index) => <div className="affiliate-overview-chart-point" role="listitem" key={`${point.period}-${index}`} aria-label={`${label(point.period)}: ${integer.format(point.linksCreated)} link, ${money.format(point.revenue)}`}>
      <span className="affiliate-overview-bars"><i className="affiliate-overview-bar" style={{ height: `${Math.max(2, point.linksCreated / maxLinks * 100)}%` }} /><i className="affiliate-overview-bar is-revenue" style={{ height: `${Math.max(2, point.revenue / maxRevenue * 100)}%` }} /></span><small>{label(point.period)}</small>
    </div>)}
  </div>;
}

export function AffiliateNetworkOverviewPage({ requestAdmin, code, showHeader = true, refreshKey = 0 }: { requestAdmin: (path: string, init?: RequestInit) => Promise<Response>; code: string; showHeader?: boolean; refreshKey?: number }) {
  const [granularity, setGranularity] = useState<OverviewGranularity>('day');
  const [range, setRange] = useState(() => initialRange('day'));
  const [data, setData] = useState<AffiliateNetworkOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [reload, setReload] = useState(0);
  const setPeriod = (value: OverviewGranularity) => { setGranularity(value); setRange(initialRange(value)); };
  useEffect(() => {
    const controller = new AbortController(); setLoading(true); setError(null);
    getAffiliateNetworkOverview(requestAdmin, code, granularity, range.from, range.to, controller.signal).then(setData).catch(reason => { if (!(reason instanceof DOMException && reason.name === 'AbortError')) setError(reason); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [requestAdmin, code, granularity, range.from, range.to, reload, refreshKey]);
  const lastSync = useMemo(() => data?.lastSyncedAtUtc ? new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short', timeZone: TZ }).format(new Date(data.lastSyncedAtUtc)) : 'Chưa đồng bộ', [data?.lastSyncedAtUtc]);
  const status = error instanceof AffiliateNetworkOverviewError && error.status === 403 ? 'Bạn không có quyền quản lý Affiliate Networks.' : error instanceof AffiliateNetworkOverviewError && error.status === 429 ? `Network giới hạn tốc độ${error.retryAfter ? ` · thử lại sau ${error.retryAfter}` : ''}. Dữ liệu đồng bộ gần nhất vẫn được giữ.` : error instanceof TypeError ? 'Không kết nối được dịch vụ. Dữ liệu đồng bộ gần nhất vẫn được giữ.' : error instanceof Error ? error.message : 'Đã xảy ra lỗi khi tải Overview.';
  const isEmpty = data && data.currentPeriod.linksCreated === 0 && data.currentPeriod.orders === 0 && data.currentPeriod.revenue === 0 && data.timeSeries.length === 0;
  const sync = useCallback(async () => {
    if (syncing) return;
    setSyncing(true);
    setError(null);
    try { const response = await requestAdmin(`/admin/affiliate-networks/${encodeURIComponent(code)}/sync`, { method: 'POST' }); if (!response.ok) throw new AffiliateNetworkOverviewError(`Không thể đồng bộ (${response.status}).`, response.status, response.headers.get('Retry-After')); setReload(value => value + 1); }
    catch (reason) { setError(reason); }
    finally { setSyncing(false); }
  }, [code, requestAdmin, syncing]);
  return <div className="affiliate-network-overview">{showHeader && <PageHeader eyebrow="DỮ LIỆU / AFFILIATE NETWORKS" title={code === 'accesstrade' ? 'AccessTrade' : code} description={`Network affiliate · Đồng bộ lần cuối: ${lastSync} (giờ Việt Nam)`} actions={<Button onClick={() => void sync()} disabled={loading || syncing}>{syncing ? '◌ Đang đồng bộ…' : '↻ Đồng bộ ngay'}</Button>} />}
    <div className="affiliate-overview-period-row"><div className="affiliate-overview-period" role="group" aria-label="Độ hạt thời gian">{(['day', 'month', 'year'] as const).map((value, index) => <button type="button" key={value} className={granularity === value ? 'selected' : ''} aria-pressed={granularity === value} onClick={() => setPeriod(value)}>{['Ngày', 'Tháng', 'Năm'][index]}</button>)}</div><label>Khoảng thời gian <span><input aria-label="Từ ngày" type="date" value={range.from} onChange={event => setRange(current => ({ ...current, from: event.target.value }))} /><span aria-hidden="true">–</span><input aria-label="Đến ngày" type="date" value={range.to} onChange={event => setRange(current => ({ ...current, to: event.target.value }))} /></span></label></div>
    {error !== null && <div className="affiliate-overview-alert" role="alert"><strong>{status}</strong><Button size="sm" onClick={() => setReload(value => value + 1)}>Thử lại</Button></div>}
    {loading ? <Card className="affiliate-overview-loading" role="status">Đang tải dữ liệu Overview…</Card> : data && <>
      <section className="affiliate-overview-kpis" aria-label="Chỉ số Affiliate Network"><Kpi title="Link đã tạo" value={integer.format(data.currentPeriod.linksCreated)} current={data.currentPeriod.linksCreated} previous={data.previousPeriod.linksCreated} hasPrevious={data.previousPeriod.hasData} /><Kpi title="Đơn hàng" value={integer.format(data.currentPeriod.orders)} current={data.currentPeriod.orders} previous={data.previousPeriod.orders} hasPrevious={data.previousPeriod.hasData} /><Kpi title="Doanh thu hoa hồng" value={money.format(data.currentPeriod.revenue)} current={data.currentPeriod.revenue} previous={data.previousPeriod.revenue} hasPrevious={data.previousPeriod.hasData} note="Đơn chờ duyệt + đã duyệt; không gồm đơn bị từ chối" /></section>
      {isEmpty ? <Card className="affiliate-overview-empty">Chưa có dữ liệu để hiển thị trong khoảng thời gian này.</Card> : <Card className="affiliate-overview-chart-card"><div className="affiliate-overview-chart-heading"><div><h2>Link và doanh thu theo {granularity === 'day' ? 'ngày' : granularity === 'month' ? 'tháng' : 'năm'}</h2><small>{range.from} – {range.to} · {TZ}</small></div><div className="affiliate-overview-legend"><span><i />Link đã tạo</span><span><i />Doanh thu</span></div></div><SeriesChart points={data.timeSeries} granularity={granularity} /></Card>}
    </>}
  </div>;
}
