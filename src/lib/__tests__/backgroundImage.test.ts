// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';

import {
  backgroundCoverCrop,
  backgroundTargetSize,
  isBackgroundShrinkSupported,
  shrinkBackgroundUri,
} from '../backgroundImage';

describe('배경 사진 16:9 리사이즈·압축 (backgroundImage)', () => {
  it('backgroundTargetSize: 1280→1280×720(16:9), 960→960×540', () => {
    expect(backgroundTargetSize(1280)).toEqual({ width: 1280, height: 720 });
    expect(backgroundTargetSize(960)).toEqual({ width: 960, height: 540 });
    expect(backgroundTargetSize(720)).toEqual({ width: 720, height: 405 });
  });

  it('backgroundCoverCrop: 가로로 긴 사진은 좌우를, 세로로 긴 사진은 위아래를 가운데 기준으로 자른다', () => {
    // 4000×3000 (4:3) → 16:9 로 위아래 크롭 (높이 2250)
    expect(backgroundCoverCrop(4000, 3000)).toEqual({ sx: 0, sy: 375, sw: 4000, sh: 2250 });
    // 5120×1440 (초광각) → 좌우 크롭 (폭 2560)
    expect(backgroundCoverCrop(5120, 1440)).toEqual({ sx: 1280, sy: 0, sw: 2560, sh: 1440 });
    // 1000×2000 (세로) → 높이를 9/16 로 위아래 크롭
    expect(backgroundCoverCrop(1000, 2000)).toEqual({ sx: 0, sy: 718.75, sw: 1000, sh: 562.5 });
    // 정확히 16:9 → 크롭 없음
    expect(backgroundCoverCrop(1920, 1080)).toEqual({ sx: 0, sy: 0, sw: 1920, sh: 1080 });
    expect(backgroundCoverCrop(0, 100)).toEqual({ sx: 0, sy: 0, sw: 0, sh: 0 });
  });

  it('캔버스 2D를 지원하지 않는 환경(happy-dom)에서는 원본 URI를 그대로 돌려주고 절대 throw 하지 않는다', async () => {
    expect(isBackgroundShrinkSupported()).toBe(false);
    await expect(shrinkBackgroundUri('blob:https://dohini-lab.github.io/1')).resolves.toBe(
      'blob:https://dohini-lab.github.io/1',
    );
    await expect(shrinkBackgroundUri('file:///photo.jpg')).resolves.toBe('file:///photo.jpg');
    await expect(shrinkBackgroundUri('')).resolves.toBe('');
    // 이미 저장 가능한 data URL 은 다시 그리지 않고 그대로
    const tiny = 'data:image/jpeg;base64,AAAA';
    await expect(shrinkBackgroundUri(tiny)).resolves.toBe(tiny);
  });
});
