// 화면에서 API를 부르는 얇은 헬퍼. 실패하면 서버의 { error } 메시지로 ApiError를 던진다.
import type { BoardState, BoardSummary, Student, SnapshotMeta } from './types';

export class ApiError extends Error {
  constructor(message: string, public status: number) { super(message); }
}

async function api<T>(path: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const { json, ...rest } = init ?? {};
  let res: Response;
  try {
    res = await fetch(path, {
      ...rest,
      headers: json !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: json !== undefined ? JSON.stringify(json) : undefined,
      cache: 'no-store',
    });
  } catch {
    throw new ApiError('서버에 연결할 수 없습니다. 인터넷 연결을 확인해 주세요.', 0);
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(body.error || `요청 실패 (${res.status})`, res.status);
  return body as T;
}

export interface AuthStatus {
  authenticated: boolean;
  role?: 'admin' | 'teacher';
  boardId?: string | null;
  boardName?: string | null;
}

export const authApi = {
  status: () => api<AuthStatus>('/api/auth'),
  login: (pin: string) => api<{ authenticated: boolean; role: 'admin' | 'teacher' }>('/api/auth', { method: 'POST', json: { pin } }),
  logout: () => api<{ authenticated: boolean }>('/api/auth', { method: 'DELETE' }),
};

export const boardApi = {
  get: (since?: number) => api<BoardState | { unchanged: true; version: number }>(`/api/board${since ? `?since=${since}` : ''}`),
  put: (classCount: number, students: Student[], expectedVersion: number) =>
    api<{ version: number }>('/api/board', { method: 'PUT', json: { classCount, students, expectedVersion } }),
};

type StudentInput = Omit<Student, 'id' | 'separates'> & { id?: string };
export const studentApi = {
  create: (s: StudentInput) => api<{ student: Student; version: number }>('/api/students', { method: 'POST', json: s }),
  update: (id: string, patch: Partial<StudentInput>) =>
    api<{ student: Student; version: number }>(`/api/students/${id}`, { method: 'PATCH', json: patch }),
  remove: (id: string) => api<{ deleted: string; version: number }>(`/api/students/${id}`, { method: 'DELETE' }),
};

export const snapshotApi = {
  list: () => api<{ snapshots: SnapshotMeta[] }>('/api/snapshots'),
  create: (name: string, isAuto = false) => api<{ id: string }>('/api/snapshots', { method: 'POST', json: { name, isAuto } }),
  remove: (id: string) => api<{ deleted: string }>(`/api/snapshots/${id}`, { method: 'DELETE' }),
  restore: (id: string) => api<BoardState>(`/api/snapshots/${id}/restore`, { method: 'POST' }),
};

// 관리자 전용: 학년(보드) 관리
export const adminApi = {
  list: () => api<{ boards: BoardSummary[]; currentBoardId: string | null }>('/api/admin/boards'),
  create: (name: string, pin: string) => api<{ board: { id: string; name: string } }>('/api/admin/boards', { method: 'POST', json: { name, pin } }),
  update: (id: string, patch: { name?: string; pin?: string }) => api<{ board: { id: string; name: string } }>(`/api/admin/boards/${id}`, { method: 'PATCH', json: patch }),
  remove: (id: string) => api<{ deleted: string }>(`/api/admin/boards/${id}`, { method: 'DELETE' }),
  enter: (boardId: string | null) => api<{ boardId: string | null }>('/api/admin/enter', { method: 'POST', json: { boardId } }),
};
