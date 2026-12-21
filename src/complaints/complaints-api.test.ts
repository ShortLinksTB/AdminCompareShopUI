import { describe, expect, it, vi } from 'vitest';
import type { AdminRequest } from '../bannedItemsApi';
import { acknowledgeComplaint, changeComplaintStatus, getComplaint, getComplaints, validNextStatuses } from './complaints-api';

const complaint = { id: 'c/1', createdAtUtc: '2026-12-20T10:00:00Z', status: 'New', fullName: 'Test', email: 'test@example.invalid', relatedUrl: null, content: 'Test', acknowledgedAtUtc: null, dueAtUtc: null, isOverdue: false, acknowledgedLate: false };
describe('complaints API client', () => {
  it('requests paginated data with active status and overdue filters', async () => {
    const admin: AdminRequest = vi.fn().mockResolvedValue(Response.json({ items: [], page: 2, pageSize: 20, totalCount: 22 }));
    await expect(getComplaints(admin, { page: 2, pageSize: 20, status: 'New', overdue: true })).resolves.toMatchObject({ totalCount: 22 });
    expect(String(vi.mocked(admin).mock.calls[0][0])).toContain('page=2&pageSize=20&status=New&overdue=true');
    expect(vi.mocked(admin).mock.calls[0][2]).toEqual({ redirectOnForbidden: false });
  });
  it('encodes the complaint id and sends acknowledge/status requests', async () => {
    const admin: AdminRequest = vi.fn().mockImplementation(() => Promise.resolve(Response.json(complaint)));
    await getComplaint(admin, 'c/1'); await acknowledgeComplaint(admin, 'c/1'); await changeComplaintStatus(admin, 'c/1', 'Closed');
    expect(vi.mocked(admin).mock.calls.map(call => call[0])).toEqual(['/admin/complaints/c%2F1', '/admin/complaints/c%2F1/acknowledge', '/admin/complaints/c%2F1/status']);
    expect(vi.mocked(admin).mock.calls[1][1]).toMatchObject({ method: 'POST' });
    expect(vi.mocked(admin).mock.calls[2][1]).toMatchObject({ method: 'PUT', body: '{"status":"Closed"}' });
  });
  it('keeps a clear 409 conflict message and maps forbidden responses', async () => {
    const conflict: AdminRequest = vi.fn().mockResolvedValue(Response.json({ title: 'Conflict' }, { status: 409 }));
    await expect(changeComplaintStatus(conflict, 'c1', 'Closed')).rejects.toMatchObject({ status: 409, message: expect.stringContaining('hãy tải lại') });
    const forbidden: AdminRequest = vi.fn().mockResolvedValue(Response.json({}, { status: 403 }));
    await expect(getComplaints(forbidden, { page: 1, pageSize: 20 })).rejects.toMatchObject({ status: 403, message: expect.stringContaining('quyền') });
  });
  it('exposes only domain-valid next status transitions', () => {
    expect(validNextStatuses).toEqual({ New: ['InProgress', 'Closed'], InProgress: ['Responded', 'Closed'], Responded: ['Closed'], Closed: [] });
  });
});
