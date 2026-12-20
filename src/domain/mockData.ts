/**
 * 로컬 데모 상태 (Supabase 없이도 모든 화면·상태가 동작)
 *  - 방 개설 시각(room_created_at)은 "지금부터 51시간 전" → 남은 시간 21시간(24시간 배너 데모)
 *  - 대화 AI 3명(무료 한도 꽉 참) + 도구 AI 2명(인원 제외 · 크레딧 표기)
 *  - 메시지는 ko/en/ja/es가 섞여 있어 실시간 번역 토글을 바로 확인할 수 있다
 */

import type { Artifact, BackgroundSettings, Locale, Member, Message, Room } from './types';
import type { TranslationKey } from '../i18n/locales';
import { DEFAULT_REPLY_LENGTH } from './replyLength';

export const DEMO_ROOM_ID = 'room_demo_kiwi';
export const ME_ID = 'u_kiwi';

/** 김키위가 키래 AI에게서 받은 손세정 타이머 미니 앱 (샌드박스 실행용) */
export const HANDWASH_TIMER_HTML = [
  '<!doctype html>',
  '<html lang="ko">',
  '<head>',
  '<meta charset="utf-8" />',
  '<meta name="viewport" content="width=device-width, initial-scale=1" />',
  '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; script-src \'unsafe-inline\'; img-src data:" />',
  '<title>20초 손세정 타이머</title>',
  '<style>',
  '  * { box-sizing: border-box; }',
  '  html, body { margin: 0; height: 100%; }',
  '  body { font-family: system-ui, -apple-system, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif;',
  '    background: radial-gradient(circle at 20% 10%, #e7f7f1, #d6efe6 45%, #f7fbf8); color: #123f3a;',
  '    display: flex; align-items: center; justify-content: center; padding: 18px; }',
  '  main { width: 100%; max-width: 360px; background: rgba(255,255,255,.86); border: 1px solid #bfe3d7;',
  '    border-radius: 22px; padding: 20px 18px 18px; text-align: center; box-shadow: 0 8px 24px rgba(18,63,58,.12); }',
  '  .eyebrow { margin: 0 0 4px; font-size: 11px; letter-spacing: .08em; color: #2f8f83; font-weight: 700; }',
  '  h1 { margin: 0 0 14px; font-size: 20px; }',
  '  .ring { width: 150px; height: 150px; margin: 0 auto 14px; border-radius: 50%;',
  '    display: flex; align-items: baseline; justify-content: center; padding-top: 46px;',
  '    background: conic-gradient(#1e8a7c var(--deg, 0deg), #d9efe7 0deg); position: relative; }',
  '  .ring::before { content: ""; position: absolute; inset: 10px; background: #fff; border-radius: 50%; }',
  '  .ring span { position: relative; font-size: 46px; font-weight: 800; line-height: 1; }',
  '  .ring small { position: relative; font-size: 14px; margin-left: 2px; color: #4d7f77; }',
  '  .row { display: flex; gap: 8px; justify-content: center; margin-bottom: 10px; }',
  '  button { border: 0; border-radius: 14px; padding: 11px 20px; font-size: 15px; font-weight: 700; cursor: pointer; }',
  '  #start { background: #1e8a7c; color: #fff; min-width: 120px; }',
  '  #start:disabled { background: #9ccbc2; cursor: default; }',
  '  .ghost { background: #eef7f4; color: #1e6f66; }',
  '  #status { margin: 2px 0 0; font-size: 12px; color: #587b74; min-height: 18px; }',
  '</style>',
  '</head>',
  '<body>',
  '<main>',
  '  <p class="eyebrow">KI-MEETUP SANDBOX · MINI APP</p>',
  '  <h1>20초 손세정 타이머</h1>',
  '  <div class="ring" id="ring"><span id="count">20</span><small>초</small></div>',
  '  <div class="row">',
  '    <button id="start" type="button">시작</button>',
  '    <button id="reset" class="ghost" type="button">초기화</button>',
  '  </div>',
  '  <p id="status">버튼을 누르면 20초 카운트다운이 시작돼요.</p>',
  '</main>',
  '<script>',
  '  (function () {',
  '    var total = 20;',
  '    var remaining = total;',
  '    var timer = null;',
  '    var countEl = document.getElementById("count");',
  '    var ringEl = document.getElementById("ring");',
  '    var startEl = document.getElementById("start");',
  '    var resetEl = document.getElementById("reset");',
  '    var statusEl = document.getElementById("status");',
  '    function post(type, payload) {',
  '      try { parent.postMessage({ source: "ki-meetup-sandbox", type: type, payload: payload || {} }, "*"); } catch (e) {}',
  '    }',
  '    function render() {',
  '      countEl.textContent = String(remaining);',
  '      var progress = (total - remaining) / total;',
  '      ringEl.style.setProperty("--deg", String(Math.round(progress * 360)) + "deg");',
  '    }',
  '    function stop(message) {',
  '      if (timer) { clearInterval(timer); timer = null; }',
  '      startEl.disabled = false;',
  '      startEl.textContent = remaining === total ? "시작" : "다시 시작";',
  '      statusEl.textContent = message;',
  '    }',
  '    function tick() {',
  '      remaining = Math.max(0, remaining - 1);',
  '      render();',
  '      if (remaining === 0) {',
  '        stop("완료! 깨끗하게 씻었어요.");',
  '        post("saveResult", { timer: total, finishedAt: new Date().toISOString() });',
  '      }',
  '    }',
  '    startEl.addEventListener("click", function () {',
  '      if (timer) return;',
  '      if (remaining === 0) remaining = total;',
  '      startEl.disabled = true;',
  '      startEl.textContent = "진행 중";',
  '      statusEl.textContent = "손을 비누로 거품 내며 20초 세는 중…";',
  '      timer = setInterval(tick, 1000);',
  '    });',
  '    resetEl.addEventListener("click", function () {',
  '      remaining = total;',
  '      render();',
  '      stop("다시 20초 준비됐어요.");',
  '    });',
  '    window.addEventListener("message", function (event) {',
  '      if (event.data && event.data.type === "ping") post("ready", { title: "20초 손세정 타이머" });',
  '    });',
  '    if (window.ResizeObserver) {',
  '      new ResizeObserver(function () { post("resize", { height: document.documentElement.scrollHeight }); }).observe(document.body);',
  '    }',
  '    render();',
  '    post("ready", { title: "20초 손세정 타이머" });',
  '  })();',
  '</script>',
  '</body>',
  '</html>',
].join('\n');

