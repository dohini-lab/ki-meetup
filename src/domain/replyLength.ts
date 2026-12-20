/**
 * 답변 길이 선택 (절약형 / 일반형)
 *  - 절약형(concise): 한 줄로 짧게 → max_output_tokens 256
 *  - 일반형(normal): 보통 길이 → max_output_tokens 1200 (기존 하드캡)
 *  - Supabase ai-proxy 의 응답 길이 지시문·max_tokens 분기와 동일한 규칙을 공유한다
 *  - 외부 AI 호출 없이 로컬 데모에서도 같은 길이 설정으로 응답을 생성한다
 */

import type { Locale, ReplyLength } from './types';

export const REPLY_LENGTHS: readonly ReplyLength[] = ['concise', 'normal'];
export const DEFAULT_REPLY_LENGTH: ReplyLength = 'normal';

/** ai-proxy max_output_tokens 분기값 */
export const REPLY_MAX_OUTPUT_TOKENS: Record<ReplyLength, number> = {
  concise: 256,
  normal: 1200,
};

/** ai-proxy 시스템 프롬프트에 들어가는 응답 길이 지시문 */
export const REPLY_LENGTH_INSTRUCTIONS: Record<ReplyLength, string> = {
  concise:
    'Answer in one short sentence on a single line (about 30 words max). Skip preamble and extra explanation.',
  normal:
    'Answer in a normal conversational length (2-4 clear sentences). Be helpful without rambling.',
};

export function isReplyLength(value: unknown): value is ReplyLength {
  return value === 'concise' || value === 'normal';
}

export function normalizeReplyLength(value: unknown): ReplyLength {
  return isReplyLength(value) ? value : DEFAULT_REPLY_LENGTH;
}

export function getReplyMaxOutputTokens(length: ReplyLength): number {
  return REPLY_MAX_OUTPUT_TOKENS[normalizeReplyLength(length)];
}

export function getReplyLengthInstruction(length: ReplyLength): string {
  return REPLY_LENGTH_INSTRUCTIONS[normalizeReplyLength(length)];
}

/** 로컬 데모 응답 템플릿 — 4개 언어 × 2가지 길이 × 3개 변형 */
const DEMO_REPLY_TEMPLATES: Record<Locale, Record<ReplyLength, readonly string[]>> = {
  ko: {
    concise: [
      "좋아요, '{excerpt}' 바로 진행할게요.",
      "확인했어요. '{excerpt}' 핵심만 짚어 드릴게요: 간단하게 바로 실행!",
      "오케이! '{excerpt}' 이대로 한 줄로 정리하면 됩니다.",
    ],
    normal: [
      "좋아요, '{excerpt}' 주제로 바로 시작해 볼게요. 먼저 필요한 부분을 정리하고, 다음 단계에서 결과물을 함께 다듬어요.",
      "확인했어요! '{excerpt}'에 맞춰 초안을 잡아 봤어요. 지금 만들어진 미니 앱에 이 내용을 반영하면 금방 실행 가능한 결과가 나옵니다.",
      "좋은 방향이에요. '{excerpt}'를 기준으로 화면 구성과 문구를 하나씩 맞춰 볼게요. 필요한 변경이 있으면 바로 말해 주세요.",
    ],
  },
  en: {
    concise: [
      "Got it, '{excerpt}' — I'll take care of it right away.",
      "Sure! For '{excerpt}', the short take: keep it simple and run it now.",
      "Okay, '{excerpt}' can be wrapped up in one line like this.",
    ],
    normal: [
      "Great, let's start with '{excerpt}'. I'll organize what we need first, then we can polish the result together in the next step.",
      "Got it! I drafted something for '{excerpt}'. Adding it to the mini app we already have will give us something runnable right away.",
      "Nice direction. Based on '{excerpt}', I'll tune the layout and copy one piece at a time. Tell me if you want any changes.",
    ],
  },
  ja: {
    concise: [
      "了解です。「{excerpt}」はすぐ進めます。",
      "確認しました。「{excerpt}」の要点だけ一言で：シンプルにすぐ実行！",
      "オッケー！「{excerpt}」はこの一行で整理できます。",
    ],
    normal: [
      "いいですね、「{excerpt}」で早速始めましょう。まず必要な部分を整理して、次のステップで成果物を一緒に仕上げます。",
      "確認しました！「{excerpt}」に合わせて下書きを作りました。いまのミニアプリに反映すればすぐ実行できる結果になります。",
      "いい方向です。「{excerpt}」をもとに画面構成と文言を一つずつ合わせていきます。変更したい点があればすぐ教えてください。",
    ],
  },
  es: {
    concise: [
      "¡Listo! Con '{excerpt}' lo resolvemos en una línea.",
      "Entendido: para '{excerpt}', lo esencial es simple y directo.",
      "¡Vale! '{excerpt}' queda resumido en una sola línea.",
    ],
    normal: [
      "¡Genial! Empecemos con '{excerpt}'. Primero organizo lo necesario y en el siguiente paso pulimos el resultado juntos.",
      "¡Confirmado! Preparé un borrador para '{excerpt}'. Si lo sumamos a la mini app actual, tendremos algo ejecutable enseguida.",
      "Buena dirección. Según '{excerpt}', iré ajustando la pantalla y los textos uno por uno. Avísame si quieres algún cambio.",
    ],
  },
};

/** 응답에 인용할 사용자 프롬프트 발췌 (공백 정리 + 최대 글자 수) */
export function makeDemoReplyExcerpt(prompt: string, maxChars = 24): string {
  const flat = prompt.replace(/\s+/g, ' ').trim();
  if (flat.length <= maxChars) return flat;
  return `${flat.slice(0, maxChars)}…`;
}

export interface DemoReplyInput {
  prompt: string;
  locale: Locale;
  length: ReplyLength;
  /** 같은 발화에 여러 AI가 답할 때 변형을 고르는 순번 (0부터) */
  turn?: number;
}

/** 로컬 데모 응답 생성 — 같은 입력에는 항상 같은 문장 (외부 호출 없음) */
export function generateDemoReply({ prompt, locale, length, turn = 0 }: DemoReplyInput): string {
  const templates = DEMO_REPLY_TEMPLATES[locale] ?? DEMO_REPLY_TEMPLATES.en;
  const normalizedLength = normalizeReplyLength(length);
  const variants = templates[normalizedLength];
  const template = variants[Math.abs(turn) % variants.length]!;
  const excerpt = makeDemoReplyExcerpt(prompt);
  // replacement 함수를 써서 발췌 안의 "$&" 같은 치환 패턴이 해석되지 않게 한다
  return template.replace('{excerpt}', () => excerpt);
}
