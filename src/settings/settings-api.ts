import type { AdminRequest } from '../users/users-api';

export class SettingsApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = 'SettingsApiError';
  }
}

function readFooterContactEmail(settings: unknown): string {
  if (Array.isArray(settings)) {
    const entry = settings.find(value => value && typeof value === 'object' && 'key' in value && value.key === 'footer_contact_email');
    return entry && typeof entry === 'object' && 'value' in entry && typeof entry.value === 'string' ? entry.value : '';
  }
  if (settings && typeof settings === 'object' && 'footer_contact_email' in settings) {
    const email = settings.footer_contact_email;
    return typeof email === 'string' ? email : '';
  }
  return '';
}

export async function getFooterContactEmail(requestAdmin: AdminRequest, signal?: AbortSignal): Promise<string> {
  const response = await requestAdmin('/admin/settings', { signal }, { redirectOnForbidden: false });
  if (!response.ok) throw new SettingsApiError(response.status === 401 || response.status === 403
    ? 'Bạn không có quyền quản lý cài đặt.'
    : `Không tải được cài đặt (HTTP ${response.status}).`, response.status);
  return readFooterContactEmail(await response.json());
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
