import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { ModalSheet } from '../components/ModalSheet';
import { AppButton, Badge, MutedText, SectionCard } from '../components/ui';
import { FONT_OPTIONS } from '../domain/fonts';
import { OFL_1_1_TEXT } from '../domain/ofl';
import { useI18n } from '../i18n';
import { colors } from '../theme';

/** 오픈소스 라이선스 고지 (SIL OFL 1.1 · 폰트 5종 + OFL 전문) */
export function LicenseModal({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { t } = useI18n();
  return (
    <ModalSheet
      visible={visible}
      title={t('licensesTitle')}
      onClose={onClose}
      closeLabel={t('close')}
      testID="license_modal"
      footer={<AppButton label={t('close')} onPress={onClose} tone="primary" style={{ flex: 1 }} />}
    >
      <MutedText>{t('licensesIntro')}</MutedText>

      {FONT_OPTIONS.map((font) => (
        <SectionCard key={font.id}>
          <View style={styles.rowBetween}>
            <Text style={styles.fontLabel}>{font.label}</Text>
            <Badge label={font.license} bg={colors.mint} fg={colors.teal} />
          </View>
          <Text style={styles.copyright}>{font.copyright}</Text>
          <MutedText>{t('sourceUrl', { url: font.source })}</MutedText>
          <MutedText>{t('bundledPath', { path: font.licenseFile })}</MutedText>
        </SectionCard>
      ))}

      <SectionCard>
        <Text style={styles.oflTitle}>{t('oflFullTitle')}</Text>
        <Text selectable style={styles.oflText}>
          {OFL_1_1_TEXT}
        </Text>
      </SectionCard>
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  fontLabel: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.text,
  },
  copyright: {
    fontSize: 12,
    color: colors.text,
    lineHeight: 17,
  },
  oflTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.deepTeal,
    marginBottom: 6,
  },
  oflText: {
    fontSize: 11,
    lineHeight: 16,
    color: colors.muted,
  },
});
