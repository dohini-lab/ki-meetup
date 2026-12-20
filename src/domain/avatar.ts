/**
 * 아바타 꾸미기 규칙
 *  - 사진을 고르지 않으면 깔끔한 기본 아바타(연한 회색 원 + 사람 실루엣 + + 배지)를 그린다
 *  - 갤러리에서 고른 사진은 1:1 정사각형 크롭으로 원형 프레임에 꽉 채운다
 *  - 테두리 컬러 링은 6종 프리셋 중에서 고른다
 */

export const AVATAR_RING_IDS = ['mint', 'teal', 'purple', 'coral', 'gold', 'pink'] as const;

export type AvatarRingId = (typeof AVATAR_RING_IDS)[number];

export interface AvatarRingOption {
  id: AvatarRingId;
  color: string;
  name: string;
}

/** 테두리 컬러 링 프리셋 6종 (앱 공용 고정 색상) */
export const AVATAR_RINGS: readonly AvatarRingOption[] = [
  { id: 'mint', color: '#3DBE9C', name: 'Mint' },
  { id: 'teal', color: '#1E6F66', name: 'Teal' },
  { id: 'purple', color: '#7C6FD6', name: 'Purple' },
  { id: 'coral', color: '#E8735A', name: 'Coral' },
  { id: 'gold', color: '#E9A826', name: 'Gold' },
  { id: 'pink', color: '#D966B0', name: 'Pink' },
];

export const DEFAULT_AVATAR_BG = '#F2F2F2';
export const AVATAR_SILHOUETTE_COLOR = '#111111';

/** 갤러리 사진 선택 시 1:1 정사각형 크롭 비율 */
export const AVATAR_CROP_ASPECT: [number, number] = [1, 1];

export function getAvatarRingColor(id: string | undefined | null): string | undefined {
  if (!id) return undefined;
  return AVATAR_RINGS.find((ring) => ring.id === id)?.color;
}

export function isAvatarRingId(value: unknown): value is AvatarRingId {
  return typeof value === 'string' && (AVATAR_RING_IDS as readonly string[]).includes(value);
}

/** 사진 URI가 비어 있지 않은 유효한 문자열인지 */
export function hasAvatarPhoto(uri: string | undefined | null): uri is string {
  return typeof uri === 'string' && uri.trim().length > 0;
}

// ---------------------------------------------------------------------------
// 아바타 DB 저장 (room_members.avatar_url · avatar_ring)
//  - 사진은 160px 정사각형 JPEG data URL로 줄여서 저장한다 (Storage 서명 URL 왕복 없이
//    다른 기기·새로고침에서도 바로 렌더된다). 문자열 길이 가드로 행 비대화를 막는다.
// ---------------------------------------------------------------------------

/** DB(update_member_profile RPC)에 담을 수 있는 아바타 data URL 최대 길이 (문자 수, 약 150KB) */
export const MAX_AVATAR_DATA_URL_CHARS = 200_000;
/** 저장용 아바타 리사이즈 한 변(px) */
export const AVATAR_STORAGE_PX = 160;
export const AVATAR_STORAGE_QUALITY = 0.82;
const AVATAR_DATA_URL_RE = /^data:image\/(png|jpe?g|webp);base64,/i;

/**
 * DB에 저장할 수 있는 아바타 URI인지
 *  - `data:image/(png|jpeg|webp);base64,…` 이고 길이 가드 이하
 *  - 또는 `http(s)://…` (이미 원격 URL인 경우 / 예: 데모 프리셋)
 */
export function isPersistableAvatarUri(uri: string | undefined | null): uri is string {
  if (!hasAvatarPhoto(uri)) return false;
  const value = uri.trim();
  if (value.startsWith('data:')) {
    return AVATAR_DATA_URL_RE.test(value) && value.length <= MAX_AVATAR_DATA_URL_CHARS;
  }
  return /^https?:\/\//i.test(value);
}
