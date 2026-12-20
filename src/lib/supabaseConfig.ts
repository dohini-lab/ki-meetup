/**
 * Supabase 클라이언트 설정
 *
 * 보안 원칙
 *  - 클라이언트에는 URL과 ANON_KEY만 둔다. (RLS가 모든 권한을 통제)
 *  - 서버 전용 키와 AI 제공자 키는 Supabase Edge Function(서버) 환경변수로만 존재한다.
 *    (supabase/functions/ai-proxy, supabase/functions/redeem-invite)
 *
 * 기본값(공개 프로젝트)
 *  - 빌드 환경변수(EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_ANON_KEY)가 없으면
 *    아래 공개 기본값으로 연결한다. ANON_KEY는 공개(publishable) 키이며 RLS로만 통제된다.
 *  - 네트워크가 없거나 연결에 실패하면 앱은 기존 로컬 데모 상태로 안전하게 동작한다.
 */

export interface SupabasePublicConfig {
  url: string;
  anonKey: string;
  configured: boolean;
}

export const SUPABASE_PUBLIC_ENV_KEYS = [
  'EXPO_PUBLIC_SUPABASE_URL',
  'EXPO_PUBLIC_SUPABASE_ANON_KEY',
] as const;

export type PublicEnv = Partial<Record<(typeof SUPABASE_PUBLIC_ENV_KEYS)[number], string | undefined>>;

/** 공개 프로젝트 URL (공유 라이브 방 기본값) */
export const DEFAULT_SUPABASE_URL = 'https://gjpkdhskhryvtmkncchc.supabase.co';

/** 공개 anon(publishable) 키 — 클라이언트 번들에 포함되어도 되는 공개 키. 모든 접근은 RLS가 통제한다. */
export const DEFAULT_SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImdqcGtkaHNraHJ5dnRta25jY2hjIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc3NDQxMjEsImV4cCI6MjExMzMyMDEyMX0.EOKjF70EkP8KPrwp-Lk2wa92dGe1INQ7bs4XE1BsRHs';

/** URL에 ?room= 파라미터가 없을 때 들어가는 공유 기본 라이브 방 코드 */
export const DEFAULT_LIVE_ROOM_CODE = 'kiwi-live';

export function getSupabasePublicConfig(env?: PublicEnv): SupabasePublicConfig {
  // env를 명시적으로 넘기면(단위 테스트 등) 그 값만 사용한다.
  if (env) {
    const url = (env.EXPO_PUBLIC_SUPABASE_URL ?? '').trim();
    const anonKey = (env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '').trim();
    return { url, anonKey, configured: url.length > 0 && anonKey.length > 0 };
  }
  // Expo는 EXPO_PUBLIC_* 변수만 번들에 인라인한다. 서버 키 접두사는 여기서 사용하지 않는다.
  const url = (process.env.EXPO_PUBLIC_SUPABASE_URL ?? '').trim() || DEFAULT_SUPABASE_URL;
  const anonKey = (process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '').trim() || DEFAULT_SUPABASE_ANON_KEY;
  return { url, anonKey, configured: url.length > 0 && anonKey.length > 0 };
}

function parseSearch(search: string | undefined): URLSearchParams {
  const raw = (search ?? '').trim();
  const query = raw.startsWith('?') ? raw.slice(1) : raw;
  return new URLSearchParams(query);
}

/**
 * URL 쿼리(?room=<code>)에서 공유 라이브 방 코드를 읽는다.
 * 값이 없거나 형식이 맞지 않으면 기본 라이브 방(DEFAULT_LIVE_ROOM_CODE)으로 들어간다.
 */
export function resolveLiveRoomCode(search: string | undefined): string {
  const raw = (parseSearch(search).get('room') ?? '').trim().toLowerCase();
  const cleaned = raw.replace(/[^a-z0-9-]/g, '').replace(/^-+|-+$/g, '').slice(0, 40);
  return cleaned.length >= 2 ? cleaned : DEFAULT_LIVE_ROOM_CODE;
}

/** ?demo=1 이면 Supabase에 연결하지 않고 기존 로컬 데모 상태로 동작한다. */
export function isDemoModeRequested(search: string | undefined): boolean {
  return parseSearch(search).get('demo') === '1';
}