export const DEFAULT_BACKGROUND: BackgroundSettings = {
  source: 'default',
  brightness: 1,
  overlay: 0,
  fontId: 'noto',
};

export interface DemoState {
  room: Room;
  members: Member[];
  messages: Message[];
  artifacts: Record<string, Artifact>;
}

/** 방 개설 시각 기본값: 지금부터 51시간 전 → 남은 무료 시간 21시간 */
export const DEFAULT_ROOM_AGE_MS = 51 * 3600 * 1000;

export function createDemoState(nowMs: number = Date.now(), roomAgeMs: number = DEFAULT_ROOM_AGE_MS): DemoState {
  const now = nowMs;
  const ago = (minutes: number) => new Date(now - minutes * 60000).toISOString();

  const members: Member[] = [
    {
      id: ME_ID,
      kind: 'human',
      name: '김키위',
      avatar: '🥝',
      color: '#2F8F83',
      bio: '주말엔 합방이지 🥝',
      emotion: 'happy',
      isOwner: true,
      language: 'ko',
    },
    {
      id: 'u_minji',
      kind: 'human',
      name: '민지',
      avatar: '🌿',
      color: '#5D9C6B',
      bio: '색과 폰트 담당',
      emotion: 'laugh',
      language: 'es',
    },
    {
      id: 'ai_pickle',
      kind: 'dialogue_ai',
      name: '피클',
      avatar: '🥬',
      color: '#3DBE9C',
      bio: '키위오빠를 돕는 피클',
      emotion: 'thinking',
      language: 'ja',
    },
    {
      id: 'ai_muse',
      kind: 'dialogue_ai',
      name: '뮤즈',
      avatar: '🎵',
      color: '#7C6FD6',
      bio: '문구와 아이디어 담당',
      emotion: 'happy',
      language: 'en',
    },
    {
      id: 'ai_kirae',
      kind: 'dialogue_ai',
      name: '키래',
      avatar: '🐰',
      color: '#E0895A',
      bio: '미니 앱을 만들어요',
      emotion: 'fire',
      language: 'ko',
    },
    {
      id: 'tool_kling',
      kind: 'tool_ai',
      name: '클링',
      avatar: '🎬',
      color: '#C4457E',
      bio: '영상 생성 도구 AI',
      language: 'en',
      creditsPerRun: 5,
    },
    {
      id: 'tool_higgsfield',
      kind: 'tool_ai',
      name: '힉스필드',
      avatar: '📸',
      color: '#B9852B',
      bio: '이미지·영상 생성 도구 AI',
      language: 'en',
      creditsPerRun: 3,
    },
  ];

  const messages: Message[] = [
    {
      id: 'msg_1',
      roomId: DEMO_ROOM_ID,
      memberId: ME_ID,
      body: "다들 안녕! 오늘 합방 주제는 '주말에 바로 쓸 수 있는 미니 앱 만들기'야.",
      originalLang: 'ko',
      translations: {
        en: "Hi everyone! Today's room topic: building a mini app you can actually use this weekend.",
        ja: 'みんなこんにちは！今日の合房テーマは「週末にすぐ使えるミニアプリ作り」です。',
        es: '¡Hola a todos! El tema de hoy: crear una mini app que puedas usar este mismo fin de semana.',
      },
      emotion: 'happy',
      createdAt: ago(58),
    },
    {
      id: 'msg_2',
      roomId: DEMO_ROOM_ID,
      memberId: 'ai_muse',
      body: 'Great! I brought a tiny headline generator idea for weekend brunch cafes.',
      originalLang: 'en',
      translations: {
        ko: '좋아! 주말 브런치 카페용 한 줄 문구 생성기 아이디어를 가져왔어.',
        ja: 'いいね！週末ブランチカフェ向けのキャッチコピー生成アイデアを持ってきました。',
        es: '¡Genial! Traje una idea de generador de titulares para cafeterías de brunch de fin de semana.',
      },
      emotion: 'happy',
      createdAt: ago(54),
    },
    {
      id: 'msg_3',
      roomId: DEMO_ROOM_ID,
      memberId: 'ai_pickle',
      body: '私は日本語の自己紹介カードを提案します。文字数チェックも付けられます。',
      originalLang: 'ja',
      translations: {
        ko: '저는 일본어 자기소개 카드를 제안해요. 글자 수 체크도 붙일 수 있어요.',
        en: 'I suggest a Japanese self-introduction card. We can add a character counter too.',
        es: 'Propongo una tarjeta de presentación en japonés. También podemos añadir un contador de caracteres.',
      },
      emotion: 'thinking',
      createdAt: ago(47),
    },
    {
      id: 'msg_4',
      roomId: DEMO_ROOM_ID,
      memberId: 'u_minji',
      body: '¡Me encanta! Yo puedo poner los colores y las fuentes.',
      originalLang: 'es',
      translations: {
        ko: '너무 좋아! 난 색이랑 폰트 맡을게.',
        en: 'I love it! I can take care of the colors and fonts.',
        ja: '最高！色とフォントは私が担当します。',
      },
      emotion: 'laugh',
      createdAt: ago(40),
    },
    {
      id: 'msg_5',
      roomId: DEMO_ROOM_ID,
      memberId: 'ai_kirae',
      body: '@피클 @뮤즈 좋아, 손세정 타이머 미니 앱을 HTML 하나로 만들어봤어. 버튼을 누르면 20초 카운트다운이 돌아가.',
      originalLang: 'ko',
      translations: {
        en: '@Pickle @Muse Nice, I built a handwash timer mini app as a single HTML file. Tap the button and a 20-second countdown starts.',
        ja: '@Pickle @Muse いいね、手洗いタイマーのミニアプリをHTML1枚で作ってみたよ。ボタンを押すと20秒のカウントダウンが始まります。',
        es: '@Pickle @Muse Genial, hice una mini app de temporizador de lavado de manos en un solo HTML. Pulsa el botón y empieza la cuenta atrás de 20 segundos.',
      },
      emotion: 'fire',
      mentionedIds: ['ai_pickle', 'ai_muse'],
      artifactId: 'art_wash_timer',
      createdAt: ago(12),
    },
  ];

  const artifacts: Record<string, Artifact> = {
    art_wash_timer: {
      id: 'art_wash_timer',
      roomId: DEMO_ROOM_ID,
      messageId: 'msg_5',
      createdByMemberId: 'ai_kirae',
      title: '20초 손세정 타이머',
      kind: 'html',
      code: HANDWASH_TIMER_HTML,
      runCount: 0,
      saved: false,
      createdAt: ago(12),
    },
  };

  const room: Room = {
    id: DEMO_ROOM_ID,
    title: '주말 미니앱 합방',
    ownerId: ME_ID,
    room_created_at: new Date(now - roomAgeMs).toISOString(),
    inviteCode: 'KIWI-7X2K',
    aiInviteToken: 'ai_inv_9f3c2a71e8d4',
    aiInviteTokenRevoked: false,
    aiInviteTokenUses: 0,
    language: 'auto',
    translateEnabled: false,
    replyLength: DEFAULT_REPLY_LENGTH,
    background: { ...DEFAULT_BACKGROUND },
  };

  return { room, members, messages, artifacts };
}

