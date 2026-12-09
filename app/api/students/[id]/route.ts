import { NextRequest } from 'next/server';
import { ok, fail, parseJson, dbError } from '@/lib/api';
import { requireBoard } from '@/lib/session';
import { StudentPatchSchema, UuidSchema, pinRule } from '@/lib/validation';
import { getSupabase, fromRow, bumpVersion, type StudentRow } from '@/lib/supabase-server';

type Ctx = { params: Promise<{ id: string }> };

async function readId(ctx: Ctx) {
  const { id } = await ctx.params;
  return UuidSchema.safeParse(id).success ? id : null;
}

/** 학생 1명 상세 조회 (분리 대상 포함) */
export async function GET(_req: NextRequest, ctx: Ctx) {
  const auth = await requireBoard();
  if (!auth.ok) return auth.response;
  const { boardId } = auth;
  const id = await readId(ctx);
  if (!id) return fail('잘못된 학생 id입니다.', 400);

  const sb = getSupabase();
  const { data, error } = await sb.from('students').select('*').eq('board_id', boardId).eq('id', id).maybeSingle();
  if (error) return dbError(error);
  if (!data) return fail('학생을 찾을 수 없습니다.', 404);
  const seps = await sb.from('separations').select('a_id, b_id').eq('board_id', boardId).or(`a_id.eq.${id},b_id.eq.${id}`);
  if (seps.error) return dbError(seps.error);
  const separates = (seps.data ?? []).map(p => (p.a_id === id ? p.b_id : p.a_id));
  return ok({ student: fromRow(data as StudentRow, separates) });
}

/** 학생 기본 정보 수정 (이름·반·성별·수준·난이도·비고·배정반) */
export async function PATCH(req: NextRequest, ctx: Ctx) {
  const auth = await requireBoard();
  if (!auth.ok) return auth.response;
  const { boardId } = auth;
  const id = await readId(ctx);
  if (!id) return fail('잘못된 학생 id입니다.', 400);

  const parsed = await parseJson(req, StudentPatchSchema);
  if (!parsed.ok) return parsed.response;
  const p = parsed.data;

  const sb = getSupabase();
  if (p.assignedClass != null) {
    const board = await sb.from('boards').select('class_count').eq('id', boardId).single();
    if (board.error) return dbError(board.error);
    if (p.assignedClass > board.data.class_count) return fail('배정반이 현재 반 수보다 큽니다.', 400);
  }

  const patch: Partial<StudentRow> = {};
  if (p.name !== undefined) patch.name = p.name;
  if (p.curClass !== undefined) patch.cur_class = p.curClass;
  if (p.assignedClass !== undefined) patch.assigned_class = p.assignedClass;
  if (p.gender !== undefined) patch.gender = p.gender;
  if (p.level !== undefined) patch.level = p.level;
  if (p.care !== undefined) patch.care = p.care;
  if (p.note !== undefined) patch.note = p.note;
  if (p.togetherGroup !== undefined) patch.together_group = p.togetherGroup;
  if (p.pinned !== undefined) patch.pinned = p.pinned;
  if (p.assignedClass === null) patch.pinned = false; // 미배정으로 옮기면 고정 해제
  if (p.pinned && p.assignedClass === undefined) {
    const cur = await sb.from('students').select('assigned_class').eq('board_id', boardId).eq('id', id).maybeSingle();
    if (cur.error) return dbError(cur.error);
    if (cur.data && cur.data.assigned_class === null) return fail('반 고정은 배정반을 먼저 정한 뒤 설정할 수 있습니다.', 400);
  } else if (!pinRule(p)) return fail('반 고정은 배정반을 먼저 정한 뒤 설정할 수 있습니다.', 400);
  if (Object.keys(patch).length === 0) return fail('수정할 내용이 없습니다.', 400);

  const { data, error } = await sb.from('students').update(patch).eq('board_id', boardId).eq('id', id).select().maybeSingle();
  if (error) return dbError(error);
  if (!data) return fail('학생을 찾을 수 없습니다.', 404);
  const version = await bumpVersion(boardId);
  return ok({ student: fromRow(data as StudentRow), version });
}

/** 학생 삭제. 분리 관계는 cascade로 함께 지워지고, 혼자 남은 합반 그룹은 해제한다. */
export async function DELETE(_req: NextRequest, ctx: Ctx) {
  const auth = await requireBoard();
  if (!auth.ok) return auth.response;
  const { boardId } = auth;
  const id = await readId(ctx);
  if (!id) return fail('잘못된 학생 id입니다.', 400);

  const sb = getSupabase();
  const { data, error } = await sb.from('students').delete().eq('board_id', boardId).eq('id', id).select('together_group').maybeSingle();
  if (error) return dbError(error);
  if (!data) return fail('학생을 찾을 수 없습니다.', 404);

  const group = (data as { together_group: string }).together_group;
  if (group) {
    const rest = await sb.from('students').select('id').eq('board_id', boardId).eq('together_group', group);
    if (!rest.error && rest.data.length === 1) {
      await sb.from('students').update({ together_group: '' }).eq('board_id', boardId).eq('id', rest.data[0].id);
    }
  }
  const version = await bumpVersion(boardId);
  return ok({ deleted: id, version });
}
