#!/usr/bin/env node
// PostToolUse 훅: Claude가 파일을 쓰거나 고칠 때마다 실행된다.
// 1) 비밀키처럼 보이는 문자열이 들어갔는지 검사 → 있으면 exit 2로 Claude에게 알려 바로 고치게 한다.
// 2) 어떤 파일을 언제 고쳤는지 .claude/edit-log.txt에 한 줄씩 기록한다(내용은 기록하지 않음).
import { readFileSync, appendFileSync, existsSync } from 'node:fs';
import { relative, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

let input = '';
try { input = readFileSync(0, 'utf8'); } catch { process.exit(0); }
let data;
try { data = JSON.parse(input); } catch { process.exit(0); }

const file = data?.tool_input?.file_path;
if (!file || !existsSync(file)) process.exit(0);

const rel = relative(root, file).replaceAll('\\', '/');
const logLine = `${new Date().toISOString()}\t${data.tool_name}\t${rel}\n`;
try { appendFileSync(resolve(root, '.claude', 'edit-log.txt'), logLine); } catch { /* 기록 실패는 무시 */ }

// .env 파일 자체는 비밀을 담는 곳이므로 검사하지 않는다(어차피 gitignore 대상).
if (/(^|\/)\.env(\.local|\.development|\.production)?$/.test(rel)) process.exit(0);
if (rel.startsWith('..') || rel.includes('node_modules/')) process.exit(0);

const text = readFileSync(file, 'utf8');
const rules = [
  [/eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}/, 'JWT 형태의 키(Supabase anon/service_role 키일 수 있음)'],
  [/sb_(secret|publishable)_[A-Za-z0-9_-]{16,}/, 'Supabase 신규 형식 API 키'],
  [/NEXT_PUBLIC_[A-Z_]*(SERVICE|SECRET|PIN)/, '비밀 값에 NEXT_PUBLIC_ 접두사(브라우저에 노출됨)'],
  [/(ACCESS_PIN|SESSION_SECRET|SERVICE_ROLE_KEY)\s*[:=]\s*['"][^'"\s]{4,}['"]/, '비밀 환경변수를 코드에 하드코딩'],
  [/gh[pousr]_[A-Za-z0-9]{30,}/, 'GitHub 토큰'],
];
const hits = rules.filter(([re]) => re.test(text)).map(([, msg]) => msg);
if (hits.length) {
  console.error(`[check-secrets] ${rel} 에서 비밀 정보로 보이는 내용 발견: ${hits.join(', ')}. 환경변수(process.env)로 옮기고 값은 .env.local에만 두세요.`);
  process.exit(2);
}
process.exit(0);
