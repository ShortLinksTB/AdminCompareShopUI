import type { AdminRequest } from '../users/users-api';

export class SettingsApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = 'SettingsApiError';
  }
}

export const footerSocialFields = [
  { key: 'footer_social_facebook', label: 'Link Facebook', hosts: ['facebook.com', 'fb.com', 'fb.me'] },
  { key: 'footer_social_instagram', label: 'Link Instagram', hosts: ['instagram.com'] },
  { key: 'footer_social_linkedin', label: 'Link LinkedIn', hosts: ['linkedin.com', 'lnkd.in'] },
] as const;

export type FooterSocialKey = typeof footerSocialFields[number]['key'];
export type FooterSocialLinks = Record<FooterSocialKey, string>;
export type FooterSettings = { email: string; social: FooterSocialLinks };

export const emptyFooterSocialLinks: FooterSocialLinks = {
  footer_social_facebook: '',
  footer_social_instagram: '',
  footer_social_linkedin: '',
};

function readSettings(settings: unknown): Record<string, string> {
  if (Array.isArray(settings)) {
    return settings.reduce<Record<string, string>>((result, value) => {
      if (value && typeof value === 'object' && 'key' in value && 'value' in value &&
          typeof value.key === 'string' && typeof value.value === 'string') result[value.key] = value.value;
      return result;
    }, {});
  }
  return settings && typeof settings === 'object'
    ? Object.fromEntries(Object.entries(settings).filter((entry): entry is [string, string] => typeof entry[1] === 'string'))
    : {};
}

function isAllowedSocialUrl(value: string, hosts: readonly string[]): boolean {
  if (!value) return true;
  if (value.length > 2048 || /[\s\u0000-\u001f\u007f]/.test(value)) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password &&
      hosts.some(host => url.hostname === host || url.hostname.endsWith(`.${host}`));
  } catch {
    return false;
  }
}

export function validateFooterSocialLinks(links: FooterSocialLinks): Partial<Record<FooterSocialKey, string>> {
  const errors: Partial<Record<FooterSocialKey, string>> = {};
  for (const field of footerSocialFields) {
    const value = links[field.key].trim();
    if (value && (!value.startsWith('https://') || !isAllowedSocialUrl(value, field.hosts))) {
      errors[field.key] = `${field.label} phải là URL https thuộc đúng mạng xã hội.`;
    }
  }
  return errors;
}

export async function getFooterSettings(requestAdmin: AdminRequest, signal?: AbortSignal): Promise<FooterSettings> {
  const response = await requestAdmin('/admin/settings', { signal }, { redirectOnForbidden: false });
  if (!response.ok) throw new SettingsApiError(response.status === 401 || response.status === 403
    ? 'Bạn không có quyền quản lý cài đặt.'
    : `Không tải được cài đặt (HTTP ${response.status}).`, response.status);
  const settings = readSettings(await response.json());
  return {
    email: settings.footer_contact_email ?? '',
    social: Object.fromEntries(footerSocialFields.map(({ key }) => [key, settings[key] ?? ''])) as FooterSocialLinks,
  };
}

export async function getFooterContactEmail(requestAdmin: AdminRequest, signal?: AbortSignal): Promise<string> {
  return (await getFooterSettings(requestAdmin, signal)).email;
}

export async function updateFooterContactEmail(requestAdmin: AdminRequest, email: string): Promise<void> {
  const response = await requestAdmin('/admin/settings', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ footer_contact_email: email }),
  }, { redirectOnForbidden: false });
  if (!response.ok) throw new SettingsApiError(response.status === 400
    ? 'Email không hợp lệ. Vui lòng kiểm tra lại.'
    : response.status === 401 || response.status === 403
      ? 'Bạn không có quyền quản lý cài đặt.'
      : `Không lưu được cài đặt (HTTP ${response.status}).`, response.status);
}

export async function updateFooterSocialLinks(requestAdmin: AdminRequest, links: FooterSocialLinks): Promise<void> {
  const response = await requestAdmin('/admin/settings', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(Object.fromEntries(footerSocialFields.map(({ key }) => [key, links[key].trim()]))),
  }, { redirectOnForbidden: false });
  if (!response.ok) {
    if (response.status === 400) {
      let details = '';
      try { details = JSON.stringify(await response.json()); } catch { /* API may return an empty body. */ }
      const invalidField = footerSocialFields.find(({ key, label }) => details.includes(key) || details.toLowerCase().includes(label.toLowerCase()));
      throw new SettingsApiError(invalidField
        ? `${invalidField.label} không hợp lệ. Vui lòng kiểm tra lại.`
        : 'Một hoặc nhiều link mạng xã hội không hợp lệ. Vui lòng kiểm tra từng ô.', 400);
    }
    throw new SettingsApiError(response.status === 401 || response.status === 403
      ? 'Bạn không có quyền quản lý cài đặt.'
      : `Không lưu được cài đặt (HTTP ${response.status}).`, response.status);
  }
}
