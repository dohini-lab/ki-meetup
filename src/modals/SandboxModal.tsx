import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';

import { ModalSheet } from '../components/ModalSheet';
import { SandboxFrame } from '../components/SandboxFrame';
import type { SandboxMessage } from '../components/sandboxTypes';
import { AppButton, Badge, MutedText, SectionCard } from '../components/ui';
import type { Artifact } from '../domain/types';
import { useI18n } from '../i18n';
import { useRoom } from '../state/RoomContext';
import { colors, radii } from '../theme';

interface BridgeLog {
  id: number;
  type: string;
  detail: string;
}

/**
 * IT 결과물 샌드박스 "바로 실행" 미리보기
 *  - 격리 프레임(웹 iframe sandbox="allow-scripts" / 네이티브 WebView) 안에서만 실행
 *  - 허용 브릿지: ready · resize · saveResult
 */
export function SandboxModal({
  visible,
  artifact,
  onClose,
}: {
  visible: boolean;
  artifact: Artifact | undefined;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const { dispatch } = useRoom();
  const [logs, setLogs] = useState<BridgeLog[]>([]);
  const logSeq = useRef(0);
  const wasVisible = useRef(false);

  // 미리보기를 "열 때마다" 실행 횟수를 1 증가시키고 브릿지 로그를 초기화한다.
  // (artifact 객체는 실행/저장마다 새로 만들어지므로 열림 전환으로만 판단해야
  //  saveResult 직후 로그가 지워지거나 재실행 횟수가 누락되지 않는다)
  useEffect(() => {
    const openedNow = visible && !wasVisible.current;
    wasVisible.current = visible;
    if (openedNow && artifact) {
      dispatch({ type: 'MARK_ARTIFACT_RUN', artifactId: artifact.id });
      logSeq.current = 0;
      setLogs([]);
    }
  }, [visible, artifact, dispatch]);

  const appendLog = useCallback((type: string, payload?: Record<string, unknown>) => {
    logSeq.current += 1;
    const detail = payload ? JSON.stringify(payload).slice(0, 120) : '';
    setLogs((prev) => [{ id: logSeq.current, type, detail }, ...prev].slice(0, 6));
  }, []);

  const handleMessage = useCallback(
    (msg: SandboxMessage) => {
      if (!['ready', 'resize', 'saveResult'].includes(msg.type)) return;
      appendLog(msg.type, msg.payload);
      if (msg.type === 'saveResult' && artifact) {
        dispatch({ type: 'SAVE_ARTIFACT', artifactId: artifact.id, resultJson: JSON.stringify(msg.payload ?? {}) });
      }
    },
    [appendLog, artifact, dispatch],
  );

  const save = () => {
    if (!artifact) return;
    dispatch({ type: 'SAVE_ARTIFACT', artifactId: artifact.id, resultJson: JSON.stringify({ savedBy: 'user' }) });
    appendLog('saveResult', { savedBy: 'user' });
  };

  return (
    <ModalSheet
      visible={visible}
      title={`${t('sandboxTitle')}${artifact ? ` · ${artifact.title}` : ''}`}
      onClose={onClose}
      closeLabel={t('close')}
      testID="sandbox_modal"
      footer={
        <>
          <AppButton
            label={artifact?.saved ? `💾 ${t('sandboxSaved')}` : `💾 ${t('sandboxSave')}`}
            onPress={save}
            tone="primary"
            testID="sandbox_save"
            style={{ flex: 1.5 }}
          />
          <AppButton label={t('close')} onPress={onClose} tone="ghost" style={{ flex: 1 }} />
        </>
      }
    >
      <View style={styles.noteBox}>
        <Text style={styles.noteText}>🛡 {t('sandboxNote')}</Text>
        <Text style={styles.noteSub}>{t('sandboxBridgeNote')}</Text>
      </View>

      {artifact ? (
        <View style={styles.frameWrap}>
          {Platform.OS === 'web' ? (
            <SandboxFrame html={artifact.code} title={artifact.title} onMessage={handleMessage} />
          ) : (
            <View style={{ height: 420 }}>
              <SandboxFrame html={artifact.code} title={artifact.title} onMessage={handleMessage} />
            </View>
          )}
        </View>
      ) : null}

      <SectionCard>
        <View style={styles.rowBetween}>
          <Text style={styles.label}>{t('sandboxLogTitle')}</Text>
          <Badge
            label={artifact?.saved ? t('sandboxSaved') : `${artifact?.runCount ?? 0} runs`}
            bg={colors.purpleSoft}
            fg={colors.purple}
          />
        </View>
        {logs.length === 0 ? (
          <MutedText>{t('sandboxLoading')}</MutedText>
        ) : (
          logs.map((log) => (
            <Text key={log.id} style={styles.logLine} numberOfLines={2}>
              {log.type === 'ready' ? '🟢' : log.type === 'resize' ? '📐' : '💾'} {log.type}
              {log.detail ? ` ${log.detail}` : ''}
            </Text>
          ))
        )}
      </SectionCard>
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  noteBox: {
    backgroundColor: colors.mintSoft,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 10,
    gap: 4,
  },
  noteText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.teal,
    lineHeight: 17,
  },
  noteSub: {
    fontSize: 11,
    color: colors.muted,
  },
  frameWrap: {
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 4,
  },
  label: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.text,
  },
  logLine: {
    fontSize: 11,
    color: colors.muted,
    fontFamily: 'monospace',
    marginTop: 3,
  },
});
