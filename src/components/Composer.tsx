import React, { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import {
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputInstance,
  type TextInputSelectionChangeEvent,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';

import {
  formatFileSize,
  MAX_ROOM_FILE_BYTES,
  resolveAttachmentKind,
  revokeObjectUrl,
} from '../domain/attachments';
import { EMOTIONS } from '../domain/emotions';
import {
  applyMention,
  filterMentionCandidates,
  getMentionQuery,
  resolveResponders,
} from '../domain/mentions';
import { scaleFontSize } from '../domain/fonts';
import { getToolAiCreditCost } from '../domain/pricing';
import type { EmotionId, MessageAttachment } from '../domain/types';
import { useI18n } from '../i18n';
import { pickFileFromDevice } from '../lib/attachFile';
import { useRoom } from '../state/RoomContext';
import { colors, radii, SYSTEM_FONT } from '../theme';
import { Avatar } from './Avatar';
import { AppButton } from './ui';

export interface ComposerHandle {
  /** `@이름 `을 입력창 맨 앞에 넣고 포커스 (결과물 카드의 "수정 요청"에서 사용) */
  insertMention: (name: string) => void;
  focus: () => void;
  /** 입력창 포커스 해제 — 채팅 말풍선 영역을 터치했을 때 자판을 내리는 데 사용 */
  blur: () => void;
}

/**
 * 글쓰기 도크 — 하나의 둥근 네모 박스 안에 입력칸과 툴바를 모두 넣은 컴팩트 구조
 *  - 위: 입력칸 + 전송 버튼
 *  - 아래(같은 박스 내부 하단 툴바): 답변 길이(⚡ 절약형/💬 일반형) · 감정 · @멘션 · 사진 · 파일
 *  - 감정 버튼을 누르면 바로 위에 6종 감정 줄이 열려 고를 수 있다
 *  - 사진(expo-image-picker) · 파일(<input type="file">)은 입력칸 안 첨부 칩으로 미리 보이고 전송 시 말풍선에 붙는다
 */
export const Composer = forwardRef<
  ComposerHandle,
  { onViewPlans: () => void; onFocusInput?: () => void }
>(function Composer({ onViewPlans, onFocusInput }, ref) {
  const { t, locale } = useI18n();
  const { members, me, room, trial, sendMessage, setEmotion, toggleReplyLength, lastSendError } = useRoom();
  const [text, setText] = useState('');
  const [caret, setCaret] = useState(0);
  const [selectedEmotion, setSelectedEmotion] = useState<EmotionId | undefined>(undefined);
  const [emotionOpen, setEmotionOpen] = useState(false);
  const [attachments, setAttachments] = useState<MessageAttachment[]>([]);
  const [attachError, setAttachError] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const sendErrorTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const attachSeqRef = useRef(0);
  const inputRef = useRef<TextInputInstance>(null);
  // 글씨 크기 4단계 — 입력창에도 즉시 반영. iOS Safari 자동 줌인 방지를 위해 16px 미만으로는 줄이지 않는다.
  const inputFontSize = Math.max(16, scaleFontSize(16, room.background.fontSize));
  const inputLineHeight = Math.max(22, scaleFontSize(22, room.background.fontSize));

  // 라이브 전송 실패(낙관적 메시지 롤백) 안내 — 4초 뒤 자동으로 사라진다
  useEffect(() => {
    if (!lastSendError) return;
    setSendError(t('sendFailed'));
    if (sendErrorTimerRef.current) clearTimeout(sendErrorTimerRef.current);
    sendErrorTimerRef.current = setTimeout(() => {
      sendErrorTimerRef.current = null;
      setSendError(null);
    }, 4000);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastSendError?.clientId, lastSendError?.at]);

  useEffect(() => {
    return () => {
      if (sendErrorTimerRef.current) {
        clearTimeout(sendErrorTimerRef.current);
        sendErrorTimerRef.current = null;
      }
    };
  }, []);

  const nextAttachmentId = () => {
    attachSeqRef.current += 1;
    return `att_${Date.now().toString(36)}_${attachSeqRef.current}`;
  };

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
    blur: () => inputRef.current?.blur(),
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
    // 자연 대화(멘션 없음)는 기본 동작이라 안내 줄을 띄우지 않는다 (입력창 높이 절약)
    if (result.mode === 'natural') return null;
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
    const next = selectedEmotion === id ? undefined : id;
    setEmotion(me.id, id);
    setSelectedEmotion(next);
    setEmotionOpen(false);
  };

  /** @ 버튼: 입력 끝에 `@`를 넣고 포커스해 참여자 후보 목록을 연다 */
  const insertMentionTrigger = () => {
    const base = text.length > 0 && !/\s$/.test(text) ? `${text} ` : text;
    const next = `${base}@`;
    setText(next);
    setCaret(next.length);
    setEmotionOpen(false);
    inputRef.current?.focus();
  };

  const addAttachments = (items: MessageAttachment[]) => {
    if (items.length === 0) return;
    setAttachError(null);
    setAttachments((prev) => [...prev, ...items]);
  };

  const removeAttachment = (id: string) => {
    // 전송 전 지운 첨부의 로컬 blob: 미리보기 URL은 바로 해제한다
    const target = attachments.find((a) => a.id === id);
    if (target) revokeObjectUrl(target.uri);
    setAttachments((prev) => prev.filter((a) => a.id !== id));
  };

  /** 📷 사진/동영상: 갤러리에서 사진 또는 동영상 고르기 (expo-image-picker) */
  const pickPhoto = async () => {
    setAttachError(null);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images', 'videos'],
        quality: 0.8,
      });
      if (!result.canceled && result.assets && result.assets[0]) {
        const asset = result.assets[0];
        const assetAny = asset as unknown as {
          fileName?: string | null;
          fileSize?: number | null;
          mimeType?: string | null;
          type?: string | null;
          file?: Blob | null;
        };
        const isVideoAsset =
          assetAny.type === 'video' || (assetAny.mimeType ?? '').toLowerCase().startsWith('video/');
        const fallbackName = isVideoAsset ? `video_${Date.now()}.mp4` : `photo_${Date.now()}.jpg`;
        const name = assetAny.fileName || fallbackName;
        const mimeType = assetAny.mimeType ?? (isVideoAsset ? 'video/mp4' : 'image/jpeg');
        const kind = resolveAttachmentKind(name, mimeType);
        const sizeBytes = assetAny.fileSize ?? 0;
        // 동영상은 50MB까지만 첨부할 수 있다 (Supabase room-files 버킷 상한과 동일)
        if (kind !== 'image' && sizeBytes > MAX_ROOM_FILE_BYTES) {
          setAttachError(t('attachmentTooLarge'));
          return;
        }
        addAttachments([
          {
            id: nextAttachmentId(),
            kind,
            name,
            mimeType,
            sizeBytes,
            uri: asset.uri,
            ...(assetAny.file ? { localFile: assetAny.file } : {}),
          },
        ]);
      }
    } catch {
      setAttachError(t('composerPhotoError'));
    }
  };

  /** 📎 파일: 웹은 <input type="file">, 네이티브는 미지원 안내 — 동영상(.mp4 · .mov · .webm)도 여기서 고를 수 있다 */
  const pickFile = async () => {
    setAttachError(null);
    try {
      const result = await pickFileFromDevice();
      if (result.status === 'unsupported') {
        setAttachError(t('composerFileUnsupported'));
        return;
      }
      if (result.status !== 'picked') return;
      const file = result.file;
      const kind = resolveAttachmentKind(file.name, file.mimeType);
      // 동영상·일반 파일은 50MB까지 (사진은 기존처럼 data URI 미리보기)
      if (kind !== 'image' && file.sizeBytes > MAX_ROOM_FILE_BYTES) {
        setAttachError(t('attachmentTooLarge'));
        return;
      }
      addAttachments([
        {
          id: nextAttachmentId(),
          kind,
          name: file.name,
          mimeType: file.mimeType,
          sizeBytes: file.sizeBytes,
          uri: file.uri,
          ...(file.localFile ? { localFile: file.localFile } : {}),
        },
      ]);
    } catch {
      setAttachError(t('composerFileUnsupported'));
    }
  };

  const canSend = !trial.expired && (text.trim().length > 0 || attachments.length > 0);

  const submit = () => {
    if (!canSend) return;
    sendMessage(text, locale, selectedEmotion, attachments.length > 0 ? attachments : undefined);
    setText('');
    setCaret(0);
    setSelectedEmotion(undefined);
    setAttachments([]);
    setAttachError(null);
    setEmotionOpen(false);
    // 카톡처럼 전송 뒤에도 입력창 포커스를 유지해 다음 메시지를 바로 이어서 입력할 수 있게 한다.
    // (자판은 사용자가 위쪽 채팅 말풍선 영역을 터치할 때 MainScreen에서 내린다)
    inputRef.current?.focus();
  };

  // 웹/iOS Safari: 전송 버튼을 눌러도 입력창 포커스가 빠지지 않게 mousedown 기본 동작(포커스 이동)을 막는다
  const keepFocusOnMouseDown =
    Platform.OS === 'web'
      ? ({ onMouseDown: (e: { preventDefault?: () => void }) => e.preventDefault?.() } as object)
      : {};

  if (trial.expired) {
    return (
      <View style={styles.readOnlyBox} testID="composer_readonly">
        <Text style={styles.readOnlyText}>🔒 {t('readOnlyPlaceholder')}</Text>
        <AppButton small label={t('viewPlans')} onPress={onViewPlans} tone="coral" />
      </View>
    );
  }

  const selectedEmotionInfo = EMOTIONS.find((e) => e.id === selectedEmotion);

  return (
    <View style={styles.wrap} testID="composer">
      {/* 감정 버튼을 누르면 바로 위에 열리는 6종 감정 줄 */}
      {emotionOpen ? (
        <View style={styles.popover} testID="composer_emotion_popover">
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.popoverRow}>
            {EMOTIONS.map((em) => {
              const active = selectedEmotion === em.id;
              return (
                <Pressable
                  key={em.id}
                  testID={`composer_emotion_${em.id}`}
                  onPress={() => toggleEmotion(em.id)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={t(`emotion_${em.id}` as 'emotion_happy')}
                  style={[
                    styles.emotionChip,
                    active && { backgroundColor: `${em.color}26`, borderColor: em.color },
                  ]}
                >
                  <Text style={styles.emotionEmoji}>{em.emoji}</Text>
                  <Text style={[styles.emotionText, active && { color: em.color, fontWeight: '800' }]}>
                    {t(`emotion_${em.id}` as 'emotion_happy')}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      ) : null}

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
                <Avatar uri={c.avatarUri} ring={c.avatarRing} size={24} showAddBadge={false} testID={`mention_avatar_${c.id}`} />
                <Text style={styles.mentionChipText}>@{c.name}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      ) : null}

      {responderPreview && (responderPreview.main || responderPreview.tool) ? (
        <View style={styles.previewBox} testID="composer_responder_preview">
          {responderPreview.main ? <Text style={styles.previewText}>{responderPreview.main}</Text> : null}
          {responderPreview.tool ? (
            <Text style={[styles.previewText, { color: colors.gold }]}>{responderPreview.tool}</Text>
          ) : null}
        </View>
      ) : null}

      {/* 첨부 전 미리보기 칩 (사진 썸네일 · 파일명/크기 + ✕) */}
      {attachments.length > 0 ? (
        <View style={styles.attachRow} testID="composer_attachment_chips">
          {attachments.map((att) => (
            <View
              key={att.id}
              testID={`composer_attachment_chip_${att.id}`}
              accessibilityLabel={
                att.kind === 'image'
                  ? t('attachmentPhotoLabel')
                  : att.kind === 'video'
                    ? t('attachmentVideoLabel')
                    : t('attachmentFileLabel')
              }
              style={styles.attachChip}
            >
              {att.kind === 'image' && att.uri ? (
                <Image
                  testID={`composer_attachment_thumb_${att.id}`}
                  source={{ uri: att.uri }}
                  resizeMode="cover"
                  style={styles.attachThumb}
                />
              ) : (
                <Text style={styles.attachChipIcon}>{att.kind === 'video' ? '🎬' : '📎'}</Text>
              )}
              <View style={styles.attachChipInfo}>
                <Text style={styles.attachChipName} numberOfLines={1}>
                  {att.name}
                </Text>
                <Text style={styles.attachChipSize}>
                  {att.kind === 'image'
                    ? t('attachmentPhotoLabel')
                    : att.kind === 'video'
                      ? `${t('attachmentVideoLabel')} · ${formatFileSize(att.sizeBytes)}`
                      : formatFileSize(att.sizeBytes)}
                </Text>
              </View>
              <Pressable
                testID={`composer_attachment_remove_${att.id}`}
                onPress={() => removeAttachment(att.id)}
                accessibilityRole="button"
                accessibilityLabel={t('attachmentRemove')}
                hitSlop={8}
                style={styles.attachRemoveBtn}
              >
                <Text style={styles.attachRemoveText}>✕</Text>
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}

      {attachError ? (
        <Text style={styles.attachError} testID="composer_attach_error">
          {attachError}
        </Text>
      ) : null}

      {sendError ? (
        <Text style={styles.attachError} testID="composer_send_error" accessibilityLiveRegion="polite">
          {sendError}
        </Text>
      ) : null}

      {/* 입력칸 + 전송 — 입력칸 래퍼에 flex:1 · minWidth:0을 줘 전송 버튼이 오른쪽으로 삐져나가지 않게 한다 */}
      <View style={styles.inputRow}>
        <View style={styles.inputWrap}>
          <TextInput
            ref={inputRef}
            testID="composer_input"
            value={text}
            onChangeText={(v) => {
              setText(v);
              setCaret(v.length);
            }}
            onSelectionChange={onSelectionChange}
            onFocus={() => onFocusInput?.()}
            placeholder={t('composerPlaceholder')}
            placeholderTextColor={colors.muted}
            multiline
            numberOfLines={1}
            style={[styles.input, { fontSize: inputFontSize, lineHeight: inputLineHeight }]}
            textAlignVertical="center"
          />
        </View>
        <Pressable
          testID="composer_send"
          {...keepFocusOnMouseDown}
          onPress={submit}
          disabled={!canSend}
          accessibilityRole="button"
          accessibilityLabel={t('send')}
          style={[styles.sendBtn, !canSend && { opacity: 0.4 }]}
        >
          <Text style={styles.sendText} numberOfLines={1}>
            {t('send')} ➤
          </Text>
        </Pressable>
      </View>

      {/* 같은 글쓰기 박스 내부 하단 툴바: 절대 2줄로 줄바꿈되지 않는 슬림 네모 버튼 5개 */}
      <View style={styles.toolbar} testID="composer_toolbar">
        <Pressable
          testID="composer_reply_toggle"
          onPress={toggleReplyLength}
          accessibilityRole="button"
          accessibilityLabel={`${t('replyLengthLabel')}: ${
            room.replyLength === 'concise' ? t('replyLengthConcise') : t('replyLengthNormal')
          }`}
          style={[styles.squareBtn, styles.replyToggle, room.replyLength === 'concise' && styles.squareBtnActive]}
        >
          <Text
            style={[styles.squareBtnText, room.replyLength === 'concise' && styles.squareBtnTextActive]}
            numberOfLines={1}
          >
            {room.replyLength === 'concise'
              ? `⚡ ${t('replyLengthConciseShort')}`
              : `💬 ${t('replyLengthNormalShort')}`}
          </Text>
        </Pressable>

        <Pressable
          testID="composer_emotion_button"
          onPress={() => setEmotionOpen((v) => !v)}
          accessibilityRole="button"
          accessibilityState={{ expanded: emotionOpen, selected: Boolean(selectedEmotionInfo) }}
          accessibilityLabel={t('emotionRowLabel')}
          style={[
            styles.squareBtn,
            selectedEmotionInfo && { borderColor: selectedEmotionInfo.color, backgroundColor: `${selectedEmotionInfo.color}1F` },
          ]}
        >
          <Text
            style={[styles.squareBtnText, selectedEmotionInfo && { color: selectedEmotionInfo.color }]}
            numberOfLines={1}
          >
            {selectedEmotionInfo
              ? `${selectedEmotionInfo.emoji} ${t(`emotion_${selectedEmotionInfo.id}` as 'emotion_happy')}`
              : `😄 ${t('composerEmotionButton')}`}
          </Text>
        </Pressable>

        <Pressable
          testID="composer_mention_button"
          onPress={insertMentionTrigger}
          accessibilityRole="button"
          accessibilityLabel={t('composerMentionButton')}
          style={styles.squareBtn}
        >
          <Text style={styles.squareBtnText} numberOfLines={1}>
            @ {t('composerMentionButton')}
          </Text>
        </Pressable>

        <Pressable
          testID="composer_photo_button"
          onPress={pickPhoto}
          accessibilityRole="button"
          accessibilityLabel={t('composerPhotoButton')}
          style={styles.squareBtn}
        >
          <Text style={styles.squareBtnText} numberOfLines={1}>
            📷 {t('composerPhotoButton')}
          </Text>
        </Pressable>

        <Pressable
          testID="composer_file_button"
          onPress={pickFile}
          accessibilityRole="button"
          accessibilityLabel={t('composerFileButton')}
          style={styles.squareBtn}
        >
          <Text style={styles.squareBtnText} numberOfLines={1}>
            📎 {t('composerFileButton')}
          </Text>
        </Pressable>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: {
    width: '100%',
    maxWidth: '100%',
    minWidth: 0,
    overflow: 'hidden',
    backgroundColor: colors.card,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    padding: 7,
    gap: 5,
  },
  popover: {
    width: '100%',
    maxWidth: '100%',
    minWidth: 0,
    backgroundColor: colors.mintSoft,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 5,
  },
  popoverRow: {
    gap: 5,
  },
  emotionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radii.sm,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.mint,
  },
  emotionEmoji: {
    fontSize: 13,
  },
  emotionText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.teal,
  },
  mentionPanel: {
    width: '100%',
    maxWidth: '100%',
    minWidth: 0,
    backgroundColor: colors.mintSoft,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    padding: 6,
    gap: 4,
  },
  mentionPanelTitle: {
    fontSize: 10,
    fontWeight: '800',
    color: colors.muted,
  },
  mentionRow: {
    gap: 5,
  },
  mentionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.card,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.border,
    paddingLeft: 3,
    paddingRight: 8,
    paddingVertical: 2,
  },
  mentionChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.teal,
  },
  previewBox: {
    backgroundColor: '#F3FAF7',
    borderRadius: radii.sm,
    paddingHorizontal: 8,
    paddingVertical: 4,
    gap: 2,
    borderWidth: 1,
    borderColor: colors.mint,
  },
  previewText: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.teal,
  },
  attachRow: {
    maxWidth: '100%',
    minWidth: 0,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 5,
  },
  attachChip: {
    maxWidth: '100%',
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.cream,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    paddingLeft: 4,
    paddingRight: 3,
    paddingVertical: 3,
  },
  attachThumb: {
    width: 28,
    height: 28,
    borderRadius: 6,
    backgroundColor: colors.mintSoft,
  },
  attachChipIcon: {
    fontSize: 14,
    marginLeft: 2,
  },
  attachChipInfo: {
    maxWidth: 150,
  },
  attachChipName: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.text,
  },
  attachChipSize: {
    fontSize: 9,
    fontWeight: '700',
    color: colors.muted,
  },
  attachRemoveBtn: {
    width: 22,
    height: 22,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.mintSoft,
  },
  attachRemoveText: {
    fontSize: 11,
    fontWeight: '900',
    color: colors.teal,
  },
  attachError: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.danger,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 6,
    width: '100%',
  },
  inputWrap: {
    flex: 1,
    minWidth: 0,
  },
  input: {
    width: '100%',
    minHeight: 36,
    maxHeight: 96,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.cream,
    paddingHorizontal: 10,
    paddingVertical: 6,
    // iOS Safari 자동 줌인 방지: 입력창 글자 16px 이상
    fontSize: 16,
    lineHeight: 22,
    color: colors.text,
    fontFamily: SYSTEM_FONT,
  },
  sendBtn: {
    flexShrink: 0,
    backgroundColor: colors.teal,
    borderRadius: radii.md,
    paddingHorizontal: 10,
    paddingVertical: 8,
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendText: {
    color: colors.white,
    fontWeight: '800',
    fontSize: 13,
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'nowrap',
    gap: 4,
    width: '100%',
    maxWidth: '100%',
    minWidth: 0,
    overflow: 'hidden',
  },
  replyToggle: {
    minWidth: 58,
  },
  squareBtn: {
    flexShrink: 1,
    minHeight: 28,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.mintSoft,
    paddingHorizontal: 6,
    paddingVertical: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  squareBtnActive: {
    backgroundColor: colors.teal,
    borderColor: colors.teal,
  },
  squareBtnText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: colors.teal,
  },
  squareBtnTextActive: {
    color: colors.white,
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
