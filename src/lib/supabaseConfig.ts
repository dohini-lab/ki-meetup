/**
 * Supabase 클라이언트 설정
 *
 * 보안 원칙
 *  - 클라이언트에는 URL과 ANON_KEY만 둔다. (RLS가 모든 권한을 통제)
 *  - SUPABASE_SERVICE_ROLE_KEY / AI 제공자 키는 Supabase Edge Function(서버) 환경변수로만 존재한다.
 *    (supabase/functions/ai-proxy, supabase/functions/redeem-invite)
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

export function getSupabasePublicConfig(env?: PublicEnv): SupabasePublicConfig {
  const source: PublicEnv = env ?? {
    // Expo는 EXPO_PUBLIC_* 변수만 번들에 인라인한다. 서버 키 접두사는 여기서 사용하지 않는다.
    EXPO_PUBLIC_SUPABASE_URL: process.env.EXPO_PUBLIC_SUPABASE_URL,
    EXPO_PUBLIC_SUPABASE_ANON_KEY: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
  };
  const url = (source.EXPO_PUBLIC_SUPABASE_URL ?? '').trim();
  const anonKey = (source.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '').trim();
  return { url, anonKey, configured: url.length > 0 && anonKey.length > 0 };
}
