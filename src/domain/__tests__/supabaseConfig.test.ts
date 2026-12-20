/// <reference types="node" />
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import { getSupabasePublicConfig, SUPABASE_PUBLIC_ENV_KEYS } from '../../lib/supabaseConfig';

const PROJECT_ROOT = resolve(__dirname, '../../..');

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry === 'dist' || entry === '.expo') continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

describe('Supabase 보안 분리 구조', () => {
  it('클라이언트는 URL과 ANON_KEY만 읽는다', () => {
    expect(SUPABASE_PUBLIC_ENV_KEYS).toEqual([
      'EXPO_PUBLIC_SUPABASE_URL',
      'EXPO_PUBLIC_SUPABASE_ANON_KEY',
    ]);
    const config = getSupabasePublicConfig({
      EXPO_PUBLIC_SUPABASE_URL: 'https://example.supabase.co',
      EXPO_PUBLIC_SUPABASE_ANON_KEY: 'anon-key',
    });
    expect(config).toEqual({
      url: 'https://example.supabase.co',
      anonKey: 'anon-key',
      configured: true,
    });
    expect(Object.keys(config).sort()).toEqual(['anonKey', 'configured', 'url']);
  });

  it('환경변수가 비어 있으면 configured=false (로컬 데모 상태로 동작)', () => {
    expect(getSupabasePublicConfig({})).toEqual({ url: '', anonKey: '', configured: false });
    expect(getSupabasePublicConfig({ EXPO_PUBLIC_SUPABASE_URL: '   ' }).configured).toBe(false);
  });

  it('앱 소스(src/ · App.tsx · index.ts)에는 서비스 키 이름이 들어가지 않는다', () => {
    const files = [join(PROJECT_ROOT, 'App.tsx'), join(PROJECT_ROOT, 'index.ts'), ...walk(join(PROJECT_ROOT, 'src'))]
      .filter((f) => /\.(ts|tsx)$/.test(f) && !f.includes('__tests__'));
    expect(files.length).toBeGreaterThan(5);
    for (const file of files) {
      // 주석을 제외한 실행 코드에 서비스 키 이름이 없어야 한다
      const code = readFileSync(file, 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\/\/.*$/gm, '');
      expect(code, file).not.toMatch(/SERVICE_ROLE_KEY/);
      expect(code, file).not.toMatch(/service_role/i);
    }
  });

  it('schema.sql 에 모든 테이블 RLS · service_role 분리 · 72시간/대화 AI 2명 규칙이 반영돼 있다', () => {
    const sql = readFileSync(join(PROJECT_ROOT, 'supabase/schema.sql'), 'utf8');
    for (const table of ['profiles', 'rooms', 'room_members', 'messages', 'artifacts', 'invites']) {
      expect(sql).toContain(`alter table public.${table} enable row level security;`);
      expect(sql).toContain(`create table if not exists public.${table}`);
    }
    expect(sql).toContain('room_created_at');
    expect(sql).toContain("interval '72 hours'");
    expect(sql).toContain("check (role in ('human', 'dialogue_ai', 'tool_ai', 'ai'))");
    expect(sql).toContain('ai_kind');
    expect(sql).toContain('DIALOGUE_AI_LIMIT');
    expect(sql).toContain('AI_LIMIT_REACHED');
    expect(sql).toContain('v_count >= 2');
    expect(sql).toContain("p_role text default 'human'");
    expect(sql).toContain('p_ai_kind text default null');
    expect(sql).toContain('2 as free_dialogue_ai_limit');
    expect(sql).toContain('count(*) >= 2 from public.room_members m');
    expect(sql).toContain('revoke all on all tables in schema public from anon;');
    expect(sql).toContain('token_hash');
    expect(sql).toContain('ROOM_READ_ONLY');
  });

  it('Edge Function(ai-proxy)은 service_role 키를 서버 환경변수에서만 읽는다', () => {
    const fn = readFileSync(join(PROJECT_ROOT, 'supabase/functions/ai-proxy/index.ts'), 'utf8');
    expect(fn).toContain("Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')");
    expect(fn).toContain('MAX_INPUT_TOKENS = 6000');
    expect(fn).toContain('MAX_OUTPUT_TOKENS = 1200');
    expect(fn).toContain('RECENT_MESSAGE_LIMIT = 15');
    expect(fn).toContain('TRIAL_EXPIRED');
    expect(fn).toContain('DIALOGUE_AI_LIMIT');
    expect(fn).toContain('FREE_DIALOGUE_AI_LIMIT = 2');
    expect(fn).toContain('INSUFFICIENT_CREDITS');
  });
});
