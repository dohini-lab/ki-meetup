import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useI18n } from '../i18n';
import { useRoom } from '../state/RoomContext';
import { colors, radii } from '../theme';

/**
 * 요금 경고 배너 (72시간 무료 체험)
 *  - 홈 상단의 「무료 체험 남은 시간」 초 단위 카운트다운 카드·진행바는 제거했다.
 *    요금 안내는 방 헤더의 `요금 안내 보기 ›` 링크로 PricingModal 을 열어 확인한다.
 *  - 여기서는 24시간 / 1시간 임박 경고와 만료(읽기 전용) 배너만 보여준다.
 *  - trial 은 RoomContext 가 1분 간격으로만 다시 계산한다 (1초 타이머 없음).
 */
export function PricingBanner() {
  const { t } = useI18n();
  const { trial } = useRoom();

  if (trial.expired) {
    return (
      <View style={styles.wrap}>
        <View style={[styles.banner, { backgroundColor: colors.dangerSoft, borderColor: '#F2C4BF' }]}>
          <Text style={[styles.bannerText, { color: colors.danger }]}>{t('readOnlyBanner')}</Text>
        </View>
      </View>
    );
  }
  if (trial.show1hBanner) {
    return (
      <View style={styles.wrap}>
        <View style={[styles.banner, { backgroundColor: colors.coralSoft, borderColor: '#F3C4BE' }]}>
          <Text style={[styles.bannerText, { color: colors.coral }]}>{t('banner1h')}</Text>
        </View>
      </View>
    );
  }
  if (trial.show24hBanner) {
    return (
      <View style={styles.wrap}>
        <View style={[styles.banner, { backgroundColor: colors.amberSoft, borderColor: '#F0D9A6' }]}>
          <Text style={[styles.bannerText, { color: colors.amber }]}>
            {t('banner24h', { h: Math.max(1, trial.remainingHours) })}
          </Text>
        </View>
      </View>
    );
  }
  return null;
}

const styles = StyleSheet.create({
  wrap: {
    gap: 8,
  },
  banner: {
    borderRadius: radii.md,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  bannerText: {
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 17,
  },
});
