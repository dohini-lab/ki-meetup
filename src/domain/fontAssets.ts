/**
 * 폰트 파일 번들 매핑 (Metro의 require는 정적 경로만 허용하므로 별도 파일로 분리)
 * 모든 파일은 SIL OFL 1.1 원본 그대로다.
 */

import type { FontId } from './types';

export const FONT_ASSETS: Record<FontId, number> = {
  noto: require('../../assets/fonts/NotoSansKR-wght.ttf'),
  pretendard: require('../../assets/fonts/PretendardVariable.ttf'),
  nanum: require('../../assets/fonts/NanumSquareRoundR.ttf'),
  jua: require('../../assets/fonts/Jua-Regular.ttf'),
  montserrat: require('../../assets/fonts/Montserrat-wght.ttf'),
};

/** useFonts()에 그대로 넘기는 맵 */
export const FONT_LOAD_MAP: Record<string, number> = {
  NotoSansKR: FONT_ASSETS.noto,
  Pretendard: FONT_ASSETS.pretendard,
  NanumSquareRound: FONT_ASSETS.nanum,
  Jua: FONT_ASSETS.jua,
  Montserrat: FONT_ASSETS.montserrat,
};

/** 배경 B 베이스(글자 없는 원본) — 텍스트 레이어는 앱에서 분리 합성 */
export const BACKGROUND_BASE = require('../../assets/backgrounds/collab-bg-b-base.png');