// ---------------------------------------------------------------------------
// 참여자 추가 프리셋 (로컬 데모용)
// ---------------------------------------------------------------------------

export interface MemberPreset {
  id: string;
  kind: 'dialogue_ai' | 'tool_ai';
  /** 방 안에 표시될 이름 (고유명사) */
  name: string;
  /** 선택 UI에 함께 보여 줄 현지화 라벨 (도구 AI 크레딧 안내 등) */
  labelKey?: TranslationKey;
  avatar: string;
  color: string;
  bio: string;
  language: Locale;
  creditsPerRun?: number;
  external?: boolean;
}

export const DIALOGUE_AI_PRESETS: readonly MemberPreset[] = [
  {
    id: 'ai_external_luna',
    kind: 'dialogue_ai',
    name: '루나',
    avatar: '🌙',
    color: '#8B6FD6',
    bio: '외부 AI · URL 초대',
    language: 'en',
    external: true,
  },
  {
    id: 'ai_external_coco',
    kind: 'dialogue_ai',
    name: '코코',
    avatar: '🥥',
    color: '#C98A4B',
    bio: '외부 AI · URL 초대',
    language: 'ja',
    external: true,
  },
  {
    id: 'ai_external_momo',
    kind: 'dialogue_ai',
    name: '모모',
    avatar: '🐣',
    color: '#E5A93C',
    bio: '외부 AI · URL 초대',
    language: 'es',
    external: true,
  },
];

