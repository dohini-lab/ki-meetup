import React, { forwardRef, useImperativeHandle, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputInstance,
  type TextInputSelectionChangeEvent,
} from 'react-native';

import { EMOTIONS } from '../domain/emotions';
import {
  applyMention,
  filterMentionCandidates,
  getMentionQuery,
  resolveResponders,
} from '../domain/mentions';
import { getToolAiCreditCost } from '../domain/pricing';
import { REPLY_LENGTHS } from '../domain/replyLength';
import type { EmotionId } from '../domain/types';
import { useI18n } from '../i18n';
import { useRoom } from '../state/RoomContext';
import { colors, radii, SYSTEM_FONT } from '../theme';
import { Avatar } from './Avatar';
import { AppButton } from './ui';

export interface ComposerHandle {
  /** `@이름 `을 입력창 맨 앞에 넣고 포커스 (결과물 카드의 "수정 요청"에서 사용) */
  insertMention: (name: string) => void;
  focus: () => void;
}

export const Composer = forwardRef<ComposerHandle, { onViewPlans: () => void }>(function Composer(
  { onViewPlans },
  ref,
) {
  const { t, locale } = useI18n();
  const { members, me, room, trial, sendMessage, setEmotion, setReplyLength } = useRoom();
  const [text, setText] = useState('');
  const [caret, setCaret] = useState(0);
  const [selectedEmotion, setSelectedEmotion] = useState<EmotionId | undefined>(undefined);
  const inputRef = useRef<TextInputInstance>(null);

  useImperativeHandle(ref, () => ({
    insertMention: (name: string) => {
      setText((prev) => {
        const base = prev.trim().length > 0 ? prev : '';
        const next = `@${name} ${base}`;
        setCaret(name.length + 2);
        return next;
      });
      inputRef.current?.focus();
    },
    focus: () => inputRef.current?.focus(),
  }));

  const mentionQuery = useMemo(() => getMentionQuery(text, caret), [text, caret]);
  const candidates = useMemo(
    () => (mentionQuery ? filterMentionCandidates(members, mentionQuery.query, locale) : []),
    [mentionQuery, members, locale],
  );

  const responderPreview = useMemo(() => {
    if (text.trim().length === 0) return null;
    const result = resolveResponders(text, members, locale);
    const names = result.responderIds
      .map((id) => members.find((m) => m.id === id)?.name)
      .filter((n): n is string => Boolean(n));
    const toolNames = result.toolRunIds
      .map((id) => members.find((m) => m.id === id))
      .filter((m): m is NonNullable<typeof m> => Boolean(m));
    const toolCredits = toolNames.reduce((sum, m) => sum + getToolAiCreditCost(m), 0);

    if (result.mode === 'all') return { main: t('responderPreviewAll'), tool: null as string | null };
    if (result.mode === 'natural') return { main: t('responderPreviewNatural'), tool: null as string | null };
    if (result.mode === 'none') return { main: t('responderPreviewNone'), tool: null as string | null };
    const main = names.length > 0 ? t('responderPreviewTargeted', { names: names.join(', ') }) : null;
    const tool =
      toolNames.length > 0
        ? t('responderPreviewTool', { names: toolNames.map((m) => m.name).join(', '), credits: toolCredits })
        : null;
    return { main, tool };
  }, [text, members, locale, t]);

  const onSelectionChange = (e: TextInputSelectionChangeEvent) => {
    setCaret(e.nativeEvent.selection.end);
  };

  const pickCandidate = (label: string) => {
    const result = applyMention(text, caret, label);
    setText(result.text);
    setCaret(result.caret);
    inputRef.current?.focus();
  };

  const toggleEmotion = (id: EmotionId) => {
    setEmotion(me.id, id);
    setSelectedEmotion((prev) => (prev === id ? undefined : id));
  };

  const canSend = !trial.expired && text.trim().length > 0;
  const submit = () => {
    if (!canSend) return;
    sendMessage(text, locale, selectedEmotion);
    setText('');
    setCaret(0);
    setSelectedEmotion(undefined);
    inputRef.current?.focus();
  };

  if (trial.expired) {
    return (
      <View style={styles.readOnlyBox} testID="composer_readonly">
        <Text style={styles.readOnlyText}>🔒 {t('readOnlyPlaceholder')}</Text>
        <AppButton small label={t('viewPlans')} onPress={onViewPlans} tone="coral" />
      </View>
    );
  }

  return (
    <View style={styles.wrap} testID="composer">
      {/* 답변 길이 선택: 절약형(한 줄로 짧게) / 일반형(보통 길이) */}
      <View style={styles.replyLengthRow}>
        <Text style={styles.replyLengthLabel}>📏 {t('replyLengthLabel')}</Text>
        <View style={styles.replySegmentGroup} testID="composer_reply_length">
          {REPLY_LENGTHS.map((length) => {
            const active = room.replyLength === length;
            return (
              <Pressable
                key={length}
                testID={`composer_reply_${length}`}
                onPress={() => setReplyLength(length)}
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
                accessibilityLabel={t(length === 'concise' ? 'replyLengthConcise' : 'replyLengthNormal')}
                style={[styles.replySegment, active && styles.replySegmentActive]}
              >
                <Text style={[styles.replySegmentText, active && styles.replySegmentTextActive]}>
                  {length === 'concise' ? '⚡ ' : '💬 '}
                  {t(length === 'concise' ? 'replyLengthConcise' : 'replyLengthNormal')}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={styles.replyLengthHint}>
          {room.replyLength === 'concise' ? t('replyLengthConciseHint') : t('replyLengthNormalHint')}
        </Text>
      </View>

      {/* 6종 감정 칩 */}
      <View style={styles.emotionHeader}>
        <Text style={styles.emotionLabel}>{t('emotionRowLabel')}</Text>
        <Text style={styles.mentionHint}>{t('mentionHint')}</Text>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
        {EMOTIONS.map((em) => {
          const active = selectedEmotion === em.id;
          return (
            <Pressable
              key={em.id}
              onPress={() => toggleEmotion(em.id)}
              accessibilityRole="button"
              accessibilityLabel={t(`emotion_${em.id}` as 'emotion_happy')}
              style={[styles.emotionChip, active && { backgroundColor: `${em.color}26`, borderColor: em.color }]}
            >
              <Text style={styles.emotionEmoji}>{em.emoji}</Text>
              <Text style={[styles.emotionText, active && { color: em.color, fontWeight: '800' }]}>
                {t(`emotion_${em.id}` as 'emotion_happy')}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* @멘션 자동완성 팝업 */}
      {mentionQuery && candidates.length > 0 ? (
        <View style={styles.mentionPanel} testID="mention_panel">
          <Text style={styles.mentionPanelTitle}>@ {t('participants')}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.mentionRow}>
            {candidates.map((c) => (
              <Pressable
                key={c.id}
                onPress={() => pickCandidate(c.name)}
                accessibilityRole="button"
                accessibilityLabel={`@${c.name}`}
                style={styles.mentionChip}
              >
                <Avatar uri={c.avatarUri} ring={c.avatarRing} size={26} showAddBadge={false} testID={`mention_avatar_${c.id}`} />
                <Text style={styles.mentionChipText}>@{c.name}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      ) : null}

      {responderPreview && (responderPreview.main || responderPreview.tool) ? (
        <View style={styles.previewBox}>
          {responderPreview.main ? <Text style={styles.previewText}>{responderPreview.main}</Text> : null}
          {responderPreview.tool ? (
            <Text style={[styles.previewText, { color: colors.gold }]}>{responderPreview.tool}</Text>
          ) : null}
        </View>
      ) : null}

      <View style={styles.inputRow}>
        <TextInput
          ref={inputRef}
          testID="composer_input"
          value={text}
          onChangeText={(v) => {
            setText(v);
            setCaret(v.length);
          }}
          onSelectionChange={onSelectionChange}
          placeholder={t('composerPlaceholder')}
          placeholderTextColor={colors.muted}
          multiline
          style={styles.input}
          textAlignVertical="top"
        />
        <Pressable
          testID="composer_send"
          onPress={submit}
          disabled={!canSend}
          accessibilityRole="button"
          accessibilityLabel={t('send')}
          style={[styles.sendBtn, !canSend && { opacity: 0.4 }]}
        >
          <Text style={styles.sendText}>{t('send')} ➤</Text>
        </Pressable>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: {
    backgroundColor: colors.card,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 10,
    gap: 8,
  },
  replyLengthRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    backgroundColor: colors.cream,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 9,
    paddingVertical: 7,
  },
  replyLengthLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.muted,
  },
  replySegmentGroup: {
    flexDirection: 'row',
    backgroundColor: colors.mintSoft,
    borderRadius: radii.pill,
    padding: 2,
    gap: 2,
  },
  replySegment: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.pill,
  },
  replySegmentActive: {
    backgroundColor: colors.teal,
  },
  replySegmentText: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.teal,
  },
  replySegmentTextActive: {
    color: colors.white,
  },
  replyLengthHint: {
    marginLeft: 'auto',
    flexShrink: 1,
    fontSize: 10,
    fontWeight: '700',
    color: colors.muted,
  },
  emotionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  emotionLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.muted,
  },
  mentionHint: {
    fontSize: 10,
    color: colors.muted,
  },
  chipRow: {
    gap: 6,
    paddingRight: 4,
  },
  emotionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: radii.pill,
    backgroundColor: colors.mintSoft,
    borderWidth: 1,
    borderColor: colors.mint,
  },
  emotionEmoji: {
    fontSize: 14,
  },
  emotionText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.teal,
  },
  mentionPanel: {
    backgroundColor: colors.mintSoft,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    padding: 8,
    gap: 6,
  },
  mentionPanelTitle: {
    fontSize: 10,
    fontWeight: '800',
    color: colors.muted,
  },
  mentionRow: {
    gap: 6,
  },
  mentionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.card,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.border,
    paddingLeft: 4,
    paddingRight: 9,
    paddingVertical: 3,
  },
  mentionChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.teal,
  },
  previewBox: {
    backgroundColor: '#F3FAF7',
    borderRadius: radii.sm,
    paddingHorizontal: 9,
    paddingVertical: 6,
    gap: 2,
    borderWidth: 1,
    borderColor: colors.mint,
  },
  previewText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.teal,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
  },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 96,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.cream,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: colors.text,
    fontFamily: SYSTEM_FONT,
  },
  sendBtn: {
    backgroundColor: colors.teal,
    borderRadius: radii.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendText: {
    color: colors.white,
    fontWeight: '800',
    fontSize: 13,
  },
  readOnlyBox: {
    backgroundColor: colors.dangerSoft,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: '#F2C4BF',
    padding: 14,
    gap: 10,
    alignItems: 'center',
  },
  readOnlyText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.danger,
    textAlign: 'center',
  },
});
