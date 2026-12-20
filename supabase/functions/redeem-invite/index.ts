// ============================================================================
// Ki-Meetup Edge Function: redeem-invite  (Deno · Supabase Edge Runtime)
//
// URL 하나로 입장:
//   · 사람:   GET/POST /r/{code}            → 로그인 후 human 멤버로 합류
//   · 외부 AI: POST /r/{code}?as=ai&token=  → 일회성 토큰 검증 후 dialogue_ai 멤버로 합류
//
// 토큰은 평문으로 저장하지 않는다. 여기서 SHA-256 해시를 만들어 invites.token_hash와 비교한다.
// 대화 AI 2명 한도(무료 방, 사람 1명 포함 총 3명)는 DB 트리거(enforce_dialogue_ai_limit)가 최종 방어한다.
// ============================================================================

import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json; charset=utf-8' },
  });
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

interface RedeemBody {
  code: string;
  kind?: 'human' | 'external_ai';
  token?: string;
  /** external_ai 합류 시 표시 이름/벤더 */
  displayName?: string;
  aiProvider?: string;
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json(405, { ok: false, code: 'METHOD_NOT_ALLOWED' });

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return json(500, { ok: false, code: 'SERVER_MISCONFIGURED' });
  }

  const authHeader = req.headers.get('Authorization') ?? '';
  const kind = (req.headers.get('x-invite-kind') as 'human' | 'external_ai' | null) ?? 'human';

  let body: RedeemBody;
  try {
    body = (await req.json()) as RedeemBody;
  } catch {
    return json(400, { ok: false, code: 'INVALID_JSON' });
  }
  if (!body?.code) return json(400, { ok: false, code: 'MISSING_CODE' });

  const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });

  const { data: invite, error: inviteError } = await admin
    .from('invites')
    .select('id, room_id, kind, token_hash, expires_at, max_uses, use_count, revoked_at')
    .eq('code', body.code)
    .eq('kind', kind)
    .maybeSingle();

  if (inviteError || !invite) return json(404, { ok: false, code: 'INVITE_NOT_FOUND' });
  if (invite.revoked_at) return json(410, { ok: false, code: 'INVITE_REVOKED' });
  if (new Date(invite.expires_at).getTime() <= Date.now()) {
    return json(410, { ok: false, code: 'INVITE_EXPIRED' });
  }
  if (Number(invite.use_count) >= Number(invite.max_uses)) {
    return json(410, { ok: false, code: 'INVITE_USED_UP' });
  }

  if (kind === 'external_ai') {
    const token = body.token ?? '';
    const tokenHash = await sha256Hex(token);
    if (!token || !invite.token_hash || tokenHash !== invite.token_hash) {
      return json(403, { ok: false, code: 'INVALID_INVITE_TOKEN' });
    }

    // 무료 방 대화 AI 한도 사전 확인 (트리거가 최종 방어)
    const { data: room } = await admin
      .from('rooms')
      .select('plan')
      .eq('id', invite.room_id)
      .maybeSingle();
    const { count } = await admin
      .from('room_members')
      .select('id', { count: 'exact', head: true })
      .eq('room_id', invite.room_id)
      .eq('role', 'dialogue_ai');
    if (room?.plan === 'free' && Number(count ?? 0) >= 2) {
      return json(402, { ok: false, code: 'DIALOGUE_AI_LIMIT', limit: 2 });
    }

    const { data: member, error: memberError } = await admin
      .from('room_members')
      .insert({
        room_id: invite.room_id,
        role: 'dialogue_ai',
        display_name: body.displayName ?? 'External AI',
        ai_provider: body.aiProvider ?? 'external',
        external: true,
      })
      .select('id, display_name, role')
      .single();
    if (memberError) {
      const limited = String(memberError.message ?? '').includes('DIALOGUE_AI_LIMIT');
      return json(limited ? 402 : 500, {
        ok: false,
        code: limited ? 'DIALOGUE_AI_LIMIT' : 'JOIN_FAILED',
      });
    }

    await admin
      .from('invites')
      .update({ use_count: Number(invite.use_count) + 1 })
      .eq('id', invite.id);

    return json(200, { ok: true, roomId: invite.room_id, member });
  }

  // human 초대: 반드시 로그인한 사용자여야 한다
  if (!authHeader.startsWith('Bearer ')) return json(401, { ok: false, code: 'AUTH_REQUIRED' });
  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  });
  const { data: userData, error: userError } = await userClient.auth.getUser();
  if (userError || !userData.user) return json(401, { ok: false, code: 'INVALID_TOKEN' });
  const userId = userData.user.id;

  const { data: profile } = await admin
    .from('profiles')
    .select('nickname')
    .eq('id', userId)
    .maybeSingle();

  const { error: joinError } = await admin.from('room_members').insert({
    room_id: invite.room_id,
    user_id: userId,
    role: 'human',
    display_name: profile?.nickname ?? 'guest',
  });
  if (joinError) return json(409, { ok: false, code: 'ALREADY_JOINED_OR_FAILED' });

  await admin
    .from('invites')
    .update({ use_count: Number(invite.use_count) + 1 })
    .eq('id', invite.id);

  return json(200, { ok: true, roomId: invite.room_id });
});
