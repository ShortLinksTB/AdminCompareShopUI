import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { AdminRequest } from '../bannedItemsApi';
import { ComplaintDetailPage, ComplaintsPage } from './ComplaintsPage';

const item = { id: 'c1', createdAtUtc: '2026-12-20T10:00:00Z', status: 'New' as const, fullName: 'Người gửi test', email: 'fake@example.invalid', relatedUrl: null, acknowledgedAtUtc: null, dueAtUtc: '2026-12-22T10:00:00Z', isOverdue: true, acknowledgedLate: false };
const detail = { ...item, content: 'Nội dung giả dùng trong test.' };
const page = { items: [item], page: 1, pageSize: 20, totalCount: 1 };
afterEach(cleanup);
function list(admin: AdminRequest, permissions = ['complaints.manage']) { return render(<MemoryRouter><ComplaintsPage requestAdmin={admin} permissions={permissions} /></MemoryRouter>); }

describe('ComplaintsPage', () => {
  it('loads list, displays overdue flag and applies status/overdue filters', async () => {
    const admin: AdminRequest = vi.fn().mockResolvedValue(Response.json(page));
    list(admin);
    expect(await screen.findByRole('link', { name: 'Người gửi test' })).toHaveAttribute('href', '/complaints/c1');
    expect(screen.getAllByText(/Quá hạn/)).toHaveLength(2);
    fireEvent.change(screen.getByLabelText('Lọc theo trạng thái'), { target: { value: 'New' } });
    await waitFor(() => expect(vi.mocked(admin).mock.calls.at(-1)?.[0]).toContain('status=New'));
    fireEvent.click(screen.getByLabelText('Chỉ quá hạn'));
    await waitFor(() => expect(vi.mocked(admin).mock.calls.at(-1)?.[0]).toContain('overdue=true'));
  });
  it('does not request or reveal data without complaints.manage', () => {
    const admin: AdminRequest = vi.fn(); list(admin, ['dashboard.read']);
    expect(screen.getByText(/Cần quyền complaints.manage/)).toBeInTheDocument();
    expect(admin).not.toHaveBeenCalled();
  });
  it('renders the empty and retryable error states', async () => {
    const emptyAdmin: AdminRequest = vi.fn().mockResolvedValue(Response.json({ ...page, items: [], totalCount: 0 }));
    list(emptyAdmin); expect(await screen.findByText('Chưa có khiếu nại')).toBeInTheDocument();
    cleanup();
    const failed: AdminRequest = vi.fn().mockResolvedValue(Response.json({}, { status: 500 }));
    list(failed); expect(await screen.findByRole('button', { name: 'Thử lại' })).toBeInTheDocument();
  });
});

describe('ComplaintDetailPage', () => {
  it('shows the warning, acknowledges once, and applies an allowed transition', async () => {
    const admin: AdminRequest = vi.fn()
      .mockResolvedValueOnce(Response.json(detail))
      .mockResolvedValueOnce(Response.json({ ...detail, status: 'InProgress', acknowledgedAtUtc: '2026-12-21T10:00:00Z' }))
      .mockResolvedValueOnce(Response.json({ ...detail, status: 'Closed' }));
    render(<MemoryRouter initialEntries={['/complaints/c1']}><Routes><Route path="/complaints/:id" element={<ComplaintDetailPage requestAdmin={admin} permissions={['complaints.manage']} />} /></Routes></MemoryRouter>);
    expect(await screen.findByText('Nội dung giả dùng trong test.')).toBeInTheDocument();
    expect(screen.getByText(/Hệ thống chỉ ghi lại thời điểm/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Ghi nhận đã xác nhận với người gửi' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Đã ghi nhận');
    expect(screen.getByRole('button', { name: /Đã xác nhận/ })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Trạng thái tiếp theo'), { target: { value: 'Closed' } });
    fireEvent.click(screen.getByRole('button', { name: 'Áp dụng trạng thái' }));
    await waitFor(() => expect(vi.mocked(admin).mock.calls[2][1]).toMatchObject({ method: 'PUT' }));
  });
  it('reports a 409 conflict and does not offer transitions for Closed', async () => {
    const admin: AdminRequest = vi.fn().mockResolvedValueOnce(Response.json({ ...detail, status: 'InProgress' })).mockResolvedValueOnce(Response.json({}, { status: 409 }));
    render(<MemoryRouter initialEntries={['/complaints/c1']}><Routes><Route path="/complaints/:id" element={<ComplaintDetailPage requestAdmin={admin} permissions={['complaints.manage']} />} /></Routes></MemoryRouter>);
    await screen.findByText('Nội dung giả dùng trong test.');
    fireEvent.change(screen.getByLabelText('Trạng thái tiếp theo'), { target: { value: 'Responded' } });
    fireEvent.click(screen.getByRole('button', { name: 'Áp dụng trạng thái' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Không thể chuyển trạng thái');
    cleanup();
    const closed: AdminRequest = vi.fn().mockResolvedValue(Response.json({ ...detail, status: 'Closed' }));
    render(<MemoryRouter initialEntries={['/complaints/c1']}><Routes><Route path="/complaints/:id" element={<ComplaintDetailPage requestAdmin={closed} permissions={['complaints.manage']} />} /></Routes></MemoryRouter>);
    await screen.findByText('Nội dung giả dùng trong test.');
    expect(screen.queryByLabelText('Trạng thái tiếp theo')).not.toBeInTheDocument();
  });
});
