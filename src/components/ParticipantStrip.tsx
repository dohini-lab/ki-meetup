import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { getEmotion } from '../domain/emotions';
import { getParticipantSummary, getToolAiCreditCost } from '../domain/pricing';
import type { Member } from '../domain/types';
import { useI18n } from '../i18n';
import { useRoom } from '../state/RoomContext';
import { colors, radii, roleColor } from '../theme';
import { roleLabelKey } from './roleHelpers';
import { Avatar } from './Avatar';
import { Badge } from './ui';

/**
 * 참여자 스트립 — 사람과 AI를 프로필/역할 배지로 구분
 *  - 사람: 민트 배지 · 대화 AI: 퍼플 배지 · 도구 AI: 골드 배지 + 크레딧 표기
 *  - 내 카드(방장)를 누르면 프로필 편집, 마지막 `＋` 카드는 참여자 관리
 */
export function ParticipantStrip({
  onPressMe,
  onManage,
}: {
  onPressMe: () => void;
  onManage: () => void;
}) {
  const { t } = useI18n();
  const { members, me, room } = useRoom();
  const summary = getParticipantSummary(members, room.plan ?? 'free');

  return (
    <View style={styles.wrap}>
      <View style={styles.headerRow}>
        <Text style={styles.title} testID="participant_summary">
          {t('participantSummary', {
            human: summary.human,
            humanLimit: summary.humanLimit,
            n: summary.dialogueAi,
            limit: summary.dialogueAiLimit,
          })}
        </Text>
        <Text style={styles.hint}>{t('aiAutoTurnNote')}</Text>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {members.map((m) => (
          <MemberCard key={m.id} member={m} isMe={m.id === me.id} onPressMe={onPressMe} />
        ))}
        <Pressable
          testID="open_members"
          onPress={onManage}
          accessibilityRole="button"
          accessibilityLabel={t('membersTitle')}
          style={({ pressed }) => [styles.addCard, pressed && { opacity: 0.75 }]}
        >
          <Text style={styles.addPlus}>＋</Text>
          <Text style={styles.addLabel} numberOfLines={2}>
            {t('membersTitle')}
          </Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

function MemberCard({
  member,
  isMe,
  onPressMe,
}: {
  member: Member;
  isMe: boolean;
  onPressMe: () => void;
}) {
  const { t } = useI18n();
  const palette = roleColor[member.kind];
  const emotion = getEmotion(member.emotion);
  const creditCost = getToolAiCreditCost(member);

  return (
    <Pressable
      disabled={!isMe}
      onPress={isMe ? onPressMe : undefined}
      accessibilityRole={isMe ? 'button' : undefined}
      accessibilityLabel={`${member.name} · ${t(roleLabelKey(member.kind, member.isOwner))}`}
      style={[styles.card, isMe && styles.cardMe]}
    >
      <View testID={isMe ? 'participant_me_avatar' : undefined} style={styles.avatarPress}>
        <Avatar
          uri={member.avatarUri}
          ring={member.avatarRing}
          size={40}
          emotionFace={emotion?.face}
          testID={`participant_avatar_${member.id}`}
        />
      </View>
      <Text style={styles.name} numberOfLines={1}>
        {member.isOwner ? '👑 ' : ''}
        {member.name}
      </Text>
      <Badge label={t(roleLabelKey(member.kind, member.isOwner))} bg={palette.bg} fg={palette.fg} />
      {member.kind === 'tool_ai' ? (
        <Text style={styles.credit}>{`${creditCost} ${t('creditsPerRun')}`}</Text>
      ) : null}
      {member.external ? (
        <Text style={styles.external} numberOfLines={1}>
          {t('externalBadge')}
        </Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 8,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  title: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.text,
  },
  hint: {
    fontSize: 11,
    color: colors.muted,
  },
  row: {
    gap: 8,
    paddingBottom: 2,
  },
  card: {
    width: 92,
    backgroundColor: colors.card,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 9,
    paddingHorizontal: 8,
    alignItems: 'center',
    gap: 5,
  },
  cardMe: {
    borderColor: colors.tealSoft,
    borderWidth: 2,
    backgroundColor: colors.mintSoft,
  },
  avatarPress: {
    borderRadius: 22,
  },
  name: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.text,
    maxWidth: '100%',
  },
  credit: {
    fontSize: 10,
    color: colors.gold,
    fontWeight: '700',
  },
  external: {
    fontSize: 10,
    color: colors.purple,
    fontWeight: '700',
  },
  addCard: {
    width: 86,
    minHeight: 104,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderStyle: 'dashed',
    backgroundColor: colors.mintSoft,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
    gap: 4,
  },
  addPlus: {
    fontSize: 22,
    color: colors.teal,
    fontWeight: '800',
  },
  addLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.teal,
    textAlign: 'center',
  },
});
