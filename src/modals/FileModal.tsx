import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { ModalSheet } from '../components/ModalSheet';
import { AppButton, Badge, MutedText, SectionCard } from '../components/ui';
import type { Artifact } from '../domain/types';
import { useI18n } from '../i18n';
import { colors, radii } from '../theme';

/** "파일 열기" — 결과물 원본 코드 보기 (샌드박스 밖에서는 실행하지 않음) */
export function FileModal({
  visible,
  artifact,
  onClose,
  onRun,
}: {
  visible: boolean;
  artifact: Artifact | undefined;
  onClose: () => void;
  onRun: () => void;
}) {
  const { t } = useI18n();
  const lineCount = artifact ? artifact.code.split('\n').length : 0;
  return (
    <ModalSheet
      visible={visible}
      title={`${t('fileModalTitle')}${artifact ? ` · ${artifact.title}` : ''}`}
      onClose={onClose}
      closeLabel={t('close')}
      testID="file_modal"
      footer={
        <>
          <AppButton label={`▶ ${t('runNow')}`} onPress={onRun} tone="primary" style={{ flex: 1.3 }} />
          <AppButton label={t('close')} onPress={onClose} tone="ghost" style={{ flex: 1 }} />
        </>
      }
    >
      <MutedText>{t('fileModalNote')}</MutedText>
      {artifact ? (
        <SectionCard>
          <View style={styles.rowBetween}>
            <Text style={styles.title}>{artifact.title}</Text>
            <Badge label={`${artifact.kind.toUpperCase()} · ${lineCount} lines`} bg={colors.purpleSoft} fg={colors.purple} />
          </View>
          <View style={styles.codeBox}>
            <Text selectable style={styles.codeText}>
              {artifact.code}
            </Text>
          </View>
        </SectionCard>
      ) : null}
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 8,
    flexWrap: 'wrap',
  },
  title: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.text,
  },
  codeBox: {
    backgroundColor: '#0F2E2A',
    borderRadius: radii.md,
    padding: 10,
  },
  codeText: {
    fontSize: 10.5,
    lineHeight: 15,
    color: '#D6F3EA',
    fontFamily: 'monospace',
  },
});
