import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SettingsPage } from './SettingsPage';
import type { AdminRequest } from '../users/users-api';

afterEach(cleanup);

function makeRequest(...responses: Response[]): AdminRequest {
  return vi.fn(async () => responses.shift() ?? Response.json({ footer_contact_email: '' }));
}

describe('SettingsPage', () => {
  it('renders the wireframe sections, all existing settings and defaults', async () => {
    render(<SettingsPage requestAdmin={makeRequest(Response.json([{ key: 'footer_contact_email', value: 'hello@example.com' }]))} />);

    expect(screen.getByRole('heading', { name: 'Settings' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'General' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Data quality' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Product display currency' })).toHaveValue('VND');
    expect(screen.getByRole('combobox', { name: 'Default timezone' })).toHaveValue('Asia/Ho_Chi_Minh');
    expect(screen.getByRole('combobox', { name: 'Stale offer threshold' })).toHaveValue('24');
    expect(screen.getByRole('switch', { name: 'Outlier detection' })).toBeChecked();
    expect(screen.getByRole('switch', { name: 'Auto matching suggestions' })).toBeChecked();
    expect(screen.getByRole('switch', { name: 'Notify failed sync' })).toBeChecked();
    expect(screen.getByRole('heading', { name: 'Footer website' })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Email liên hệ ở footer' })).toHaveValue('hello@example.com'));
    expect(screen.getByRole('textbox', { name: 'Link Facebook' })).toHaveValue('');
    expect(screen.getByRole('textbox', { name: 'Link Instagram' })).toHaveValue('');
    expect(screen.getByRole('textbox', { name: 'Link LinkedIn' })).toHaveValue('');
    expect(screen.getByRole('button', { name: 'Lưu email' })).toHaveClass('studio-button-primary');
    expect(screen.getByRole('button', { name: 'Save settings' })).toBeInTheDocument();
  });

  it('keeps each data quality switch independently keyboard operable', () => {
    render(<SettingsPage requestAdmin={makeRequest(Response.json({ footer_contact_email: '' }))} />);
    const outlier = screen.getByRole('switch', { name: 'Outlier detection' });
    const matching = screen.getByRole('switch', { name: 'Auto matching suggestions' });
    const failedSync = screen.getByRole('switch', { name: 'Notify failed sync' });

    fireEvent.click(outlier);
    fireEvent.click(matching);
    fireEvent.click(failedSync);

    expect(outlier).not.toBeChecked();
    expect(matching).not.toBeChecked();
    expect(failedSync).not.toBeChecked();
  });

  it('loads and saves only footer_contact_email', async () => {
    const requestAdmin = vi.fn<AdminRequest>()
      .mockResolvedValueOnce(Response.json([{ key: 'footer_contact_email', value: 'old@example.com' }]))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    render(<SettingsPage requestAdmin={requestAdmin} />);
    const input = await screen.findByRole('textbox', { name: 'Email liên hệ ở footer' });
    expect(input).toHaveValue('old@example.com');
    fireEvent.change(input, { target: { value: 'new@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu email' }));
    await screen.findByText('Đã lưu email liên hệ.');
    expect(requestAdmin).toHaveBeenNthCalledWith(1, '/admin/settings', expect.objectContaining({ signal: expect.any(AbortSignal) }), { redirectOnForbidden: false });
    expect(requestAdmin).toHaveBeenNthCalledWith(2, '/admin/settings', expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ footer_contact_email: 'new@example.com' }) }), { redirectOnForbidden: false });
  });

  it('shows API validation errors and permission errors', async () => {
    const invalid = makeRequest(Response.json({ footer_contact_email: '' }), new Response(null, { status: 400 }));
    const { unmount } = render(<SettingsPage requestAdmin={invalid} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Lưu email' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Email không hợp lệ');
    unmount();

    render(<SettingsPage requestAdmin={makeRequest(new Response(null, { status: 403 }))} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('không có quyền');
  });

  it('does not send changes for General or Data quality', async () => {
    const requestAdmin = vi.fn<AdminRequest>().mockResolvedValue(Response.json({ footer_contact_email: '' }));
    render(<SettingsPage requestAdmin={requestAdmin} />);
    await waitFor(() => expect(requestAdmin).toHaveBeenCalledTimes(1));
    expect(requestAdmin.mock.calls.every(([path]) => path === '/admin/settings')).toBe(true);
  });

  it('loads social values from key/value settings and saves only the three social keys', async () => {
    const requestAdmin = vi.fn<AdminRequest>()
      .mockResolvedValueOnce(Response.json([
        { key: 'footer_contact_email', value: 'hello@example.com' },
        { key: 'footer_social_facebook', value: 'https://www.facebook.com/example' },
        { key: 'unrelated_setting', value: 'ignored' },
      ]))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    render(<SettingsPage requestAdmin={requestAdmin} />);
    expect(await screen.findByRole('textbox', { name: 'Link Facebook' })).toHaveValue('https://www.facebook.com/example');
    expect(screen.getByRole('textbox', { name: 'Link Instagram' })).toHaveValue('');
    expect(requestAdmin).toHaveBeenCalledTimes(1);

    fireEvent.change(screen.getByRole('textbox', { name: 'Link Instagram' }), { target: { value: 'https://instagram.com/example' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Link LinkedIn' }), { target: { value: 'https://lnkd.in/example' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu liên kết mạng xã hội' }));
    expect(await screen.findByText('Đã lưu liên kết mạng xã hội.')).toBeInTheDocument();
    expect(requestAdmin).toHaveBeenNthCalledWith(2, '/admin/settings', expect.objectContaining({
      method: 'PATCH',
      body: JSON.stringify({
        footer_social_facebook: 'https://www.facebook.com/example',
        footer_social_instagram: 'https://instagram.com/example',
        footer_social_linkedin: 'https://lnkd.in/example',
      }),
    }), { redirectOnForbidden: false });
  });

  it('reports invalid social URLs on their own fields without calling the API', async () => {
    const requestAdmin = makeRequest(Response.json({ footer_contact_email: '' }));
    render(<SettingsPage requestAdmin={requestAdmin} />);
    const facebook = await screen.findByRole('textbox', { name: 'Link Facebook' });
    fireEvent.change(facebook, { target: { value: 'http://instagram.com/wrong-network' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu liên kết mạng xã hội' }));
    expect(await screen.findByText(/Link Facebook phải là URL https/)).toBeInTheDocument();
    expect(facebook).toHaveAttribute('aria-invalid', 'true');
    expect(requestAdmin).toHaveBeenCalledTimes(1);
  });

  it('identifies the social field rejected by API and reports forbidden access', async () => {
    const requestAdmin = vi.fn<AdminRequest>()
      .mockResolvedValueOnce(Response.json([{ key: 'footer_contact_email', value: '' }]))
      .mockResolvedValueOnce(Response.json({ errors: { footer_social_linkedin: ['Invalid URL'] } }, { status: 400 }));
    render(<SettingsPage requestAdmin={requestAdmin} />);
    await screen.findByRole('textbox', { name: 'Link LinkedIn' });
    fireEvent.change(screen.getByRole('textbox', { name: 'Link LinkedIn' }), { target: { value: 'https://linkedin.com/example' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu liên kết mạng xã hội' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Link LinkedIn không hợp lệ');
    cleanup();

    render(<SettingsPage requestAdmin={makeRequest(new Response(null, { status: 403 }))} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('không có quyền');
  });

  it('keeps email and social updates in separate PATCH requests', async () => {
    const requestAdmin = vi.fn<AdminRequest>()
      .mockResolvedValueOnce(Response.json([{ key: 'footer_contact_email', value: 'before@example.com' }]))
      .mockResolvedValue(new Response(null, { status: 204 }));
    render(<SettingsPage requestAdmin={requestAdmin} />);
    const email = await screen.findByRole('textbox', { name: 'Email liên hệ ở footer' });
    fireEvent.change(email, { target: { value: 'after@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu email' }));
    await screen.findByText('Đã lưu email liên hệ.');
    fireEvent.change(screen.getByRole('textbox', { name: 'Link Facebook' }), { target: { value: 'https://fb.com/example' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu liên kết mạng xã hội' }));
    await screen.findByText('Đã lưu liên kết mạng xã hội.');
    expect(JSON.parse(requestAdmin.mock.calls[1][1]?.body as string)).toEqual({ footer_contact_email: 'after@example.com' });
    expect(Object.keys(JSON.parse(requestAdmin.mock.calls[2][1]?.body as string))).toEqual([
      'footer_social_facebook', 'footer_social_instagram', 'footer_social_linkedin',
    ]);
  });
});
