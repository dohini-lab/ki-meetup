/**
 * 배경 사진 → DB 저장용 작은 JPEG data URL 변환 (웹 · iPhone 홈 화면 PWA)
 *
 *  - expo-image-picker 는 웹에서 `blob:` URL 을 돌려준다(길고 새로고침하면 사라짐).
 *    배경 사진은 16:9 가운데 크롭(cover) 후 1280×720 → 필요하면 960·720 폭과 품질을 낮춰
 *    **200,000자(약 150KB) 이하** JPEG data URL 로 줄인다. (아바타 shrinkAvatarUri 와 같은 원칙)
 *  - 리사이즈는 비동기 이미지 디코드(onload) 뒤에 한 번만 그리고, 호출부에서 스피너를 먼저
 *    그릴 수 있도록 압축 단계는 이벤트 루프를 막지 않는다.
 *  - 캔버스 2D가 없거나(네이티브 · 테스트 DOM) 이미지 로드가 실패하면 원본 URI를 그대로 돌려준다.
 *    (원본이 저장 불가 URI/blob: 면 호출부에서 로컬 미리보기만 유지하고 DB 저장은 건너뛴다)
 */

import {
  BACKGROUND_ASPECT_RATIO,
  BACKGROUND_STORAGE_QUALITY,
  BACKGROUND_STORAGE_WIDTH,
  MAX_BACKGROUND_DATA_URL_CHARS,
  hasBackgroundPhoto,
  isPersistableBackgroundUri,
} from '../domain/background';

/** 이미지 로드·디코드가 끝나지 않으면(테스트 DOM 등) 원본을 유지한다 */
const SHRINK_TIMEOUT_MS = 4000;

/** 해상도·품질 단계 — 앞 단계에서 150KB 를 넘으면 다음 단계로 내려간다 */
const SIZE_STEPS: readonly { width: number; qualities: readonly number[] }[] = [
  { width: BACKGROUND_STORAGE_WIDTH, qualities: [BACKGROUND_STORAGE_QUALITY, 0.68, 0.56, 0.46] },
  { width: 960, qualities: [0.7, 0.58, 0.46] },
  { width: 720, qualities: [0.6, 0.48] },
];

/** 웹 캔버스 2D 리사이즈가 실제로 가능한 환경인지 (happy-dom·네이티브에서는 false) */
export function isBackgroundShrinkSupported(): boolean {
  if (
    typeof document === 'undefined' ||
    typeof Image === 'undefined' ||
    typeof document.createElement !== 'function'
  ) {
    return false;
  }
  try {
    const canvas = document.createElement('canvas');
    if (typeof canvas.getContext !== 'function') return false;
    const ctx = canvas.getContext('2d');
    if (!ctx || typeof ctx.drawImage !== 'function') return false;
    return typeof (canvas as HTMLCanvasElement).toDataURL === 'function';
  } catch {
    return false;
  }
}

/** 대상 가로 폭(px) → 16:9 세로 높이(px) */
export function backgroundTargetSize(width: number): { width: number; height: number } {
  const w = Math.max(2, Math.round(width));
  const h = Math.max(2, Math.round(w / BACKGROUND_ASPECT_RATIO));
  return { width: w, height: h };
}

/** 16:9 cover 크롭 영역 (resizeMode="cover" 와 같은 가운데 기준) */
export function backgroundCoverCrop(
  srcW: number,
  srcH: number,
): { sx: number; sy: number; sw: number; sh: number } {
  if (!(srcW > 0) || !(srcH > 0)) return { sx: 0, sy: 0, sw: 0, sh: 0 };
  const aspect = BACKGROUND_ASPECT_RATIO;
  if (srcW / srcH > aspect) {
    const sw = srcH * aspect;
    return { sx: Math.max(0, (srcW - sw) / 2), sy: 0, sw, sh: srcH };
  }
  const sh = srcW / aspect;
  return { sx: 0, sy: Math.max(0, (srcH - sh) / 2), sw: srcW, sh };
}

/**
 * 고른 배경 사진을 저장 가능한 작은 data URL(또는 그대로 저장 가능한 http URL)로 줄인다.
 *  - 이미 저장 가능한 URI면 그대로 돌려준다.
 *  - 실패·미지원 시 원본 URI를 그대로 돌려준다 (절대 throw 하지 않는다).
 */
export function shrinkBackgroundUri(uri: string): Promise<string> {
  return new Promise((resolve) => {
    if (!hasBackgroundPhoto(uri) || isPersistableBackgroundUri(uri) || !isBackgroundShrinkSupported()) {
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
      image.decoding = 'async';
      image.onload = () => {
        try {
          const srcW = image.naturalWidth || image.width || 0;
          const srcH = image.naturalHeight || image.height || 0;
          if (!srcW || !srcH) {
            finish(uri);
            return;
          }
          const crop = backgroundCoverCrop(srcW, srcH);
          for (const step of SIZE_STEPS) {
            const { width, height } = backgroundTargetSize(step.width);
            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d');
            if (!ctx) {
              finish(uri);
              return;
            }
            if ('imageSmoothingEnabled' in ctx) ctx.imageSmoothingEnabled = true;
            if ('imageSmoothingQuality' in ctx) {
              try {
                (ctx as CanvasRenderingContext2D).imageSmoothingQuality = 'high';
              } catch {
                // 구형 브라우저는 무시
              }
            }
            ctx.drawImage(image, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, width, height);
            for (const quality of step.qualities) {
              const out = canvas.toDataURL('image/jpeg', quality);
              if (!out || !out.startsWith('data:image/')) continue;
              if (out.length <= MAX_BACKGROUND_DATA_URL_CHARS) {
                finish(out);
                return;
              }
            }
          }
          // 모든 단계가 상한을 넘으면 원본 유지 (로컬 미리보기만)
          finish(uri);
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
