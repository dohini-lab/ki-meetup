import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { ModalSheet } from '../components/ModalSheet';
import { AppButton, Badge, MutedText, SectionCard } from '../components/ui';
import { getDialogueAiCapacity, getToolAiCreditCost } from '../domain/pricing';
import { useI18n } from '../i18n';
import { useRoom } from '../state/RoomContext';
import { colors, radii } from '../theme';

/**
 * 요금 안내 시트 (읽기 전용 · 결제 모듈 미연결)
 *  - 무료 체험: 사람 1명 + 대화 AI 2명(총 3명)까지 / 방 개설(room_created_at)부터 72시간
 *  - 72시간 후: 읽기 전용, 구독하면 즉시 재개
 *  - 대화 AI 3명째부터 유료 / 도구 AI는 인원 제외 · 실행 시 크레딧
 *  - 실제 결제 연동 없음 (초기비용 0원 · 확인된 실현 수익 0원)
 */
export function PricingModal({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { t, formatRemaining } = useI18n();
  const { trial, members } = useRoom();
  const capacity = getDialogueAiCapacity(members);
  const toolAis = members.filter((m) => m.kind === 'tool_ai');
  const toolCredits = toolAis.reduce((s, m) => s + getToolAiCreditCost(m), 0);

  return (
    <ModalSheet
      visible={visible}
      title={t('pricingTitle')}
      onClose={onClose}
      closeLabel={t('close')}
      testID="pricing_modal"
      footer={<AppButton label={t('close')} onPress={onClose} tone="primary" style={{ flex: 1 }} />}
    >
      {/* 타이머 */}
      <SectionCard style={{ backgroundColor: colors.mintSoft }}>
        <View style={styles.rowBetween}>
          <Text style={styles.label}>⏱ {t('timerLabel')}</Text>
          <Text style={styles.timer}>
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
                backgroundColor: trial.expired || trial.show1hBanner ? colors.coral : trial.show24hBanner ? colors.amber : colors.teal,
              },
            ]}
          />
        </View>
        <View style={styles.chipRow}>
          <Badge label={t('dialogueAiUsage', { n: capacity.current })} bg={colors.card} fg={colors.teal} />
          {toolAis.length > 0 ? (
            <Badge
              label={`${t('roleToolAi')} ${toolAis.length} · ${toolCredits} ${t('creditsPerRun')}`}
              bg={colors.goldSoft}
              fg={colors.gold}
            />
          ) : null}
        </View>
      </SectionCard>

      {/* 상태별 안내 배너 */}
      {trial.expired ? (
        <View style={[styles.banner, { backgroundColor: colors.dangerSoft, borderColor: '#F2C4BF' }]}>
          <Text style={[styles.bannerText, { color: colors.danger }]}>{t('paywallExpiredBody')}</Text>
        </View>
      ) : null}
      {trial.show24hBanner && !trial.expired ? (
        <View style={[styles.banner, { backgroundColor: colors.amberSoft, borderColor: '#F0D9A6' }]}>
          <Text style={[styles.bannerText, { color: colors.amber }]}>
            {t('banner24h', { h: Math.max(1, trial.remainingHours) })}
          </Text>
        </View>
      ) : null}
      {capacity.atLimit ? (
        <View style={[styles.banner, { backgroundColor: colors.amberSoft, borderColor: '#F0D9A6' }]}>
          <Text style={[styles.bannerText, { color: colors.amber }]}>{t('bannerAiLimit')}</Text>
        </View>
      ) : null}

      {/* 확정 스펙 4줄 */}
      <SectionCard>
        <Text style={styles.specTitle}>🎁 {t('freeTrial')}</Text>
        <Text style={styles.specBody}>{t('specFreeBody')}</Text>

        <View style={styles.divider} />
        <Text style={styles.specTitle}>⏳ {t('specAfterTitle')}</Text>
        <Text style={styles.specBody}>{t('specAfterBody')}</Text>

        <View style={styles.divider} />
        <Text style={styles.specTitle}>👥 {t('specAiLimitTitle')}</Text>
        <Text style={styles.specBody}>{t('specAiLimitBody')}</Text>

        <View style={styles.divider} />
        <Text style={styles.specTitle}>🛠 {t('specToolTitle')}</Text>
        <Text style={styles.specBody}>{t('specToolBody')}</Text>
      </SectionCard>

      {/* 가격표 (결제 미연결) */}
      <SectionCard>
        <View style={styles.planRow}>
          <Text style={styles.planName}>{t('planFree')}</Text>
          <Badge label="FREE" bg={colors.mint} fg={colors.teal} />
        </View>
        <View style={styles.divider} />
        <View style={styles.planRow}>
          <Text style={styles.planName}>{t('planPro')}</Text>
          <Badge label="PRO" bg={colors.purpleSoft} fg={colors.purple} />
        </View>
        <View style={styles.divider} />
        <View style={styles.planRow}>
          <Text style={styles.planName}>{t('planCredits')}</Text>
          <Badge label="CREDIT" bg={colors.goldSoft} fg={colors.gold} />
        </View>
      </SectionCard>

      <SectionCard style={{ backgroundColor: colors.amberSoft, borderColor: '#F0D9A6' }}>
        <Text style={styles.payNote}>🔒 {t('paymentNotConnected')}</Text>
        <AppButton label={t('subscribeComingSoon')} tone="primary" disabled testID="subscribe_disabled" />
        <AppButton label={t('creditsComingSoon')} tone="ghost" disabled testID="credits_disabled" />
        <MutedText>{t('revenueNote')}</MutedText>
      </SectionCard>
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  label: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.text,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  timer: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.deepTeal,
  },
  progressTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.card,
    overflow: 'hidden',
  },
  progressFill: {
    height: 8,
    borderRadius: 4,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  banner: {
    borderRadius: radii.md,
    borderWidth: 1,
    padding: 11,
  },
  bannerText: {
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 17,
  },
  specTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.deepTeal,
  },
  specBody: {
    fontSize: 12,
    color: colors.muted,
    lineHeight: 17,
    marginTop: 2,
  },
  divider: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: 9,
  },
  planRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  planName: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.text,
    flex: 1,
  },
  payNote: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.amber,
    lineHeight: 17,
  },
});
