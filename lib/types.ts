// 화면과 API가 함께 쓰는 데이터 모양
export type Gender = '남' | '여';
export type Level = '상' | '중' | '하';

export interface Student {
  id: string;                 // uuid
  name: string;
  curClass: string;           // 현재(올해) 반, 예: '1반'
  assignedClass: number | null; // 임시 배정반 1~8, null = 미배정
  gender: Gender;
  level: Level;
  care: number;               // 지도난이도 0~2
  note: string;
  togetherGroup: string;      // 합반 그룹 코드(G1...), 빈 문자열이면 없음
  separates: string[];        // 분리 대상 학생 id 목록(양방향)
  pinned: boolean;            // 반 고정: 자동 배정 때 지금 배정반에 그대로 둠
}

export interface BoardState {
  boardName?: string;         // 학년 이름 (예: '3학년')
  version: number;
  classCount: number;
  students: Student[];
}

export interface BoardSummary {
  id: string;
  name: string;
  hasPin: boolean;
  studentCount: number;
  classCount: number;
  updatedAt: string;
}

export interface SnapshotMeta {
  id: string;
  name: string;
  isAuto: boolean;
  classCount: number;
  studentCount: number;
  createdAt: string;
}
