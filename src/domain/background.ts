/**
 * 합방 배경화면 규칙 (BackgroundSettings — rooms.background jsonb)
 *
 *  - 배경 사진은 DB(rooms.background.customUri)에 저장할 수 있는 작은 data URL(약 150KB 이하)로
 *    줄여서 보관한다. 아바타(avatar.ts)와 같은 원칙: 200,000자 상한(디코딩 약 150KB) +
 *    `data:image/(png|jpeg|webp);base64,…` 또는 `https?://…` URL만 허용.
 *  - 폰트(fontId)·배경(source·customUri·brightness·overlay)은 호스트가 방 설정으로 저장하고
 *    새로고침·다른 참여자에게도 DB(Realtime)로 동기화한다.
 *  - 글씨 크기(fontSize)는 기기별 읽기 설정이라 DB에 저장하지 않고 localStorage 로만 유지한다.
 */

import { FONT_IDS, isFontSizeOption, normalizeFontSize } from './fonts';
import type { BackgroundSettings, BackgroundSource, FontId, FontSizeOption } from './types';

/** DB(update_room_background RPC)에 담을 수 있는 배경 data URL 최대 길이 (문자 수, 약 150KB) */
export const MAX_BACKGROUND_DATA_URL_CHARS = 200_000;
/** 저장용 배경 리사이즈 기준 폭(px) — 16:9 (1280×720) */
export const BACKGROUND_STORAGE_WIDTH = 1280;
export const BACKGROUND_STORAGE_HEIGHT = 720;
/** 첫 JPEG 품질 — 용량이 크면 quality·width 를 단계적으로 낮춘다 */
export const BACKGROUND_STORAGE_QUALITY = 0.8;
/** 배경 저장 비율 (16:9) */
export const BACKGROUND_ASPECT_RATIO = 16 / 9;
/** 밝기 허용 범위 (1 = 원본) · 오버레이 허용 범위 */
export const BACKGROUND_BRIGHTNESS_MIN = 0.5;
export const BACKGROUND_BRIGHTNESS_MAX = 1.3;
export const BACKGROUND_OVERLAY_MIN = 0;
export const BACKGROUND_OVERLAY_MAX = 0.7;

const BACKGROUND_DATA_URL_RE = /^data:image\/(png|jpe?g|webp);base64,/i;

export function hasBackgroundPhoto(uri: string | undefined | null): uri is string {
  return typeof uri === 'string' && uri.trim().length > 0;
}

/**
 * DB에 저장할 수 있는 배경 사진 URI인지
 *  - `data:image/(png|jpeg|webp);base64,…` 이고 길이 가드 이하
 *  - 또는 `http(s)://…`
 *  - 브라우저 로컬 전용 `blob:` · 네이티브 `file://` 은 저장 불가(로컬 미리보기만)
 */
export function isPersistableBackgroundUri(uri: string | undefined | null): uri is string {
  if (!hasBackgroundPhoto(uri)) return false;
  const value = uri.trim();
  if (value.startsWith('data:')) {
    return BACKGROUND_DATA_URL_RE.test(value) && value.length <= MAX_BACKGROUND_DATA_URL_CHARS;
  }
  return /^https?:\/\//i.test(value);
}

/** 현재 배경 설정이 DB(rooms.background)에 저장 가능한 상태인지 (custom 이면 사진 URI까지 검증) */
export function isBackgroundPersistable(bg: BackgroundSettings): boolean {
  if (bg.source !== 'custom') return true;
  return isPersistableBackgroundUri(bg.customUri);
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function clampBackgroundBrightness(value: number): number {
  return clamp(value, BACKGROUND_BRIGHTNESS_MIN, BACKGROUND_BRIGHTNESS_MAX);
}

export function clampBackgroundOverlay(value: number): number {
  return clamp(value, BACKGROUND_OVERLAY_MIN, BACKGROUND_OVERLAY_MAX);
}

/** rooms.background jsonb 와 RPC(p_background)에 저장할 형태 (fontSize 제외) */
export interface StoredBackgroundPayload {
  source: BackgroundSource;
  brightness: number;
  overlay: number;
  fontId: FontId;
  customUri?: string;
}

/**
 * BackgroundSettings → DB 저장용 payload.
 *  - custom 사진이 저장 불가 URI(blob:·file://·200,000자 초과 data URL)면 null (DB에 보내지 않는다)
 */
export function toStoredBackground(bg: BackgroundSettings): StoredBackgroundPayload | null {
  const fontId: FontId = FONT_IDS.includes(bg.fontId) ? bg.fontId : 'noto';
  const brightness = clampBackgroundBrightness(bg.brightness);
  const overlay = clampBackgroundOverlay(bg.overlay);
  if (bg.source === 'custom' && hasBackgroundPhoto(bg.customUri)) {
    const uri = bg.customUri.trim();
    if (!isPersistableBackgroundUri(uri)) return null;
    return { source: 'custom', customUri: uri, brightness, overlay, fontId };
  }
  return { source: 'default', brightness, overlay, fontId };
}

/** DB·로컬에 저장할 배경 필드가 같은지 (source · customUri · brightness · overlay · fontId) */
export function sameStoredBackground(a: BackgroundSettings, b: BackgroundSettings): boolean {
  const pa = toStoredBackground(a);
  const pb = toStoredBackground(b);
  if (!pa || !pb) return false;
  return (
    pa.source === pb.source &&
    (pa.customUri ?? undefined) === (pb.customUri ?? undefined) &&
    pa.fontId === pb.fontId &&
    Math.abs(pa.brightness - pb.brightness) < 0.001 &&
    Math.abs(pa.overlay - pb.overlay) < 0.001
  );
}

/**
 * DB(rooms.background)의 값을 앱 BackgroundSettings 로 해석한다.
 *  - 알 수 없는 값(색인·문자열 등)은 fallback 값을 유지한다.
 *  - 글씨 크기는 DB에 없을 수 있으므로 fallback(로컬 저장값)을 유지한다.
 */
export function parseBackgroundSettings(raw: unknown, fallback: BackgroundSettings): BackgroundSettings {
  if (!raw || typeof raw !== 'object') return fallback;
  const value = raw as Record<string, unknown>;
  const fontId: FontId = FONT_IDS.includes(value.fontId as FontId) ? (value.fontId as FontId) : fallback.fontId;
  const brightness =
    typeof value.brightness === 'number' && Number.isFinite(value.brightness)
      ? clampBackgroundBrightness(value.brightness)
      : clampBackgroundBrightness(fallback.brightness);
  const overlay =
    typeof value.overlay === 'number' && Number.isFinite(value.overlay)
      ? clampBackgroundOverlay(value.overlay)
      : clampBackgroundOverlay(fallback.overlay);
  // 글씨 크기는 DB(rooms.background)에 없을 수 있으므로 로컬 저장값(fallback)을 유지한다
  const fontSize: FontSizeOption = isFontSizeOption(value.fontSize)
    ? value.fontSize
    : normalizeFontSize(fallback.fontSize);
  const customUri = typeof value.customUri === 'string' && value.customUri.trim() ? value.customUri : undefined;
  const source: BackgroundSource = value.source === 'custom' && customUri ? 'custom' : 'default';
  return {
    source,
    customUri,
    brightness,
    overlay,
    fontId,
    fontSize,
  };
}
