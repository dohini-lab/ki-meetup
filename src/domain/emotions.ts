import type { EmotionId } from './types';

export interface Emotion {
  id: EmotionId;
  /** 말풍선 옆 미니 배지에 쓰는 이모지 */
  emoji: string;
  /** 아바타에 덧씌우는 표정 이모지 */
  face: string;
  color: string;
}

/** 입력창 위 6종 원탭 감정 칩 */
export const EMOTIONS: readonly Emotion[] = [
  { id: 'happy', emoji: '😄', face: '😆', color: '#E9A826' },
  { id: 'thinking', emoji: '🤔', face: '🤔', color: '#6F84D6' },
  { id: 'fire', emoji: '🔥', face: '🔥', color: '#E05A4F' },
  { id: 'laugh', emoji: '😂', face: '😹', color: '#2FA68F' },
  { id: 'touched', emoji: '🥹', face: '🥹', color: '#D27FB0' },
  { id: 'sleepy', emoji: '😴', face: '😴', color: '#6C93B4' },
];

export const EMOTION_IDS: readonly EmotionId[] = EMOTIONS.map((e) => e.id);

export function getEmotion(id: EmotionId | undefined): Emotion | undefined {
  if (!id) return undefined;
  return EMOTIONS.find((e) => e.id === id);
}

export function isEmotionId(value: string): value is EmotionId {
  return EMOTION_IDS.includes(value as EmotionId);
}
