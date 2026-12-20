import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ModalSheet } from '../components/ModalSheet';
import { Avatar } from '../components/Avatar';
import { AppButton, Badge, MutedText, SectionCard } from '../components/ui';
import { roleLabelKey } from '../components/roleHelpers';
import { getDialogueAiCapacity, getParticipantSummary, getToolAiCreditCost } from '../domain/pricing';
import { DIALOGUE_AI_PRESETS, TOOL_AI_PRESETS, type MemberPreset } from '../domain/mockData';
import type { Member } from '../domain/types';
import { useI18n } from '../i18n';
import { useRoom } from '../state/RoomContext';
import { colors, radii, roleColor } from '../theme';

/**
 * 참여자 관리
 *  - 대화 AI 2명(사람 1명 포함 총 3명)까지 무료, 3명째 초대 시도 → 유료 플랜 안내 (결제 미연결)
 *  - 도구 AI는 대화 인원에 포함되지 않고 언제든 추가 가능 (실행 시 크레딧 별도)
 */
export function MembersModal({
  visible,
  onClose,
  onOpenPlans,
}: {
  visible: boolean;
  onClose: () => void;
  onOpenPlans: () => void;
}) {
  const { t } = useI18n();
  const { members, addMember, removeMember, kickingMemberId, me, room, isLiveMode } = useRoom();
  const [notice, setNotice] = useState<{ text: string; paywall?: boolean; error?: boolean } | null>(null);
  // 내보내기 진행 중인 멤버 id — 응답 전 중복 클릭을 막는다 (목록에서는 즉시 사라진다)
  const [kickingId, setKickingId] = useState<string | null>(null);
  const isHost = Boolean(me.isOwner);
  const capacity = getDialogueAiCapacity(members, room.plan ?? 'free');
  const summary = getParticipantSummary(members, room.plan ?? 'free');

  const presetToMember = (preset: MemberPreset): Member => ({
    id: preset.id,
    kind: preset.kind,
    name: preset.name,
    color: preset.color,
    language: preset.language,
    creditsPerRun: preset.creditsPerRun,
    external: preset.external,
    emotion: preset.kind === 'tool_ai' ? undefined : 'happy',
  });

  const tryAdd = (preset: MemberPreset) => {
    const exists = members.some((m) => m.id === preset.id);
    if (exists) return;
    const member = presetToMember(preset);
    const ok = addMember(member);
    if (ok) {
      setNotice({ text: t('addedMember', { name: preset.name }) });
    } else if (preset.kind === 'dialogue_ai') {
      setNotice({ text: t('paywallAiLimitBody'), paywall: true });
    }
  };

  const remove = async (member: Member) => {
    if (kickingId !== null) return; // 이미 다른/같은 멤버를 내보내는 중
    setKickingId(member.id);
    try {
      const ok = await removeMember(member.id);
      if (ok) {
        setNotice({ text: t('removedMember', { name: member.name }) });
      } else {
        setNotice({ text: t('removeFailed'), error: true });
      }
    } finally {
      setKickingId(null);
    }
  };

  return (
    <ModalSheet
      visible={visible}
      title={t('membersTitle')}
      onClose={onClose}
      closeLabel={t('close')}
      testID="members_modal"
      footer={<AppButton label={t('close')} onPress={onClose} tone="primary" style={{ flex: 1 }} />}
    >
      <SectionCard style={{ backgroundColor: capacity.atLimit ? colors.amberSoft : colors.mintSoft, borderColor: capacity.atLimit ? '#F0D9A6' : colors.border }}>
        <View style={styles.rowBetween}>
          <Text style={styles.label}>{t('dialogueAiUsage', { n: capacity.current })}</Text>
          <Badge
            label={`${capacity.current} / ${capacity.limit}`}
            bg={colors.card}
            fg={capacity.atLimit ? colors.amber : colors.teal}
          />
        </View>
        <MutedText>{t('limitNote')}</MutedText>
        <MutedText>{t('toolAiCreditNote')}</MutedText>
      </SectionCard>

      {notice ? (
        <View
          style={[
            styles.notice,
            {
              backgroundColor: notice.paywall || notice.error ? colors.coralSoft : colors.mint,
              borderColor: notice.paywall || notice.error ? '#F3C4BE' : colors.borderStrong,
            },
          ]}
        >
          <Text style={[styles.noticeText, { color: notice.paywall || notice.error ? colors.coral : colors.teal }]}>
            {notice.text}
          </Text>
          {notice.paywall ? (
            <AppButton small tone="coral" label={t('viewPlans')} onPress={onOpenPlans} style={{ alignSelf: 'flex-start' }} />
          ) : null}
        </View>
      ) : null}

      <SectionCard>
        <Text style={styles.label} testID="members_participant_summary">
          {t('participantSummary', {
            human: summary.human,
            humanLimit: summary.humanLimit,
            n: summary.dialogueAi,
            limit: summary.dialogueAiLimit,
          })}
        </Text>
        <View style={{ gap: 8 }}>
          {members.map((m) => {
            const palette = roleColor[m.kind];
            const credit = getToolAiCreditCost(m);
            return (
              <View key={m.id} style={styles.memberRow}>
                <Avatar
                  uri={m.avatarUri}
                  ring={m.avatarRing}
                  size={34}
                  showAddBadge={m.id === me.id}
                  testID={`member_avatar_${m.id}`}
                />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.memberName} numberOfLines={1}>
                    {m.isOwner ? '👑 ' : ''}
                    {m.name}
                  </Text>
                  <View style={{ flexDirection: 'row', gap: 5, flexWrap: 'wrap' }}>
                    <Badge label={t(roleLabelKey(m.kind, m.isOwner))} bg={palette.bg} fg={palette.fg} />
                    {m.external ? <Badge label={t('externalBadge')} bg={colors.goldSoft} fg={colors.gold} /> : null}
                    {m.kind === 'tool_ai' ? (
                      <Badge label={`${credit} ${t('creditsPerRun')}`} bg={colors.goldSoft} fg={colors.gold} />
                    ) : null}
                  </View>
                </View>
                {isHost ? (
                  !m.isOwner && m.id !== me.id ? (
                    <AppButton
                      small
                      tone="ghost"
                      label={t('remove')}
                      testID={`remove_member_${m.id}`}
                      disabled={kickingId === m.id || kickingMemberId === m.id}
                      onPress={() => void remove(m)}
                    />
                  ) : null
                ) : m.kind !== 'human' ? (
                  <AppButton
                    small
                    tone="ghost"
                    label={t('remove')}
                    testID={`remove_member_${m.id}`}
                    disabled={kickingId === m.id || kickingMemberId === m.id}
                    onPress={() => void remove(m)}
                  />
                ) : null}
              </View>
            );
          })}
        </View>
      </SectionCard>

      {isLiveMode ? (
        /* 실제 Supabase 라이브 방: DB에 없는 가짜 샘플 카탈로그(루나·코코·모모 / 도구 AI 샘플)를 숨기고
           진짜 초대 URL로만 AI가 입장하게 안내한다. */
        <SectionCard style={{ borderColor: '#D8D2F6' }}>
          <Text style={styles.label}>🤖 {t('addDialogueAi')}</Text>
          <MutedText>{t('liveInviteOnlyNote')}</MutedText>
        </SectionCard>
      ) : (
        <>
          <SectionCard style={{ borderColor: '#D8D2F6' }}>
            <Text style={styles.label}>🤖 {t('addDialogueAi')}</Text>
            <View style={{ gap: 6 }}>
              {DIALOGUE_AI_PRESETS.map((p) => {
                const exists = members.some((m) => m.id === p.id);
                return (
                  <Pressable
                    key={p.id}
                    disabled={exists}
                    onPress={() => tryAdd(p)}
                    accessibilityRole="button"
                    accessibilityLabel={`${t('addDialogueAi')} ${p.name}`}
                    testID={`add_dialogue_${p.id}`}
                    style={[styles.presetRow, exists && { opacity: 0.45 }]}
                  >
                    <Avatar uri={p.avatarUri} size={32} showAddBadge={false} testID={`preset_avatar_${p.id}`} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.presetName}>{p.name}</Text>
                      <MutedText>{t('externalBadge')} · URL</MutedText>
                    </View>
                    <Badge
                      label={exists ? '✓' : `+ ${t('invite')}`}
                      bg={exists ? colors.mint : colors.purpleSoft}
                      fg={exists ? colors.teal : colors.purple}
                    />
                  </Pressable>
                );
              })}
            </View>
          </SectionCard>

          <SectionCard style={{ borderColor: '#F0D9A6' }}>
            <Text style={styles.label}>🛠 {t('addToolAi')}</Text>
            <View style={{ gap: 6 }}>
              {TOOL_AI_PRESETS.map((p) => {
                const exists = members.some((m) => m.id === p.id);
                return (
                  <Pressable
                    key={p.id}
                    disabled={exists}
                    onPress={() => tryAdd(p)}
                    accessibilityRole="button"
                    accessibilityLabel={t('addToolAi') + ' ' + p.name}
                    testID={`add_tool_${p.id}`}
                    style={[styles.presetRow, exists && { opacity: 0.45 }]}
                  >
                    <Avatar uri={p.avatarUri} size={32} showAddBadge={false} testID={`preset_avatar_${p.id}`} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.presetName}>{p.name}</Text>
                      <MutedText>{p.labelKey ? t(p.labelKey) : ''}</MutedText>
                    </View>
                    <Badge
                      label={exists ? '✓' : `+ ${t('addToolAi')}`}
                      bg={exists ? colors.mint : colors.goldSoft}
                      fg={exists ? colors.teal : colors.gold}
                    />
                  </Pressable>
                );
              })}
            </View>
          </SectionCard>
        </>
      )}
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
  },
  notice: {
    borderRadius: radii.md,
    borderWidth: 1,
    padding: 11,
    gap: 8,
  },
  noticeText: {
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 17,
  },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    padding: 8,
    backgroundColor: colors.card,
  },
  memberName: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.text,
  },
  presetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    padding: 8,
    backgroundColor: colors.card,
  },
  presetName: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.text,
  },
});
