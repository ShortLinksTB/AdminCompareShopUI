import type { AdminRequest } from '../users/users-api';

export class SettingsApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = 'SettingsApiError';
  }
}

export async function getFooterContactEmail(requestAdmin: AdminRequest, signal?: AbortSignal): Promise<string> {
  const response = await requestAdmin('/admin/settings', { signal }, { redirectOnForbidden: false });
  if (!response.ok) throw new SettingsApiError(response.status === 401 || response.status === 403
    ? 'Bạn không có quyền quản lý cài đặt.'
    : `Không tải được cài đặt (HTTP ${response.status}).`, response.status);
  const settings = await response.json() as { footer_contact_email?: unknown };
  return typeof settings.footer_contact_email === 'string' ? settings.footer_contact_email : '';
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
