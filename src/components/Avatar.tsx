import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';

import {
  AVATAR_SILHOUETTE_COLOR,
  DEFAULT_AVATAR_BG,
  getAvatarRingColor,
  hasAvatarPhoto,
  type AvatarRingId,
} from '../domain/avatar';
import { colors } from '../theme';

/**
 * 공용 Avatar — 사진이 있으면 원형 사진, 없으면 기본 실루엣 아바타
 *  - 기본 아바타: 연한 회색 원(#F2F2F2) + 검정 사람 실루엣
 *  - 우측 하단 `+` 배지는 본인(me) 아바타에만 `showAddBadge`로 명시적으로 켠다.
 *    다른 참여자·AI의 기본 실루엣에는 표시하지 않아 눌리는 버튼으로 오해되지 않게 한다.
 *  - 아바타 꾸미기: 테두리 컬러 링(6종)을 고르면 헤더·참여자·말풍선에 그대로 반영된다
 */
export function Avatar({
  uri,
  ring,
  size = 40,
  showAddBadge,
  emotionFace,
  dimmed = false,
  testID,
}: {
  uri?: string;
  ring?: AvatarRingId | string;
  size?: number;
  /** 기본 아바타 우측 하단 + 배지 표시 (기본: 숨김 — 본인(me)이 편집할 수 있는 아바타에만 켠다) */
  showAddBadge?: boolean;
  emotionFace?: string;
  dimmed?: boolean;
  testID?: string;
}) {
  const photo = hasAvatarPhoto(uri);
  const ringColor = getAvatarRingColor(ring);
  const ringWidth = ringColor ? Math.max(2, size * 0.075) : 0;
  const ringGap = ringColor ? Math.max(1.5, size * 0.04) : 0;
  const inner = Math.max(8, size - 2 * (ringWidth + ringGap));
  const badgeVisible = showAddBadge ?? false;
  const badgeSize = Math.max(12, Math.round(size * 0.38));

  return (
    <View
      testID={testID}
      style={[
        styles.outer,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          borderWidth: ringWidth,
          borderColor: ringColor ?? 'transparent',
          padding: ringGap,
          backgroundColor: ringColor ? colors.white : 'transparent',
          opacity: dimmed ? 0.6 : 1,
        },
      ]}
    >
      {photo ? (
        <Image
          testID={testID ? `${testID}_photo` : undefined}
          source={{ uri }}
          resizeMode="cover"
          style={{ width: inner, height: inner, borderRadius: inner / 2, backgroundColor: DEFAULT_AVATAR_BG }}
        />
      ) : (
        <View
          testID={testID ? `${testID}_default` : undefined}
          style={[
            styles.defaultCircle,
            { width: inner, height: inner, borderRadius: inner / 2, backgroundColor: DEFAULT_AVATAR_BG },
          ]}
        >
          {/* 머리 */}
          <View
            style={{
              width: inner * 0.28,
              height: inner * 0.28,
              borderRadius: inner * 0.14,
              backgroundColor: AVATAR_SILHOUETTE_COLOR,
              marginTop: inner * 0.21,
            }}
          />
          {/* 어깨 */}
          <View
            style={{
              position: 'absolute',
              top: inner * 0.52,
              width: inner * 0.58,
              height: inner * 0.34,
              borderTopLeftRadius: inner * 0.29,
              borderTopRightRadius: inner * 0.29,
              borderBottomLeftRadius: inner * 0.12,
              borderBottomRightRadius: inner * 0.12,
              backgroundColor: AVATAR_SILHOUETTE_COLOR,
            }}
          />
        </View>
      )}

      {!photo && badgeVisible ? (
        <View
          testID={testID ? `${testID}_add` : undefined}
          pointerEvents="none"
          style={[
            styles.addBadge,
            {
              width: badgeSize,
              height: badgeSize,
              borderRadius: badgeSize / 2,
              borderWidth: Math.max(1.5, size * 0.04),
              right: -size * 0.02,
              bottom: -size * 0.02,
            },
          ]}
        >
          <View
            style={{
              width: badgeSize * 0.52,
              height: Math.max(1.5, badgeSize * 0.14),
              borderRadius: badgeSize * 0.1,
              backgroundColor: colors.white,
            }}
          />
          <View
            style={{
              position: 'absolute',
              width: Math.max(1.5, badgeSize * 0.14),
              height: badgeSize * 0.52,
              borderRadius: badgeSize * 0.1,
              backgroundColor: colors.white,
            }}
          />
        </View>
      ) : null}

      {photo && emotionFace ? (
        <View
          style={[
            styles.emotion,
            { width: size * 0.4, height: size * 0.4, borderRadius: size * 0.2 },
          ]}
        >
          <Text style={{ fontSize: size * 0.24 }}>{emotionFace}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  outer: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  defaultCircle: {
    alignItems: 'center',
    overflow: 'hidden',
  },
  addBadge: {
    position: 'absolute',
    backgroundColor: AVATAR_SILHOUETTE_COLOR,
    borderColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emotion: {
    position: 'absolute',
    right: -3,
    bottom: -3,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
});
