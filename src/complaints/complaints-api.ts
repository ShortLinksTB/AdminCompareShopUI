import type { AdminRequest } from '../bannedItemsApi';

export type ComplaintStatus = 'New' | 'InProgress' | 'Responded' | 'Closed';
export interface ComplaintListItem {
  id: string; createdAtUtc: string; status: ComplaintStatus; fullName: string; email: string;
  relatedUrl: string | null; acknowledgedAtUtc: string | null; dueAtUtc: string | null;
  isOverdue: boolean; acknowledgedLate: boolean;
}
export interface ComplaintDetail extends ComplaintListItem { content: string }
export interface ComplaintPage { items: ComplaintListItem[]; page: number; pageSize: number; totalCount: number }

export class ComplaintsApiError extends Error {
  constructor(message: string, readonly status: number) { super(message); this.name = 'ComplaintsApiError'; }
}

async function request<T>(admin: AdminRequest, path: string, init?: RequestInit): Promise<T> {
  const response = await admin(`/admin/complaints${path}`, init, { redirectOnForbidden: false });
  if (!response.ok) {
    let message = response.status === 403 ? 'Bạn không có quyền xem và quản lý khiếu nại.'
      : response.status === 404 ? 'Không tìm thấy khiếu nại này.'
        : response.status === 409 ? 'Không thể chuyển trạng thái này. Khiếu nại có thể đã được cập nhật; hãy tải lại và thử lại.'
          : `Không thể tải hoặc cập nhật khiếu nại (${response.status}).`;
    throw new ComplaintsApiError(message, response.status);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export function getComplaints(admin: AdminRequest, params: { page: number; pageSize: number; status?: string; overdue?: boolean }, signal?: AbortSignal) {
  const query = new URLSearchParams({ page: String(params.page), pageSize: String(params.pageSize) });
  if (params.status) query.set('status', params.status);
  if (params.overdue) query.set('overdue', 'true');
  return request<ComplaintPage>(admin, `?${query}`, { signal });
}
export const getComplaint = (admin: AdminRequest, id: string, signal?: AbortSignal) => request<ComplaintDetail>(admin, `/${encodeURIComponent(id)}`, { signal });
export const acknowledgeComplaint = (admin: AdminRequest, id: string) => request<ComplaintDetail>(admin, `/${encodeURIComponent(id)}/acknowledge`, { method: 'POST' });
export const changeComplaintStatus = (admin: AdminRequest, id: string, status: ComplaintStatus) => request<ComplaintDetail>(admin, `/${encodeURIComponent(id)}/status`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status }) });

export const validNextStatuses: Record<ComplaintStatus, ComplaintStatus[]> = {
  New: ['InProgress', 'Closed'], InProgress: ['Responded', 'Closed'], Responded: ['Closed'], Closed: [],
};
export const complaintStatusLabels: Record<ComplaintStatus, string> = { New: 'Mới', InProgress: 'Đang xử lý', Responded: 'Đã phản hồi', Closed: 'Đã đóng' };
