import { z } from 'zod';

// 서버와 클라이언트가 같은 규칙으로 검증하도록 한 곳에 모아 둔다.
export const MAX_STUDENTS = 400;

export const StudentFields = z.object({
  name: z.string().trim().min(1, '이름을 입력해 주세요.').max(30, '이름은 30자 이하로 입력해 주세요.'),
  curClass: z.string().trim().min(1).max(20).default('1반'),
  assignedClass: z.number().int().min(1).max(8).nullable().default(null),
  gender: z.enum(['남', '여']).default('남'),
  level: z.enum(['상', '중', '하']).default('중'),
  care: z.number().int().min(0).max(2).default(0),
  note: z.string().trim().max(200, '비고는 200자 이하로 입력해 주세요.').default(''),
  togetherGroup: z.string().trim().max(10).default(''),
  pinned: z.boolean().default(false),
});

export const StudentSchema = StudentFields.extend({
  id: z.string().uuid(),
  separates: z.array(z.string().uuid()).max(MAX_STUDENTS).default([]),
});

function boardRules(b: { classCount: number; students: z.infer<typeof StudentSchema>[] }, ctx: z.RefinementCtx) {
    const names = new Set<string>();
    const ids = new Set<string>();
    b.students.forEach((s, i) => {
      if (names.has(s.name)) ctx.addIssue({ code: 'custom', path: ['students', i, 'name'], message: `같은 이름의 학생이 있습니다: ${s.name}` });
      if (ids.has(s.id)) ctx.addIssue({ code: 'custom', path: ['students', i, 'id'], message: '중복된 학생 id가 있습니다.' });
      if (s.assignedClass !== null && s.assignedClass > b.classCount)
        ctx.addIssue({ code: 'custom', path: ['students', i, 'assignedClass'], message: `${s.name}의 배정반이 반 수보다 큽니다.` });
      names.add(s.name);
      ids.add(s.id);
    });
  }

export const BoardPutSchema = z
  .object({
    classCount: z.number().int().min(2).max(8),
    expectedVersion: z.number().int(),
    students: z.array(StudentSchema).max(MAX_STUDENTS),
  })
  .superRefine(boardRules);

export const RestoreSchema = z
  .object({ classCount: z.number().int().min(2).max(8), students: z.array(StudentSchema).max(MAX_STUDENTS) })
  .superRefine(boardRules);

export const StudentCreateSchema = StudentFields.extend({ id: z.string().uuid().optional() });
// 주의: zod v4는 .partial() 안의 .default()도 채워 넣는다. PATCH에 쓰면 보내지 않은 필드가 기본값으로 덮어써지므로
// 기본값 없는 스키마를 따로 둔다. (보안 리뷰에서 발견: 비고만 고쳐도 합반 그룹이 지워지던 문제)
export const StudentPatchSchema = z.object({
  name: z.string().trim().min(1, '이름을 입력해 주세요.').max(30, '이름은 30자 이하로 입력해 주세요.'),
  curClass: z.string().trim().min(1).max(20),
  assignedClass: z.number().int().min(1).max(8).nullable(),
  gender: z.enum(['남', '여']),
  level: z.enum(['상', '중', '하']),
  care: z.number().int().min(0).max(2),
  note: z.string().trim().max(200, '비고는 200자 이하로 입력해 주세요.'),
  togetherGroup: z.string().trim().max(10),
  pinned: z.boolean(),
}).partial().strict();
// 반 고정은 배정반이 있을 때만 의미가 있다
export const pinRule = (s: { pinned?: boolean; assignedClass?: number | null }) => !(s.pinned && s.assignedClass == null);
export const SnapshotCreateSchema = z.object({
  name: z.string().trim().min(1).max(50).default('수동 백업'),
  isAuto: z.boolean().default(false),
});
// 학년(보드) 관리 — 관리자 전용
// 학년 PIN 은 6자리 이상: 학년마다 비교하므로 짧으면 맞히기 쉬워진다
const PinField = z.string().regex(/^\d{6,12}$/, '학년 PIN은 6~12자리 숫자로 정해 주세요.');
const BoardName = z.string().trim().min(1, '학년 이름을 입력해 주세요.').max(20, '학년 이름은 20자 이하로 입력해 주세요.');
export const BoardCreateSchema = z.object({ name: BoardName, pin: PinField }).strict();
export const BoardPatchSchema = z.object({ name: BoardName, pin: PinField }).partial().strict()
  .refine(b => b.name !== undefined || b.pin !== undefined, '수정할 내용이 없습니다.');
// 학년 id: 기본 학년 id(00000000-…-0001)는 RFC 버전 자리가 0이라 zod v4 의 .uuid() 를 통과하지 못한다 → 형식만 보는 guid 사용
export const BoardIdSchema = z.guid();
export const EnterSchema = z.object({ boardId: BoardIdSchema.nullable() }).strict();
export const PinSchema = z.object({ pin: z.string().regex(/^\d{4,12}$/, 'PIN 형식이 올바르지 않습니다.') });
export const UuidSchema = z.string().uuid();
