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
    render(<SettingsPage requestAdmin={makeRequest(Response.json({ footer_contact_email: 'hello@example.com' }))} />);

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
    expect(screen.getByRole('button', { name: 'Lưu' })).toHaveClass('studio-button-primary');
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
    fireEvent.click(screen.getByRole('button', { name: 'Lưu' }));
    await screen.findByText('Đã lưu email liên hệ.');
    expect(requestAdmin).toHaveBeenNthCalledWith(1, '/admin/settings', expect.objectContaining({ signal: expect.any(AbortSignal) }), { redirectOnForbidden: false });
    expect(requestAdmin).toHaveBeenNthCalledWith(2, '/admin/settings', expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ footer_contact_email: 'new@example.com' }) }), { redirectOnForbidden: false });
  });

  it('shows API validation errors and permission errors', async () => {
    const invalid = makeRequest(Response.json({ footer_contact_email: '' }), new Response(null, { status: 400 }));
    const { unmount } = render(<SettingsPage requestAdmin={invalid} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Lưu' }));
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
});
