import { describe, expect, it, vi } from 'vitest';
import type { AdminRequest } from '../users/users-api';
import { getFooterContactEmail, SettingsApiError, updateFooterContactEmail } from './settings-api';

describe('settings API', () => {
  it('loads the footer email and treats missing values as empty', async () => {
    const request = vi.fn<AdminRequest>().mockResolvedValueOnce(Response.json({ footer_contact_email: 'support@example.com' })).mockResolvedValueOnce(Response.json({}));
    await expect(getFooterContactEmail(request)).resolves.toBe('support@example.com');
    await expect(getFooterContactEmail(request)).resolves.toBe('');
    expect(request).toHaveBeenCalledWith('/admin/settings', { signal: undefined }, { redirectOnForbidden: false });
  });

  it('loads the footer email from the key/value settings response returned by the API', async () => {
    const request = vi.fn<AdminRequest>().mockResolvedValue(Response.json([
      { key: 'footer_contact_email', value: 'qc-footer@example.com' },
      { key: 'offers_display_count', value: '8' },
    ]));
    await expect(getFooterContactEmail(request)).resolves.toBe('qc-footer@example.com');
  });

  it('maps permission and generic load failures', async () => {
    const request = vi.fn<AdminRequest>().mockResolvedValueOnce(new Response(null, { status: 403 })).mockResolvedValueOnce(new Response(null, { status: 500 }));
    await expect(getFooterContactEmail(request)).rejects.toMatchObject<Partial<SettingsApiError>>({ status: 403 });
    await expect(getFooterContactEmail(request)).rejects.toThrow('HTTP 500');
  });

  it('patches only footer_contact_email and reports validation and permission failures', async () => {
    const request = vi.fn<AdminRequest>().mockResolvedValueOnce(new Response(null, { status: 204 })).mockResolvedValueOnce(new Response(null, { status: 400 })).mockResolvedValueOnce(new Response(null, { status: 401 }));
    await expect(updateFooterContactEmail(request, 'support@example.com')).resolves.toBeUndefined();
    expect(request).toHaveBeenCalledWith('/admin/settings', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ footer_contact_email: 'support@example.com' }) }, { redirectOnForbidden: false });
    await expect(updateFooterContactEmail(request, 'bad')).rejects.toThrow('Email không hợp lệ');
    await expect(updateFooterContactEmail(request, '')).rejects.toThrow('không có quyền');
  });
});
