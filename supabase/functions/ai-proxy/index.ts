// ============================================================================
// Ki-Meetup Edge Function: ai-proxy  (Deno · Supabase Edge Runtime)
//
// 이 함수만 service_role 키와 AI 제공자 키를 사용한다.
//  - 앱(클라이언트)은 anon key + 사용자 JWT만 보낸다.
//  - 절대 키 값을 응답/로그에 남기지 않는다.
//
// 처리 순서
//  1) Authorization: Bearer <user JWT> 검증 (anon 클라이언트로 auth.getUser)
//  2) 요청자 JWT로 방 멤버(human) 여부 확인 → RLS가 적용된 클라이언트로 조회
//  3) room_pricing_status RPC로 72시간 만료(읽기 전용) 확인 → 402 PAYMENT_REQUIRED
//  4) 대상 AI 멤버 확인
//       · dialogue_ai: 무료 방에서 대화 AI가 3명을 넘으면 402 (4명째부터 유료)
//       · tool_ai: 도구 AI는 인원 수에서 제외, 크레딧 잔액 확인(없으면 402 INSUFFICIENT_CREDITS)
//  5) 입력 컨텍스트 컷: 최근 15메시지 + 이전 요약(300토큰) → 입력 6,000토큰 / 출력 하드캡
//     · 답변 길이(replyLength): 일반형(normal) 1,200토큰 / 절약형(concise) 256토큰 + 길이 지시문 분기
//  6) AI 제공자 호출 (AI_PROVIDER_API_KEY: 서버 환경변수 전용)
//  7) service_role 클라이언트로 AI 메시지 기록 (RLS 우회, 단 messages 트리거가 읽기 전용 재검증)
// ============================================================================

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const MAX_INPUT_TOKENS = 6000;
const MAX_OUTPUT_TOKENS = 1200;
const MAX_OUTPUT_TOKENS_CONCISE = 256; // 절약형: 한 줄로 짧은 답변
const RECENT_MESSAGE_LIMIT = 15;
const FREE_DIALOGUE_AI_LIMIT = 3;

type ReplyLength = 'concise' | 'normal';

// 응답 길이 지시문 — 앱의 절약형 · 일반형 선택(body.replyLength)에 따라 시스템 프롬프트와 max_tokens를 분기한다
const REPLY_LENGTH_INSTRUCTIONS: Record<ReplyLength, string> = {
  concise:
    'Answer in one short sentence on a single line (about 30 words max). Skip preamble and extra explanation.',
  normal:
    'Answer in a normal conversational length (2-4 clear sentences). Be helpful without rambling.',
};

interface ProxyRequestBody {
  roomId: string;
  /** 응답을 생성할 AI room_members.id (dialogue_ai 또는 tool_ai) */
  memberId: string;
  prompt: string;
  locale?: 'ko' | 'en' | 'ja' | 'es';
  /** 답변 길이 선택: 절약형(concise) · 일반형(normal, 기본값) */
  replyLength?: ReplyLength;
}

function json(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json; charset=utf-8' },
  });
}

/** 대략적인 토큰 수 추정 (한국어/일본어는 글자당 ~1토큰, 라틴은 4글자당 ~1토큰) */
function estimateTokens(text: string): number {
  let tokens = 0;
  for (const ch of Array.from(text)) {
    tokens += ch.charCodeAt(0) > 0x2e80 ? 1 : 0.25;
  }
  return Math.ceil(tokens);
}

function truncateToTokens(text: string, maxTokens: number): string {
  if (estimateTokens(text) <= maxTokens) return text;
  let out = '';
  let tokens = 0;
  for (const ch of Array.from(text)) {
    const cost = ch.charCodeAt(0) > 0x2e80 ? 1 : 0.25;
    if (tokens + cost > maxTokens) break;
    out += ch;
    tokens += cost;
  }
  return out;
}

