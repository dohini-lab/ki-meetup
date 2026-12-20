import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';

import { ModalSheet } from '../components/ModalSheet';
import { AppButton, Badge, MutedText, SectionCard } from '../components/ui';
import {
  buildAiInviteUrl,
  buildExternalAiMember,
  buildHumanInviteUrl,
  nextExternalAiPreset,
  resolveInviteWebBase,
} from '../domain/invite';
import { DIALOGUE_AI_PRESETS } from '../domain/mockData';
import { useI18n } from '../i18n';
import { useRoom } from '../state/RoomContext';
import { colors, radii } from '../theme';

/**
 * URL 초대 링크 생성 · 입장 모달
 *  - 사람 초대 링크: 실제 라이브 URL ?room={shareCode} (웹은 현재 주소, 네이티브는 GitHub Pages)
 *  - 외부 AI 전용 참여 URL: 사람 초대 링크 + &as=ai&token=... (일회성 토큰 · 폐기/재발급)
 *  - "외부 AI 입장 시뮬레이션": URL을 받은 외부 AI가 방에 들어오는 흐름 체험
 *    → 대화 AI가 이미 2명이면 3명째 유료 플랜 안내 (결제 미연결)
 *    → **로컬 데모 모드에서만 노출**. 실제 Supabase 라이브 방에서는 가짜 샘플 AI가 실제 방에 들어오지 않도록 숨긴다.
 */
export function InviteModal({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { t } = useI18n();
  const { room, members, dispatch, addMember, isLiveMode } = useRoom();
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; tone: 'ok' | 'warn' } | null>(null);

  const webBase = resolveInviteWebBase();
  const humanUrl = buildHumanInviteUrl(room, webBase);
  const aiUrl = buildAiInviteUrl(room, webBase);

  const nextExternalPreset = useMemo(
    () => nextExternalAiPreset(members, DIALOGUE_AI_PRESETS),
    [members],
  );

  const copy = async (key: string, value: string) => {
    try {
      await Clipboard.setStringAsync(value);
    } catch {
      // 클립보드 미지원 환경은 복사 표시만 한다
    }
    setCopiedKey(key);
  };

  const simulateExternalAi = () => {
    if (room.aiInviteTokenRevoked) {
      setNotice({ text: t('tokenRevokedToast'), tone: 'warn' });
      return;
    }
    const member = buildExternalAiMember(
      nextExternalPreset,
      members.map((m) => m.id),
    );
    const added = addMember(member);
    if (added) {
      // 실제로 입장한 경우에만 일회성 토큰 사용 횟수를 차감(증가)한다
      dispatch({ type: 'CONSUME_AI_TOKEN' });
      setNotice({ text: t('joinedBanner', { name: member.name }), tone: 'ok' });
    } else {
      setNotice({ text: t('blockedPaidBanner'), tone: 'warn' });
    }
  };

  const revoke = () => {
    dispatch({ type: 'REVOKE_AI_TOKEN' });
    setNotice({ text: t('tokenRevokedToast'), tone: 'warn' });
  };

  const regenerate = () => {
    const random = Math.random().toString(36).slice(2, 10);
    const random2 = Math.random().toString(36).slice(2, 6);
    dispatch({ type: 'REGENERATE_AI_TOKEN', token: `ai_inv_${random}${random2}` });
    setNotice(null);
  };

  return (
    <ModalSheet visible={visible} title={t('inviteTitle')} onClose={onClose} closeLabel={t('close')} testID="invite_modal">
      <SectionCard>
        <Text style={styles.label}>👤 {t('humanLinkLabel')}</Text>
        <SelectableUrl value={humanUrl} />
        <MutedText>{t('humanLinkHint')}</MutedText>
        <AppButton
          small
          tone={copiedKey === 'human' ? 'subtle' : 'ghost'}
          label={copiedKey === 'human' ? t('copied') : `📋 ${t('copy')}`}
          onPress={() => copy('human', humanUrl)}
          style={{ alignSelf: 'flex-start' }}
        />
      </SectionCard>

      <SectionCard style={{ borderColor: '#D8D2F6' }}>
        <View style={styles.rowBetween}>
          <Text style={styles.label}>🤖 {t('aiLinkLabel')}</Text>
          <Badge
            label={room.aiInviteTokenRevoked ? t('tokenRevoked') : 'active'}
            bg={room.aiInviteTokenRevoked ? colors.dangerSoft : colors.purpleSoft}
            fg={room.aiInviteTokenRevoked ? colors.danger : colors.purple}
          />
        </View>
        <SelectableUrl value={aiUrl} tone="purple" />
        <MutedText>{t('aiLinkHint')}</MutedText>
        <MutedText>
          {room.aiInviteTokenRevoked
            ? t('tokenRevoked')
            : t('tokenActive', { n: room.aiInviteTokenUses })}
        </MutedText>
        <View style={styles.buttonRow}>
          <AppButton
            small
            tone={copiedKey === 'ai' ? 'subtle' : 'ghost'}
            label={copiedKey === 'ai' ? t('copied') : `📋 ${t('copy')}`}
            onPress={() => copy('ai', aiUrl)}
          />
          {room.aiInviteTokenRevoked ? (
            <AppButton small tone="ghost" label={`🔄 ${t('regenerateToken')}`} onPress={regenerate} />
          ) : (
            <AppButton small tone="coral" label={`⛔ ${t('revokeToken')}`} onPress={revoke} />
          )}
        </View>
      </SectionCard>

      {!isLiveMode ? (
        <SectionCard style={{ backgroundColor: colors.mintSoft }}>
          <Text style={styles.label}>✨ {t('simulateExternalAi')}</Text>
          <MutedText>{t('simulateHint')}</MutedText>
          <AppButton
            small
            tone="primary"
            label={`🤖 ${t('simulateExternalAi')} (${nextExternalPreset.name})`}
            onPress={simulateExternalAi}
            testID="simulate_external_ai"
            style={{ alignSelf: 'flex-start' }}
          />
        </SectionCard>
      ) : null}

      {notice ? (
        <View
          style={[
            styles.notice,
            {
              backgroundColor: notice.tone === 'ok' ? colors.mint : colors.amberSoft,
              borderColor: notice.tone === 'ok' ? colors.borderStrong : '#F0D9A6',
            },
          ]}
        >
          <Text style={[styles.noticeText, { color: notice.tone === 'ok' ? colors.teal : colors.amber }]}>
            {notice.text}
          </Text>
        </View>
      ) : null}

      <MutedText>
        {t('dialogueAiUsage', { n: members.filter((m) => m.kind === 'dialogue_ai').length })}
      </MutedText>
    </ModalSheet>
  );
}

function SelectableUrl({ value, tone = 'teal' }: { value: string; tone?: 'teal' | 'purple' }) {
  return (
    <Pressable style={[styles.urlBox, tone === 'purple' && { borderColor: '#D8D2F6', backgroundColor: colors.purpleSoft }]}>
      <Text
        selectable
        style={[styles.urlText, { color: tone === 'purple' ? '#3D328F' : colors.teal }]}
        numberOfLines={2}
      >
        {value}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  label: {
    fontSize: 14,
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
  urlBox: {
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.mintSoft,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  urlText: {
    fontSize: 12,
    fontWeight: '700',
  },
  buttonRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  notice: {
    borderRadius: radii.md,
    borderWidth: 1,
    padding: 11,
  },
  noticeText: {
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 17,
  },
});
