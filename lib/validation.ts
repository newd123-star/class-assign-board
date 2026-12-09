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
});

export const StudentSchema = StudentFields.extend({
  id: z.string().uuid(),
  separates: z.array(z.string().uuid()).max(MAX_STUDENTS).default([]),
});

export const BoardPutSchema = z
  .object({
    classCount: z.number().int().min(2).max(8),
    expectedVersion: z.number().int().nullable(),
    students: z.array(StudentSchema).max(MAX_STUDENTS),
  })
  .superRefine((b, ctx) => {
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
  });

export const StudentCreateSchema = StudentFields.extend({ id: z.string().uuid().optional() });
export const StudentPatchSchema = StudentFields.partial().strict();
export const SnapshotCreateSchema = z.object({
  name: z.string().trim().min(1).max(50).default('수동 백업'),
  isAuto: z.boolean().default(false),
});
export const PinSchema = z.object({ pin: z.string().regex(/^\d{4,12}$/, 'PIN은 4~12자리 숫자입니다.') });
export const UuidSchema = z.string().uuid();