// 아주 단순한 메모리 레이트 리밋 (인스턴스별). 운영에서는 Redis/DB 카운터 권장.
const rateBuckets = new Map<string, { count: number; windowStart: number }>();
function allowRequest(userId: string, limitPerMinute = 30): boolean {
  const now = Date.now();
  const bucket = rateBuckets.get(userId);
  if (!bucket || now - bucket.windowStart > 60_000) {
    rateBuckets.set(userId, { count: 1, windowStart: now });
    return true;
  }
  if (bucket.count >= limitPerMinute) return false;
  bucket.count += 1;
  return true;
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json(405, { ok: false, code: 'METHOD_NOT_ALLOWED' });

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  // ↓ service_role 키는 이 서버 환경에서만 읽는다. 클라이언트로 절대 내려보내지 않는다.
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const aiProviderKey = Deno.env.get('AI_PROVIDER_API_KEY') ?? '';
  const aiProviderUrl = Deno.env.get('AI_PROVIDER_URL') ?? '';

  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return json(500, { ok: false, code: 'SERVER_MISCONFIGURED' });
  }

  const authHeader = req.headers.get('Authorization') ?? '';
  if (!authHeader.startsWith('Bearer ')) {
    return json(401, { ok: false, code: 'AUTH_REQUIRED' });
  }

  // 1) 사용자 JWT 검증 — anon 키 + 사용자 토큰
  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  });
  const { data: userData, error: userError } = await userClient.auth.getUser();
  if (userError || !userData.user) {
    return json(401, { ok: false, code: 'INVALID_TOKEN' });
  }
  const userId = userData.user.id;

  if (!allowRequest(userId)) {
    return json(429, { ok: false, code: 'RATE_LIMITED' });
  }

  let body: ProxyRequestBody;
  try {
    body = (await req.json()) as ProxyRequestBody;
  } catch {
    return json(400, { ok: false, code: 'INVALID_JSON' });
  }
  if (!body?.roomId || !body?.memberId || typeof body.prompt !== 'string' || body.prompt.trim().length === 0) {
    return json(400, { ok: false, code: 'MISSING_FIELDS' });
  }

  // 2) 요청자가 이 방의 human 멤버인지 (RLS 적용 클라이언트로 확인)
  const { data: membership, error: membershipError } = await userClient
    .from('room_members')
    .select('id')
    .eq('room_id', body.roomId)
    .eq('user_id', userId)
    .eq('role', 'human')
    .maybeSingle();
  if (membershipError || !membership) {
    return json(403, { ok: false, code: 'NOT_ROOM_MEMBER' });
  }

  // 3) 72시간 무료 체험 상태
  const { data: pricingRows, error: pricingError } = await userClient.rpc('room_pricing_status', {
    p_room_id: body.roomId,
  });
  const pricing = Array.isArray(pricingRows) ? pricingRows[0] : pricingRows;
  if (pricingError || !pricing) {
    return json(403, { ok: false, code: 'PRICING_UNAVAILABLE' });
  }
  if (pricing.read_only || pricing.expired && pricing.room_plan === 'free') {
    return json(402, { ok: false, code: 'TRIAL_EXPIRED', detail: 'read_only' });
  }

  // 4) 대상 AI 멤버 확인 + 정책 검사
  const { data: target, error: targetError } = await userClient
    .from('room_members')
    .select('id, role, display_name, credits_per_run')
    .eq('room_id', body.roomId)
    .eq('id', body.memberId)
    .maybeSingle();
  if (targetError || !target || (target.role !== 'dialogue_ai' && target.role !== 'tool_ai')) {
    return json(404, { ok: false, code: 'AI_MEMBER_NOT_FOUND' });
  }

  if (target.role === 'dialogue_ai' && pricing.room_plan === 'free' && Number(pricing.dialogue_ai_count) > FREE_DIALOGUE_AI_LIMIT) {
    return json(402, { ok: false, code: 'DIALOGUE_AI_LIMIT', limit: FREE_DIALOGUE_AI_LIMIT });
  }

  // service_role 클라이언트는 서버 내부 처리 전용 (RLS 우회)
  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false },
  });

  if (target.role === 'tool_ai') {
    // 도구 AI는 대화 인원에 포함되지 않지만, 실행 시 크레딧은 별도 차감한다.
    const cost = Number(target.credits_per_run ?? 0);
    const { data: wallet } = await admin
      .from('credit_wallets')
      .select('credits')
      .eq('user_id', userId)
      .maybeSingle();
    const balance = Number(wallet?.credits ?? 0);
    if (balance < cost) {
      return json(402, { ok: false, code: 'INSUFFICIENT_CREDITS', required: cost, balance });
    }
  }

  // 5) 입력 컨텍스트 컷: 최근 15메시지 + 이전 대화 요약(300토큰)
  const { data: recentMessages } = await userClient
    .from('messages')
    .select('member_id, sender_kind, body, original_lang, created_at')
    .eq('room_id', body.roomId)
    .order('created_at', { ascending: false })
    .limit(RECENT_MESSAGE_LIMIT);

  const contextLines = (recentMessages ?? [])
    .slice()
    .reverse()
    .map((m: { sender_kind: string; body: string }) => `[${m.sender_kind}] ${m.body}`)
    .join('\n');
  const replyLength: ReplyLength = body.replyLength === 'concise' ? 'concise' : 'normal';
  const maxOutputTokens = replyLength === 'concise' ? MAX_OUTPUT_TOKENS_CONCISE : MAX_OUTPUT_TOKENS;

  const systemPrompt = truncateToTokens(
    [
      'You are an AI participant in a Ki-Meetup room. Reply in the requested language.',
      `Answer length (${replyLength}): ${REPLY_LENGTH_INSTRUCTIONS[replyLength]}`,
      `Room language: ${body.locale ?? 'auto'}`,
      '--- recent conversation ---',
      contextLines,
      '--- user prompt ---',
      body.prompt,
    ].join('\n'),
    MAX_INPUT_TOKENS - 200,
  );

  if (!aiProviderKey || !aiProviderUrl) {
    // 초기비용 0원 원칙: AI 제공자 키가 아직 없으면 결제성 호출을 하지 않고 명확히 알린다.
    return json(503, { ok: false, code: 'AI_NOT_CONFIGURED' });
  }

  // 6) AI 제공자 호출 (키는 서버 → 제공자로만 전송)
  let aiText = '';
  try {
    const aiRes = await fetch(aiProviderUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${aiProviderKey}`,
      },
      body: JSON.stringify({
        model: Deno.env.get('AI_MODEL') ?? 'default',
        max_output_tokens: maxOutputTokens,
        input: systemPrompt,
      }),
    });
    if (!aiRes.ok) {
      return json(502, { ok: false, code: 'AI_PROVIDER_ERROR', status: aiRes.status });
    }
    const aiJson = (await aiRes.json()) as Record<string, unknown>;
    aiText = typeof aiJson.output_text === 'string' ? aiJson.output_text : JSON.stringify(aiJson.output_text ?? '');
  } catch {
    return json(502, { ok: false, code: 'AI_PROVIDER_UNREACHABLE' });
  }
  aiText = truncateToTokens(aiText, maxOutputTokens);

  // 7) AI 메시지 기록 (service_role) + 도구 AI 크레딧 차감
  const { data: inserted, error: insertError } = await admin
    .from('messages')
    .insert({
      room_id: body.roomId,
      member_id: body.memberId,
      sender_kind: target.role,
      body: aiText,
      original_lang: body.locale ?? 'ko',
    })
    .select('id, created_at')
    .single();
  if (insertError) {
    const readOnly = String(insertError.message ?? '').includes('ROOM_READ_ONLY');
    return json(readOnly ? 402 : 500, {
      ok: false,
      code: readOnly ? 'TRIAL_EXPIRED' : 'INSERT_FAILED',
    });
  }

  if (target.role === 'tool_ai') {
    const cost = Number(target.credits_per_run ?? 0);
    await admin.rpc('spend_credits', { p_user_id: userId, p_credits: cost });
  }

  return json(200, {
    ok: true,
    messageId: inserted.id,
    memberId: body.memberId,
    text: aiText,
    replyLength,
    createdAt: inserted.created_at,
  });
});
