import { useEffect, useState } from 'react';
import { Button, Card, Input, PageHeader, Select, Switch } from '../ui';
import type { AdminRequest } from '../users/users-api';
import {
  emptyFooterSocialLinks, footerSocialFields, getFooterSettings, SettingsApiError,
  updateFooterContactEmail, updateFooterSocialLinks, validateFooterSocialLinks,
} from './settings-api';
import type { FooterSocialKey, FooterSocialLinks } from './settings-api';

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
  const [social, setSocial] = useState<FooterSocialLinks>(emptyFooterSocialLinks);
  const [loading, setLoading] = useState(true);
  const [savingEmail, setSavingEmail] = useState(false);
  const [savingSocial, setSavingSocial] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [socialError, setSocialError] = useState<string | null>(null);
  const [socialFieldErrors, setSocialFieldErrors] = useState<Partial<Record<FooterSocialKey, string>>>({});
  const [emailSaved, setEmailSaved] = useState(false);
  const [socialSaved, setSocialSaved] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void getFooterSettings(requestAdmin, controller.signal)
      .then(value => { setEmail(value.email); setSocial(value.social); })
      .catch(reason => {
        if (!controller.signal.aborted) setEmailError(reason instanceof Error ? reason.message : 'Không tải được cài đặt.');
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [requestAdmin]);

  const saveEmail = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSavingEmail(true);
    setEmailError(null);
    setEmailSaved(false);
    try {
      await updateFooterContactEmail(requestAdmin, email.trim());
      setEmail(current => current.trim());
      setEmailSaved(true);
    } catch (reason) {
      setEmailError(reason instanceof SettingsApiError ? reason.message : 'Không lưu được cài đặt. Vui lòng thử lại.');
    } finally {
      setSavingEmail(false);
    }
  };

  const saveSocial = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const validation = validateFooterSocialLinks(social);
    setSocialFieldErrors(validation);
    setSocialError(null);
    setSocialSaved(false);
    if (Object.keys(validation).length) return;
    setSavingSocial(true);
    try {
      await updateFooterSocialLinks(requestAdmin, social);
      setSocial(current => Object.fromEntries(Object.entries(current).map(([key, value]) => [key, value.trim()])) as FooterSocialLinks);
      setSocialSaved(true);
    } catch (reason) {
      setSocialError(reason instanceof SettingsApiError ? reason.message : 'Không lưu được cài đặt. Vui lòng thử lại.');
    } finally {
      setSavingSocial(false);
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
            <Input id="footer-contact-email" type="email" value={email} onChange={event => { setEmail(event.target.value); setEmailSaved(false); }} disabled={loading || savingEmail || savingSocial} aria-describedby="footer-contact-help" />
          </label>
          <small id="footer-contact-help">Hiện ở chân trang website SoGia. Để trống để dùng email mặc định.</small>
          {loading && <p role="status">Đang tải cài đặt footer…</p>}
          {emailError && <p role="alert">{emailError}</p>}
          {emailSaved && <p role="status">Đã lưu email liên hệ.</p>}
          <Button tone="primary" type="submit" disabled={loading || savingEmail || savingSocial}>{savingEmail ? 'Đang lưu…' : 'Lưu email'}</Button>
        </form>
        <form className="studio-form-stack" onSubmit={saveSocial} aria-label="Liên kết mạng xã hội footer">
          {footerSocialFields.map(({ key, label }) => {
            const errorId = `${key}-error`;
            return <label className="studio-form-field" htmlFor={key} key={key}>{label}
              <Input id={key} type="url" inputMode="url" placeholder="https://" value={social[key]}
                onChange={event => {
                  setSocial(current => ({ ...current, [key]: event.target.value }));
                  setSocialFieldErrors(current => ({ ...current, [key]: undefined }));
                  setSocialError(null);
                  setSocialSaved(false);
                }} disabled={loading || savingEmail || savingSocial}
                aria-invalid={Boolean(socialFieldErrors[key])} aria-describedby={socialFieldErrors[key] ? errorId : 'footer-social-help'} />
              {socialFieldErrors[key] && <small id={errorId} role="alert">{socialFieldErrors[key]}</small>}
            </label>;
          })}
          <small id="footer-social-help">Hiện ở chân trang website SoGia. Để trống thì không hiện biểu tượng. Phải bắt đầu bằng https://.</small>
          {socialError && <p role="alert">{socialError}</p>}
          {socialSaved && <p role="status">Đã lưu liên kết mạng xã hội.</p>}
          <Button tone="primary" type="submit" disabled={loading || savingEmail || savingSocial}>{savingSocial ? 'Đang lưu…' : 'Lưu liên kết mạng xã hội'}</Button>
        </form>
      </Card>
    </div>
  </>;
}
