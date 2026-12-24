import { useEffect, useState } from 'react';
import { Button, Card, Input, PageHeader, Select, Switch } from '../ui';
import type { AdminRequest } from '../users/users-api';
import { getFooterContactEmail, SettingsApiError, updateFooterContactEmail } from './settings-api';

const initialQualitySettings = {
  outlierDetection: true,
  autoMatchingSuggestions: true,
  notifyFailedSync: true,
};

const qualityControls = [
  { key: 'outlierDetection', label: 'Outlier detection', description: 'Flag offer có giá lệch khỏi median.' },
  { key: 'autoMatchingSuggestions', label: 'Auto matching suggestions', description: 'Tạo đề xuất match tự động.' },
  { key: 'notifyFailedSync', label: 'Notify failed sync', description: 'Gửi cảnh báo cho Super Admin.' },
] as const;

export function SettingsPage({ requestAdmin }: { requestAdmin: AdminRequest }) {
  const [qualitySettings, setQualitySettings] = useState(initialQualitySettings);
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void getFooterContactEmail(requestAdmin, controller.signal)
      .then(value => setEmail(value))
      .catch(reason => {
        if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'Không tải được cài đặt.');
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [requestAdmin]);

  const saveEmail = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      await updateFooterContactEmail(requestAdmin, email.trim());
      setEmail(current => current.trim());
      setSaved(true);
    } catch (reason) {
      setError(reason instanceof SettingsApiError ? reason.message : 'Không lưu được cài đặt. Vui lòng thử lại.');
    } finally {
      setSaving(false);
    }
  };

  const updateQualitySetting = (key: keyof typeof initialQualitySettings, checked: boolean) => {
    setQualitySettings(current => ({ ...current, [key]: checked }));
  };

  return <>
    <PageHeader eyebrow="SYSTEM" title="Settings" description="Cấu hình hiển thị, dữ liệu và hành vi hệ thống."
      actions={<Button tone="primary" type="button">Save settings</Button>} />
    <div className="studio-card-grid">
      <Card className="studio-card-content" aria-labelledby="settings-general-title">
        <h2 id="settings-general-title">General</h2>
        <div className="studio-form-stack">
          <label className="studio-form-field">Product display currency
            <Select aria-label="Product display currency" defaultValue="VND">
              <option value="VND">VND — Vietnamese đồng</option>
              <option value="USD">USD — US dollar</option>
            </Select>
          </label>
          <label className="studio-form-field">Default timezone
            <Select aria-label="Default timezone" defaultValue="Asia/Ho_Chi_Minh">
              <option value="Asia/Ho_Chi_Minh">Asia/Ho_Chi_Minh</option>
              <option value="UTC">UTC</option>
            </Select>
          </label>
          <label className="studio-form-field">Stale offer threshold
            <Select aria-label="Stale offer threshold" defaultValue="24">
              <option value="12">12 hours</option>
              <option value="24">24 hours</option>
              <option value="48">48 hours</option>
            </Select>
          </label>
        </div>
      </Card>
      <Card className="studio-card-content" aria-labelledby="settings-quality-title">
        <h2 id="settings-quality-title">Data quality</h2>
        <div className="studio-switch-list">
          {qualityControls.map(({ key, label, description }) => <div className="studio-switch-row" key={key}>
            <span><b>{label}</b><small>{description}</small></span>
            <Switch label={label} checked={qualitySettings[key]} onChange={checked => updateQualitySetting(key, checked)} />
          </div>)}
        </div>
      </Card>
      <Card className="studio-card-content" aria-labelledby="settings-footer-title">
        <h2 id="settings-footer-title">Footer website</h2>
        <form className="studio-form-stack" onSubmit={saveEmail}>
          <label className="studio-form-field" htmlFor="footer-contact-email">Email liên hệ ở footer
            <Input id="footer-contact-email" type="email" value={email} onChange={event => { setEmail(event.target.value); setSaved(false); }} disabled={loading || saving} aria-describedby="footer-contact-help" />
          </label>
          <small id="footer-contact-help">Hiện ở chân trang website SoGia. Để trống để dùng email mặc định.</small>
          {loading && <p role="status">Đang tải email cài đặt…</p>}
          {error && <p role="alert">{error}</p>}
          {saved && <p role="status">Đã lưu email liên hệ.</p>}
          <Button tone="primary" type="submit" disabled={loading || saving}>{saving ? 'Đang lưu…' : 'Lưu'}</Button>
        </form>
      </Card>
    </div>
  </>;
}
