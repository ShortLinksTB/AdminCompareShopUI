import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Button, Card, EmptyState, ErrorState, Loading, PageHeader, Pager, Select } from '../ui';
import type { AdminRequest } from '../bannedItemsApi';
import { AffiliateNetworksApiError, createAffiliateLinks, downloadAffiliateLinksCsv, getAffiliateLinks, getAffiliateNetworks, getCampaigns, type AffiliateLink, type AffiliateNetwork, type Campaign, type CreateLinkResult } from './affiliate-networks-api';
import { AffiliateNetworkOverviewPage } from './AffiliateNetworkOverviewPage';
import './affiliate-networks.css';

const PAGE_SIZE = 10;
const money = (value?: number) => new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }).format(value ?? 0);
const dateTime = (value?: string | null) => value ? new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date(value)) : 'Chưa đồng bộ';
const errorText = (error: unknown) => error instanceof Error ? error.message : 'Đã xảy ra lỗi. Vui lòng thử lại.';

export function AffiliateNetworksPage({ requestAdmin, userName }: { requestAdmin: AdminRequest; userName: string }) {
  const { code } = useParams();
  const [networks, setNetworks] = useState<AffiliateNetwork[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [reload, setReload] = useState(0);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [sort, setSort] = useState<'revenue' | 'name'>('revenue');
  const [page, setPage] = useState(1);
  const refresh = useCallback(() => setReload(value => value + 1), []);
  useEffect(() => {
    const controller = new AbortController(); setLoading(true); setLoadError('');
    getAffiliateNetworks(requestAdmin, controller.signal).then(setNetworks).catch(error => {
      if (!(error instanceof DOMException && error.name === 'AbortError')) setLoadError(errorText(error));
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [requestAdmin, reload]);

  const filtered = useMemo(() => networks.filter(network => {
    const matchesSearch = `${network.name} ${network.code}`.toLowerCase().includes(search.trim().toLowerCase());
    const matchesStatus = status === 'all' || (status === 'active' ? network.isEnabled && network.integrated : status === 'off' ? !network.isEnabled : !network.integrated);
    return matchesSearch && matchesStatus;
  }).sort((a, b) => sort === 'name' ? a.name.localeCompare(b.name) : (b.revenue ?? 0) - (a.revenue ?? 0)), [networks, search, status, sort]);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const rows = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  useEffect(() => setPage(1), [search, status, sort]);
  if (code) return <AffiliateNetworkOverview key={code} code={code} networks={networks} requestAdmin={requestAdmin} userName={userName} />;

  return <div className="affiliate-networks-page">
    <PageHeader eyebrow="DỮ LIỆU" title="Affiliate Networks" description="Các mạng tiếp thị liên kết đã cấu hình. Mở Overview để tạo link và xem lịch sử."
      actions={<Link className="studio-button studio-button-primary" to="/affiliate-platforms">＋ Thêm network</Link>} />
    {loadError ? <Card className="affiliate-network-state"><ErrorState title={loadError} /><Button onClick={refresh}>Thử lại</Button></Card>
      : loading ? <Card className="affiliate-network-state"><Loading label="Đang tải danh sách networks…">Đang tải danh sách networks…</Loading></Card>
        : !networks.length ? <Card className="affiliate-network-state"><EmptyState title="Chưa có network">Chưa có network nào được cấu hình.</EmptyState><Link className="studio-button studio-button-primary" to="/affiliate-platforms">Thêm network</Link></Card>
          : <Card className="affiliate-network-card" aria-label="Danh sách Affiliate Networks">
            <div className="affiliate-network-toolbar">
              <label className="affiliate-network-search"><span aria-hidden="true">⌕</span><input aria-label="Tìm network" placeholder="Tìm theo tên hoặc mã network" value={search} onChange={event => setSearch(event.target.value)} /></label>
              <Select aria-label="Lọc trạng thái" value={status} onChange={event => setStatus(event.target.value)}><option value="all">Mọi trạng thái</option><option value="active">Đang hoạt động</option><option value="off">Tắt</option><option value="unsupported">Chưa tích hợp</option></Select>
              <Button onClick={() => setSort(value => value === 'revenue' ? 'name' : 'revenue')}>Sắp xếp: {sort === 'revenue' ? 'Doanh thu ↓' : 'Tên A–Z'}</Button>
              <span className="affiliate-network-count">{filtered.length} network</span>
            </div>
            {filtered.length ? <div className="affiliate-network-table-wrap"><table><thead><tr><th>Network</th><th>Trạng thái</th><th className="numeric">Link tạo (tháng này)</th><th className="numeric">Đơn hàng</th><th className="numeric">Doanh thu</th><th>Đồng bộ lần cuối</th><th></th></tr></thead><tbody>
              {rows.map(network => <tr key={network.code} className={!network.integrated ? 'is-unintegrated' : ''}>
                <td data-label="Network"><strong>{network.name}</strong><small>{network.code}</small></td>
                <td data-label="Trạng thái"><span className={`affiliate-network-badge ${network.isEnabled && network.integrated ? 'is-active' : 'is-neutral'}`}>{!network.integrated ? '◌ Chưa tích hợp' : network.isEnabled ? '● Đang hoạt động' : '◌ Tắt'}</span></td>
                <td data-label="Link tạo (tháng này)" className="numeric">{network.linksCreated ?? '—'}</td><td data-label="Đơn hàng" className="numeric">{network.orders ?? '—'}</td><td data-label="Doanh thu" className="numeric">{network.revenue === undefined ? '—' : money(network.revenue)}</td>
                <td data-label="Đồng bộ lần cuối">{dateTime(network.lastSyncedAtUtc)}</td><td data-label="Mở Overview"><Link className="studio-button studio-button-sm" aria-disabled={!network.integrated || !network.isEnabled} to={network.integrated && network.isEnabled ? `/affiliate-networks/${encodeURIComponent(network.code)}` : '#'} onClick={event => { if (!network.integrated || !network.isEnabled) event.preventDefault(); }}>{network.integrated ? 'Mở Overview' : 'Chưa tích hợp'}</Link></td>
              </tr>)}
            </tbody></table></div> : <div className="affiliate-network-empty-filter">Không tìm thấy network phù hợp.</div>}
            <footer className="affiliate-network-footer"><span>Hiển thị {filtered.length ? (page - 1) * PAGE_SIZE + 1 : 0}–{Math.min(page * PAGE_SIZE, filtered.length)} trong {filtered.length} networks</span><Pager page={page} pages={pages} onChange={setPage} formatPage={(current, total) => `Trang ${current} / ${total}`} /></footer>
          </Card>}
  </div>;
}

function AffiliateNetworkOverview({ code, networks, requestAdmin, userName }: { code: string; networks: AffiliateNetwork[]; requestAdmin: AdminRequest; userName: string }) {
  const network = networks.find(item => item.code.toLowerCase() === code.toLowerCase());
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [links, setLinks] = useState<AffiliateLink[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [campaignError, setCampaignError] = useState('');
  const [historyError, setHistoryError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [page, setPage] = useState(1);
  const [campaignId, setCampaignId] = useState('');
  const [filterCampaign, setFilterCampaign] = useState('');
  const [filterStatus, setFilterStatus] = useState('all');
  const [query, setQuery] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [urls, setUrls] = useState('');
  const [postCode, setPostCode] = useState('');
  const [utmSource, setUtmSource] = useState('');
  const [utmMedium, setUtmMedium] = useState('');
  const [utmCampaign, setUtmCampaign] = useState('');
  const [subOpen, setSubOpen] = useState(false);
  const [subs, setSubs] = useState(['', '', '', '']);
  const [results, setResults] = useState<CreateLinkResult[]>([]);
  const [copyMessage, setCopyMessage] = useState('');
  const [reload, setReload] = useState(0);
  const dates = { from: from || undefined, to: to || undefined, campaignId: filterCampaign || undefined, status: filterStatus === 'all' ? undefined : filterStatus, q: query || undefined };
  const loadHistory = useCallback(async (signal?: AbortSignal) => {
    const response = await getAffiliateLinks(requestAdmin, code, { ...dates, page, pageSize: PAGE_SIZE }, signal);
    setLinks(response.items); setTotal(response.totalItems);
  }, [requestAdmin, code, page, from, to, filterCampaign, filterStatus, query]);
  useEffect(() => {
    const controller = new AbortController(); setLoading(true); setCampaignError(''); setHistoryError('');
    void getCampaigns(requestAdmin, code, controller.signal).then(setCampaigns).catch(error => { if (!(error instanceof DOMException && error.name === 'AbortError')) setCampaignError(errorText(error)); });
    void loadHistory(controller.signal).catch(error => { if (!(error instanceof DOMException && error.name === 'AbortError')) setHistoryError(errorText(error)); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [requestAdmin, code, reload, loadHistory]);
  useEffect(() => setPage(1), [from, to, filterCampaign, filterStatus, query]);

  async function submit(event: React.FormEvent) {
    event.preventDefault(); setNotice(''); setResults([]);
    const destinations = urls.split(/\r?\n/).map(value => value.trim()).filter(Boolean);
    if (!campaignId) { setNotice('Chọn một chiến dịch đã được duyệt.'); return; }
    if (!destinations.length || destinations.some(value => { try { return new URL(value).protocol !== 'https:'; } catch { return true; } })) { setNotice('Mỗi URL đích phải là địa chỉ https:// hợp lệ.'); return; }
    setBusy(true);
    try {
      const created = await createAffiliateLinks(requestAdmin, code, { campaignId, urls: destinations, postCode: postCode || undefined, utmSource: utmSource || undefined, utmMedium: utmMedium || undefined, utmCampaign: utmCampaign || undefined, sub1: subs[0] || undefined, sub2: subs[1] || undefined, sub3: subs[2] || undefined, sub4: subs[3] || undefined });
      setResults(created); setUrls(''); setNotice(created.some(item => item.error) ? 'Đã tạo một phần; kiểm tra kết quả từng URL bên dưới.' : 'Đã tạo affiliate link thành công.'); setPage(1); setReload(value => value + 1);
    } catch (error) { setNotice(errorText(error)); }
    finally { setBusy(false); }
  }
  async function copy(value: string) {
    try { await navigator.clipboard.writeText(value); setCopyMessage('Đã sao chép link.'); }
    catch { setCopyMessage('Không thể sao chép tự động. Hãy chọn và sao chép link.'); }
  }
  async function syncNow() {
    setSyncing(true); setNotice('');
    try { const response = await requestAdmin(`/admin/affiliate-networks/${encodeURIComponent(code)}/sync`, { method: 'POST' }); if (!response.ok) throw new AffiliateNetworksApiError(response.status === 429 ? 'Network giới hạn tốc độ. Vui lòng thử lại sau.' : `Không thể đồng bộ (${response.status}).`, response.status); setNotice('Đã gửi yêu cầu đồng bộ.'); setReload(value => value + 1); }
    catch (error) { setNotice(errorText(error)); }
    finally { setSyncing(false); }
  }
  async function exportCsv() {
    try { const blob = await downloadAffiliateLinksCsv(requestAdmin, code, dates); const url = URL.createObjectURL(blob); const anchor = document.createElement('a'); anchor.href = url; anchor.download = `affiliate-links-${code}-${new Date().toISOString().slice(0, 10)}.csv`; anchor.click(); URL.revokeObjectURL(url); }
    catch (error) { setHistoryError(errorText(error)); }
  }
  if (!network) return <div className="affiliate-networks-page"><PageHeader eyebrow="DỮ LIỆU / AFFILIATE NETWORKS" title="Affiliate Networks" /><Card className="affiliate-network-state"><ErrorState title="Không tìm thấy network hoặc chưa được tích hợp." /><Link to="/affiliate-networks">Quay lại danh sách</Link></Card></div>;

  return <div className="affiliate-networks-page affiliate-overview">
    <PageHeader eyebrow="DỮ LIỆU / AFFILIATE NETWORKS" title={network.name} description={`Mã network: ${network.code} · Đồng bộ lần cuối: ${dateTime(network.lastSyncedAtUtc)}`} actions={<><Link className="studio-button" to="/affiliate-networks">← Danh sách</Link><Button tone="primary" disabled={syncing} onClick={() => void syncNow()}>{syncing ? 'Đang gửi…' : '↻ Đồng bộ ngay'}</Button></>} />
    <AffiliateNetworkOverviewPage requestAdmin={requestAdmin} code={code} showHeader={false} refreshKey={reload} />
    {!network.integrated && <div className="affiliate-network-banner is-error">Network này chưa được tích hợp.</div>}
    {notice && <div className="affiliate-network-banner" role="status">{notice}</div>}
    <section className="affiliate-overview-layout">
      <Card className="affiliate-link-create"><div className="affiliate-section-heading"><div><h2>Tạo affiliate link</h2><p>Chọn chiến dịch đã duyệt và nhập mỗi URL đích trên một dòng.</p></div></div>
        {campaignError && <div className="affiliate-network-banner is-error" role="alert">{campaignError}<Button size="sm" onClick={() => setReload(value => value + 1)}>Thử lại</Button></div>}
        <form className="affiliate-link-form" onSubmit={event => void submit(event)}>
          <label>Chiến dịch<select aria-label="Chiến dịch tạo link" required value={campaignId} onChange={event => setCampaignId(event.target.value)}><option value="">Chọn chiến dịch đã duyệt</option>{campaigns.map(item => <option key={item.id} value={item.id}>{item.name}{item.merchantName ? ` · ${item.merchantName}` : ''}</option>)}</select></label>
          <label>URL đích<textarea aria-label="URL đích" required value={urls} onChange={event => setUrls(event.target.value)} placeholder="https://shop.example/san-pham/123\nhttps://shop.example/san-pham/456" /><small>Chỉ chấp nhận URL HTTPS.</small></label>
          <div className="affiliate-form-row"><label>Mã bài<input value={postCode} onChange={event => setPostCode(event.target.value)} /></label><label>UTM source<input value={utmSource} onChange={event => setUtmSource(event.target.value)} /></label><label>UTM medium<input value={utmMedium} onChange={event => setUtmMedium(event.target.value)} /></label><label>UTM campaign<input value={utmCampaign} onChange={event => setUtmCampaign(event.target.value)} /></label></div>
          <button type="button" className="affiliate-sub-toggle" aria-expanded={subOpen} onClick={() => setSubOpen(value => !value)}>{subOpen ? '⌄' : '›'} Sub1 đến Sub4</button>
          {subOpen && <div className="affiliate-form-row">{subs.map((value, index) => <label key={index}>Sub{index + 1}<input value={value} onChange={event => setSubs(current => current.map((item, itemIndex) => itemIndex === index ? event.target.value : item))} /></label>)}</div>}
          <div className="affiliate-short-domain"><strong>Link rút gọn</strong><span>Domain mặc định của AccessTrade</span><button type="button" disabled title="Domain riêng đang bị khóa">Domain riêng · khóa</button></div>
          <Button type="submit" tone="primary" disabled={busy || !network.isEnabled || !network.integrated}>{busy ? '◌ Đang gửi…' : 'Tạo link'}</Button>
        </form>
        {results.length > 0 && <div className="affiliate-link-results" aria-label="Kết quả tạo link">{results.map((result, index) => <article key={`${result.destinationUrl}-${index}`} className={result.error ? 'is-failure' : 'is-success'}><strong>{result.error ? 'Lỗi' : 'Thành công'}</strong><p>{result.destinationUrl}</p>{result.error ? <span>{result.error}</span> : <div>{result.affiliateUrl && <p>Affiliate: {result.affiliateUrl}</p>}{result.shortUrl && <div className="affiliate-copy-row"><span>{result.shortUrl}</span><button type="button" aria-label="Sao chép link rút gọn" onClick={() => void copy(result.shortUrl!)}>▢</button></div>}</div>}</article>)}</div>}
        {copyMessage && <p className="affiliate-copy-status" role="status">{copyMessage}</p>}
      </Card>
      <section className="affiliate-history"><Card><div className="affiliate-section-heading"><div><h2>Lịch sử affiliate link</h2><p>Tra cứu, lọc và xuất các link đã tạo.</p></div><Button onClick={() => void exportCsv()}>↓ Xuất CSV</Button></div>
        <div className="affiliate-history-filters"><label>Từ ngày<input type="date" value={from} onChange={event => setFrom(event.target.value)} /></label><label>Đến ngày<input type="date" value={to} onChange={event => setTo(event.target.value)} /></label><label>Chiến dịch<select value={filterCampaign} onChange={event => setFilterCampaign(event.target.value)}><option value="">Mọi chiến dịch</option>{campaigns.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label>Trạng thái<select value={filterStatus} onChange={event => setFilterStatus(event.target.value)}><option value="all">Mọi trạng thái</option><option value="success">Thành công</option><option value="failed">Lỗi</option></select></label><label className="affiliate-history-search">Tìm kiếm<input value={query} onChange={event => setQuery(event.target.value)} placeholder="URL, mã bài, sub…" /></label></div>
        {historyError ? <div className="affiliate-network-state"><ErrorState title={historyError} /><Button onClick={() => setReload(value => value + 1)}>Thử lại</Button></div>
          : loading ? <div className="affiliate-network-state"><Loading label="Đang tải lịch sử…">Đang tải lịch sử…</Loading></div>
            : links.length ? <div className="affiliate-history-table-wrap"><table><thead><tr><th>Thời gian</th><th>Chiến dịch</th><th>URL gốc</th><th>Affiliate link</th><th>Link rút gọn</th><th>Mã bài / Sub</th><th>Người tạo</th><th>Trạng thái</th></tr></thead><tbody>{links.map(link => <tr key={link.id}>
              <td data-label="Thời gian">{dateTime(link.createdAtUtc)}</td><td data-label="Chiến dịch">{link.campaignName}</td><td data-label="URL gốc"><span className="affiliate-url">{link.destinationUrl}</span></td>
              <td data-label="Affiliate link">{link.affiliateUrl && !link.error ? <CopyCell value={link.affiliateUrl} label="Sao chép link affiliate" onCopy={copy} /> : '—'}</td><td data-label="Link rút gọn">{link.shortUrl && !link.error ? <CopyCell value={link.shortUrl} label="Sao chép link rút gọn" onCopy={copy} /> : '—'}</td>
              <td data-label="Mã bài / Sub">{[link.postCode, link.sub1, link.sub2, link.sub3, link.sub4].filter(Boolean).join(' · ') || '—'}</td><td data-label="Người tạo">{link.createdBy || userName || '—'}</td><td data-label="Trạng thái"><span className={`affiliate-network-badge ${link.error || link.status.toLowerCase() === 'failed' ? 'is-error' : 'is-active'}`}>{link.error || link.status}</span>{link.error && <small className="affiliate-history-error">{link.error}</small>}</td>
            </tr>)}</tbody></table></div> : <div className="affiliate-history-empty"><EmptyState title="Chưa có affiliate link">Các link đã tạo sẽ xuất hiện tại đây.</EmptyState></div>}
        <footer className="affiliate-network-footer"><span>Hiển thị {total ? (page - 1) * PAGE_SIZE + 1 : 0}–{Math.min(page * PAGE_SIZE, total)} trong {total} link</span><Pager page={page} pages={Math.max(1, Math.ceil(total / PAGE_SIZE))} onChange={setPage} formatPage={(current, count) => `Trang ${current} / ${count}`} /></footer>
      </Card></section>
    </section>
  </div>;
}

function CopyCell({ value, label, onCopy }: { value: string; label: string; onCopy: (value: string) => void }) {
  return <span className="affiliate-copy-row"><span>{value}</span><button type="button" aria-label={label} title={label} onClick={() => onCopy(value)}>▢</button></span>;
}
