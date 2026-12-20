import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { getDialogueAiCapacity, getToolAiCreditCost } from '../domain/pricing';
import type { Member } from '../domain/types';
import { useI18n } from '../i18n';
import { useRoom } from '../state/RoomContext';
import { colors, radii } from '../theme';

/**
 * 요금·72시간 카운팅 UI
 *  - room_created_at + 72시간 기준 남은 시간(초 단위) + 진행 바
 *  - 24시간 / 1시간 전 경고 배너, 만료 시 읽기 전용 배너
 *  - 대화 AI 2명 무료 (사람 1명 포함 총 3명) / 도구 AI는 인원 제외 · 별도 크레딧 표기
 *  - 실제 결제 모듈은 미연결 (버튼은 "준비 중")
 */
export function PricingBanner({ onOpenPlans }: { onOpenPlans: () => void }) {
  const { t, formatRemaining } = useI18n();
  const { trial, members } = useRoom();
  const capacity = getDialogueAiCapacity(members);
  const toolAis = members.filter((m) => m.kind === 'tool_ai');
  const toolCredits = toolAis.reduce(
    (sum, m: Member) => sum + getToolAiCreditCost(m),
    0,
  );

  return (
    <View style={styles.wrap}>
      <Pressable
        onPress={onOpenPlans}
        accessibilityRole="button"
        accessibilityLabel={t('pricingTitle')}
        style={({ pressed }) => [styles.timerCard, pressed && { opacity: 0.9 }]}
      >
        <View style={styles.timerRow}>
          <Text style={styles.timerLabel}>⏱ {t('timerLabel')}</Text>
          <Text style={[styles.timerValue, trial.phase === 'warning_1h' && { color: colors.coral }]}>
            {trial.expired
              ? t('timerExpired')
              : formatRemaining(trial.remainingHours, trial.remainingMinutes, trial.remainingSeconds)}
          </Text>
        </View>
        <View style={styles.progressTrack}>
          <View
            style={[
              styles.progressFill,
              {
                width: `${Math.round(trial.progress * 100)}%`,
                backgroundColor:
                  trial.phase === 'expired' || trial.phase === 'warning_1h'
                    ? colors.coral
                    : trial.phase === 'warning_24h'
                      ? colors.amber
                      : colors.teal,
              },
            ]}
          />
        </View>
        <View style={styles.metaRow}>
          <Text style={styles.metaChip}>
            {t('dialogueAiUsage', { n: capacity.current })}
          </Text>
          <Text style={[styles.metaChip, capacity.atLimit && { color: colors.amber }]}>
            {t('roleToolAi')} {toolAis.length}
            {toolAis.length > 0 ? ` · ${toolCredits} ${t('creditsPerRun')}` : ''}
          </Text>
          <Text style={styles.metaLink}>{t('viewPlans')} ›</Text>
        </View>
      </Pressable>

      {trial.expired ? (
        <View style={[styles.banner, { backgroundColor: colors.dangerSoft, borderColor: '#F2C4BF' }]}>
          <Text style={[styles.bannerText, { color: colors.danger }]}>{t('readOnlyBanner')}</Text>
        </View>
      ) : trial.show1hBanner ? (
        <View style={[styles.banner, { backgroundColor: colors.coralSoft, borderColor: '#F3C4BE' }]}>
          <Text style={[styles.bannerText, { color: colors.coral }]}>{t('banner1h')}</Text>
        </View>
      ) : trial.show24hBanner ? (
        <View style={[styles.banner, { backgroundColor: colors.amberSoft, borderColor: '#F0D9A6' }]}>
          <Text style={[styles.bannerText, { color: colors.amber }]}>
            {t('banner24h', { h: Math.max(1, trial.remainingHours) })}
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
  timerCard: {
    backgroundColor: colors.card,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 14,
    paddingVertical: 11,
    gap: 8,
  },
  timerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  timerLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.muted,
  },
  timerValue: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.deepTeal,
  },
  progressTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.mint,
    overflow: 'hidden',
  },
  progressFill: {
    height: 6,
    borderRadius: 3,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  metaChip: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.teal,
    backgroundColor: colors.mintSoft,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.pill,
    overflow: 'hidden',
  },
  metaLink: {
    marginLeft: 'auto',
    fontSize: 11,
    fontWeight: '800',
    color: colors.coral,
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