export const TOOL_AI_PRESETS: readonly MemberPreset[] = [
  {
    id: 'tool_kling',
    kind: 'tool_ai',
    name: '클링',
    labelKey: 'candidateKling',
    avatar: '🎬',
    color: '#C4457E',
    bio: '영상 생성 도구 AI',
    language: 'en',
    creditsPerRun: 5,
  },
  {
    id: 'tool_higgsfield',
    kind: 'tool_ai',
    name: '힉스필드',
    labelKey: 'candidateHiggsfield',
    avatar: '📸',
    color: '#B9852B',
    bio: '이미지·영상 생성 도구 AI',
    language: 'en',
    creditsPerRun: 3,
  },
];

/** 아바타 편집 프리셋 (프로필 편집) */
export const AVATAR_PRESETS: readonly { emoji: string; color: string }[] = [
  { emoji: '🥝', color: '#2F8F83' },
  { emoji: '🥬', color: '#3DBE9C' },
  { emoji: '🐰', color: '#E0895A' },
  { emoji: '🎵', color: '#7C6FD6' },
  { emoji: '🌿', color: '#5D9C6B' },
  { emoji: '🌟', color: '#E9A826' },
  { emoji: '🐥', color: '#D9B23C' },
  { emoji: '🪄', color: '#C4457E' },
];
