import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { FONT_SIZE_OPTIONS, getFontSizeScale, scaleFontSize } from '../domain/fonts';
import type { FontSizeOption } from '../domain/types';
import { useI18n, type TranslationKey } from '../i18n';
import { useRoom } from '../state/RoomContext';
import { colors, radii } from '../theme';

/** 글씨 크기 4단계 라벨 (4개 언어) */
export const FONT_SIZE_LABEL_KEYS: Record<FontSizeOption, TranslationKey> = {
  level1: 'fontSizeSmall',
  level2: 'fontSizeMedium',
  level3: 'fontSizeLarge',
  level4: 'fontSizeXLarge',
};

/**
 * 글씨 크기 선택 칩 4개 (1단계 · 2단계 · 3단계 · 4단계 — 1단계가 현재 기본 크기)
 *  - ⚙️ 설정 모달과 🎨 배경/폰트 모달에서 같은 컴포넌트를 쓰고 room.background.fontSize 하나에 연동된다.
 *  - 고르면 채팅 말풍선 본문 · 입력창 · 방송 스테이지 문구에 즉시 반영되고 localStorage 에 저장된다.
 *  - 버튼 글자 자체도 1단계 14px · 2단계 16px · 3단계 18px · 4단계 20px 로 그려 크기 차이를 누르기 전에 바로 본다.
 */
export function FontSizePicker({
  testIDPrefix = 'font_size',
  showPreview = true,
}: {
  testIDPrefix?: string;
  showPreview?: boolean;
}) {
  const { t } = useI18n();
  const { room, setBackground } = useRoom();
  const current = room.background.fontSize;
  const scale = getFontSizeScale(current);

  return (
    <View style={styles.wrap} testID={`${testIDPrefix}_picker`}>
      <View style={styles.chipRow} accessibilityRole="radiogroup">
        {FONT_SIZE_OPTIONS.map((size) => {
          const active = current === size;
          const label = t(FONT_SIZE_LABEL_KEYS[size]);
          return (
            <Pressable
              key={size}
              testID={`${testIDPrefix}_${size}`}
              onPress={() => setBackground({ fontSize: size })}
              accessibilityRole="radio"
              accessibilityState={{ checked: active, selected: active }}
              aria-checked={active}
              accessibilityLabel={label}
              style={[styles.chip, active && styles.chipActive]}
            >
              <Text
                testID={`${testIDPrefix}_${size}_label`}
                style={[
                  styles.chipText,
                  { fontSize: scaleFontSize(14, size), lineHeight: scaleFontSize(20, size) },
                  active && styles.chipTextActive,
                ]}
                numberOfLines={1}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {showPreview ? (
        <View style={styles.previewBox} testID={`${testIDPrefix}_preview`}>
          <Text
            testID={`${testIDPrefix}_preview_text`}
            style={[
              styles.previewText,
              { fontSize: scaleFontSize(14, current), lineHeight: scaleFontSize(20, current) },
            ]}
          >
            {t('subtitle')}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 8,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  chip: {
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.card,
  },
  chipActive: {
    backgroundColor: colors.teal,
    borderColor: colors.teal,
  },
  chipText: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.teal,
  },
  chipTextActive: {
    color: colors.white,
  },
  previewBox: {
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    paddingHorizontal: 11,
    paddingVertical: 9,
  },
  previewText: {
    color: colors.text,
  },
});
