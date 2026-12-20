/**
 * 아바타 사진 → DB 저장용 작은 data URL 변환
 *  - 브라우저(웹 · iPhone 홈 화면 PWA)에서는 <canvas>로 가운데 1:1 크롭 후 160px JPEG data URL로 줄인다.
 *  - 캔버스가 없거나(네이티브 · 테스트 DOM) 이미지 로드가 실패하면 원본 URI를 그대로 돌려준다.
 *    (원본이 저장 가드보다 크면 호출부에서 DB 저장만 건너뛰고 로컬 미리보기는 유지한다)
 */

import {
  AVATAR_STORAGE_PX,
  AVATAR_STORAGE_QUALITY,
  MAX_AVATAR_DATA_URL_CHARS,
  hasAvatarPhoto,
  isPersistableAvatarUri,
} from '../domain/avatar';

/** 리사이즈 시도 제한 시간 — 이미지 로드가 끝나지 않으면(테스트 DOM 등) 원본을 유지한다 */
const SHRINK_TIMEOUT_MS = 1200;

export function isAvatarShrinkSupported(): boolean {
  return (
    typeof document !== 'undefined' &&
    typeof Image !== 'undefined' &&
    typeof document.createElement === 'function'
  );
}

/**
 * 고른 사진을 저장 가능한 작은 data URL로 줄인다.
 *  - 이미 저장 가능한 `data:image/...` 이고 충분히 작으면 그대로 둔다.
 *  - 실패·미지원 시 원본(uri)을 그대로 돌려준다 (절대 throw 하지 않는다).
 */
export function shrinkAvatarUri(uri: string, px: number = AVATAR_STORAGE_PX): Promise<string> {
  return new Promise((resolve) => {
    if (!hasAvatarPhoto(uri)) {
      resolve(uri);
      return;
    }
    if (isPersistableAvatarUri(uri) && uri.length <= Math.floor(MAX_AVATAR_DATA_URL_CHARS / 2)) {
      // 이미 작은 data URL이면 다시 그리지 않는다
      resolve(uri);
      return;
    }
    if (!isAvatarShrinkSupported()) {
      resolve(uri);
      return;
    }

    let settled = false;
    const finish = (value: string) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    };
    const timer = setTimeout(() => finish(uri), SHRINK_TIMEOUT_MS);

    try {
      const image = new Image();
      image.onload = () => {
        try {
          const width = image.naturalWidth || image.width || px;
          const height = image.naturalHeight || image.height || px;
          const side = Math.max(1, Math.min(width, height));
          const canvas = document.createElement('canvas');
          canvas.width = px;
          canvas.height = px;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            finish(uri);
            return;
          }
          const sx = Math.max(0, (width - side) / 2);
          const sy = Math.max(0, (height - side) / 2);
          ctx.drawImage(image, sx, sy, side, side, 0, 0, px, px);
          const out = canvas.toDataURL('image/jpeg', AVATAR_STORAGE_QUALITY);
          finish(out && out.length <= MAX_AVATAR_DATA_URL_CHARS ? out : uri);
        } catch {
          finish(uri);
        }
      };
      image.onerror = () => finish(uri);
      image.src = uri;
    } catch {
      finish(uri);
    }
  });
}
