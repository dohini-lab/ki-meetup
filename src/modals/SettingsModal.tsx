import React from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';

import { FontSizePicker } from '../components/FontSizePicker';
import { ModalSheet } from '../components/ModalSheet';
import { AppButton, MutedText, SectionCard } from '../components/ui';
import { DEFAULT_ROOM_AGE_MS } from '../domain/mockData';
import { REPLY_LENGTHS } from '../domain/replyLength';
import { useI18n, LOCALES, LOCALE_NAMES } from '../i18n';
import { useRoom } from '../state/RoomContext';
import { colors, radii } from '../theme';

/**
 * 설정
 *  - 글씨 크기 4단계 (1단계·2단계·3단계·4단계) — 정식 출시 후에도 남는 일반 설정 섹션
 *  - 4개 언어 즉시 전환 (ko/en/ja/es) + 기기 언어 자동 감지 표시
 *  - 실시간 번역 토글 (기본 OFF)
 *  - 데모 상태(로컬) 시간 시뮬레이션: 72시간 시작 / 23시간 남음 / 만료(읽기 전용)
 *  - 오픈소스 라이선스 진입점
 */
export function SettingsModal({
  visible,
  onClose,
  onOpenLicenses,
}: {
  visible: boolean;
  onClose: () => void;
  onOpenLicenses: () => void;
}) {
  const { t, locale, setLocale, deviceLocale } = useI18n();
  const { room, dispatch, toggleTranslate, setReplyLength } = useRoom();

  const setAge = (ageMs: number) => {
    dispatch({ type: 'SET_ROOM_CREATED_AT', iso: new Date(Date.now() - ageMs).toISOString() });
  };

  return (
    <ModalSheet
      visible={visible}
      title={t('settingsTitle')}
      onClose={onClose}
      closeLabel={t('close')}
      testID="settings_modal"
      footer={<AppButton label={t('done')} onPress={onClose} tone="primary" style={{ flex: 1 }} />}
    >
      {/* 글씨 크기 — ⚙️ 설정 상단 · 홈/채팅 어느 탭에서 열어도 바로 조절 */}
      <SectionCard testID="settings_font_size_section">
        <Text style={styles.label}>🔠 {t('fontSizeLabel')}</Text>
        <FontSizePicker testIDPrefix="font_size" />
        <MutedText>{t('fontSizeNote')}</MutedText>
      </SectionCard>

      <SectionCard>
        <Text style={styles.label}>🌐 {t('languageSection')}</Text>
        <View style={styles.langGrid}>
          {LOCALES.map((loc) => {
            const active = loc === locale;
            return (
              <Pressable
                key={loc}
                testID={`locale_${loc}`}
                onPress={() => setLocale(loc)}
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
                style={[styles.langChip, active && styles.langChipActive]}
              >
                <Text style={[styles.langText, active && { color: colors.white }]}>{LOCALE_NAMES[loc]}</Text>
              </Pressable>
            );
          })}
        </View>
        <MutedText>{t('languageNote')}</MutedText>
        <MutedText>{t('autoDetected', { lang: LOCALE_NAMES[deviceLocale] })}</MutedText>
      </SectionCard>

      <SectionCard>
        <View style={styles.rowBetween}>
          <Text style={styles.label}>🌐 {t('translationSection')}</Text>
          <Switch
            testID="translate_switch"
            value={room.translateEnabled}
            onValueChange={(v) => {
              if (v !== room.translateEnabled) toggleTranslate();
            }}
            trackColor={{ false: colors.borderStrong, true: colors.tealSoft }}
            thumbColor={colors.white}
          />
        </View>
        <MutedText>{t('translationNote')}</MutedText>
      </SectionCard>

      <SectionCard>
        <Text style={styles.label}>📏 {t('replyLengthLabel')}</Text>
        <View style={styles.buttonRow}>
          {REPLY_LENGTHS.map((length) => {
            const active = room.replyLength === length;
            return (
              <AppButton
                key={length}
                small
                tone={active ? 'primary' : 'ghost'}
                label={`${length === 'concise' ? '⚡ ' : '💬 '}${t(
                  length === 'concise' ? 'replyLengthConcise' : 'replyLengthNormal',
                )}`}
                onPress={() => setReplyLength(length)}
                testID={`settings_reply_${length}`}
              />
            );
          })}
        </View>
        <MutedText>{t('replyLengthNote')}</MutedText>
      </SectionCard>

      <SectionCard>
        <Text style={styles.label}>🧪 {t('demoSection')}</Text>
        <View style={styles.buttonRow}>
          <AppButton
            small
            tone="subtle"
            label={t('demoNowStart')}
            onPress={() => setAge(0)}
            testID="demo_time_start"
          />
          <AppButton
            small
            tone="subtle"
            label={t('demoNow23h')}
            onPress={() => setAge(49 * 3600 * 1000)}
            testID="demo_time_23h"
          />
          <AppButton
            small
            tone="subtle"
            label={t('demoNowExpired')}
            onPress={() => setAge(73 * 3600 * 1000)}
            testID="demo_time_expired"
          />
          <AppButton
            small
            tone="ghost"
            label={t('demoReset')}
            onPress={() =>
              dispatch({ type: 'RESET_DEMO', now: Date.now(), roomAgeMs: DEFAULT_ROOM_AGE_MS, locale })
            }
            testID="demo_reset"
          />
        </View>
      </SectionCard>

      <SectionCard>
        <AppButton tone="ghost" label={`📜 ${t('licensesEntry')}`} onPress={onOpenLicenses} testID="open_licenses" />
        <MutedText>{t('aboutNote')}</MutedText>
        <Text style={styles.revenue}>{t('revenueNote')}</Text>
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
  langGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  langChip: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.card,
  },
  langChipActive: {
    backgroundColor: colors.teal,
    borderColor: colors.teal,
  },
  langText: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.teal,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  buttonRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  revenue: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.teal,
  },
});
