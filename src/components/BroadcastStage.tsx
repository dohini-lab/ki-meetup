import React, { useState } from 'react';
import { Image, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';

import { BACKGROUND_BASE } from '../domain/fontAssets';
import { getFontFamily, getFontSizeScale } from '../domain/fonts';
import type { BackgroundSettings } from '../domain/types';
import { useI18n } from '../i18n';
import { colors, radii } from '../theme';

/**
 * B 시안 방송형 합방 UI (16:9)
 *  - 글자 없는 B 베이스 + 텍스트 레이어 분리형
 *  - 상단 헤더바: `Ki-Meetup` (딥틸) + `· LIVE` (코랄, 라이브 방) / `· DEMO` (회색, 로컬 데모)
 *  - 하단 자막 바: 현재 언어의 자막 레이어 — 언어 전환 시 즉시 교체
 *  - 사용자 사진 선택 시에도 같은 텍스트 레이어를 유지하고 밝기/오버레이만 조절
 *  - 글씨 크기 4단계(1.0x → 1.14x → 1.29x → 1.43x)가 제목·자막 문구에 반영
 */
export const BroadcastStage = React.memo(function BroadcastStage({
  settings,
  compact = false,
  live = true,
  testID,
}: {
  settings: BackgroundSettings;
  compact?: boolean;
  /** 라이브(실시간 DB) 방이면 true → · LIVE, 로컬 데모면 false → · DEMO */
  live?: boolean;
  testID?: string;
}) {
  const { t } = useI18n();
  const [width, setWidth] = useState(0);

  const onLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 0 && Math.abs(w - width) > 0.5) setWidth(w);
  };

  const family = getFontFamily(settings.fontId);
  const scale = width > 0 ? width / 1280 : 0;
  const textScale = getFontSizeScale(settings.fontSize);
  const titleSize = Math.max(13, 42 * scale) * textScale;
  const subtitleSize = Math.max(10, 31 * scale) * textScale;
  // 글씨 크기가 커져도 제목·자막이 레이어 높이에 잘리지 않도록 레이어 박스도 같은 비율로 키운다 (중심 위치 유지)
  //  - 좁은 화면(320px)에서도 최소 글자 크기(제목 13px · 자막 10px)의 줄 높이가 들어가도록 1.6배 여유를 둔다
  const layerScale = textScale * 1.6;
  const layerHeight = TITLE_LAYER_HEIGHT * layerScale;
  const titleLayerBox = {
    top: `${TITLE_LAYER_CENTER - layerHeight / 2}%`,
    height: `${layerHeight}%`,
  };
  //  - 4단계에서는 자막 좌우 여백을 줄여 320px 폭에서도 문장이 잘리지 않게 한다
  const subtitleInset = Math.max(0, 5 - (textScale - 1) * 12);
  const subtitleLayerBox = {
    top: `${SUBTITLE_LAYER_CENTER - layerHeight / 2}%`,
    height: `${layerHeight}%`,
    left: `${subtitleInset}%`,
    right: `${subtitleInset}%`,
  };

  // 밝기: 1 미만이면 어둡게, 1 초과면 밝게 (과보정 방지 상한)
  const darken = settings.brightness < 1 ? Math.min(0.6, (1 - settings.brightness) * 0.9) : 0;
  const brighten = settings.brightness > 1 ? Math.min(0.35, (settings.brightness - 1) * 0.8) : 0;

  const source = settings.source === 'custom' && settings.customUri
    ? { uri: settings.customUri }
    : BACKGROUND_BASE;

  return (
    <View
      testID={testID}
      onLayout={onLayout}
      style={[styles.stage, compact && styles.stageCompact]}
    >
      <Image source={source} style={StyleSheet.absoluteFill} resizeMode="cover" />

      {darken > 0 ? (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: '#000', opacity: darken }]} />
      ) : null}
      {brighten > 0 ? (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: '#fff', opacity: brighten }]} />
      ) : null}
      {settings.overlay > 0 ? (
        <View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim, opacity: settings.overlay }]}
        />
      ) : null}

      {width > 0 ? (
        <>
          {/* 상단 헤더바 제목 레이어 (y 48–101 / 720 = 6.7%–14%) */}
          <View pointerEvents="none" testID="stage_title_layer" style={[styles.titleLayer, titleLayerBox]}>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.6}
              style={{
                fontFamily: family,
                fontSize: titleSize,
                fontWeight: '900',
                letterSpacing: Math.max(0.5, 3 * scale),
                color: colors.deepTeal,
                textShadowColor: 'rgba(255,255,255,0.85)',
                textShadowOffset: { width: 0, height: 1 },
                textShadowRadius: Math.max(1, 2 * scale),
              }}
            >
              Ki-Meetup <Text style={{ color: live ? colors.coral : colors.muted }}>· {live ? t('live') : t('demo')}</Text>
            </Text>
          </View>

          {/* 하단 자막 바 레이어 (y 619–672 / 720 = 86%–93.3%) */}
          <View pointerEvents="none" testID="stage_subtitle_layer" style={[styles.subtitleLayer, subtitleLayerBox]}>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.55}
              style={{
                fontFamily: family,
                fontSize: subtitleSize,
                fontWeight: '700',
                color: colors.white,
                textShadowColor: colors.deepTeal,
                textShadowOffset: { width: 0, height: Math.max(1, 2 * scale) },
                textShadowRadius: Math.max(1.5, 3 * scale),
              }}
            >
              {t('subtitle')}
            </Text>
          </View>
        </>
      ) : null}
    </View>
  );
});

// 레이어 기본 세로 위치(%) — 제목은 y 6.7–14.1%, 자막은 y 86–93.4%
const TITLE_LAYER_HEIGHT = 7.4;
const TITLE_LAYER_CENTER = 10.4;
const SUBTITLE_LAYER_CENTER = 89.7;

const styles = StyleSheet.create({
  stage: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: radii.lg,
    overflow: 'hidden',
    backgroundColor: colors.mintSoft,
    borderWidth: 1,
    borderColor: colors.border,
  },
  stageCompact: {
    borderRadius: radii.md,
  },
  titleLayer: {
    position: 'absolute',
    left: '4%',
    right: '4%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  subtitleLayer: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
