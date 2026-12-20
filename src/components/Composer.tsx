import React, { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import {
  Image,
  Keyboard,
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

import { formatFileSize } from '../domain/attachments';
import { EMOTIONS } from '../domain/emotions';
import {
  applyMention,
  filterMentionCandidates,
  getMentionQuery,
  resolveResponders,
} from '../domain/mentions';
import { getToolAiCreditCost } from '../domain/pricing';
import type { EmotionId, MessageAttachment } from '../domain/types';
import { useI18n } from '../i18n';
import { pickFileFromDevice } from '../lib/attachFile';
import {
  appendSpeechTranscript,
  extractSpeechTranscript,
  getSpeechRecognitionCtor,
  speechErrorKey,
  speechLangForLocale,
  type SpeechRecognitionLike,
} from '../lib/speech';
import { useRoom } from '../state/RoomContext';
import { colors, radii, SYSTEM_FONT } from '../theme';
import { Avatar } from './Avatar';
import { AppButton } from './ui';

export interface ComposerHandle {
  /** `@이름 `을 입력창 맨 앞에 넣고 포커스 (결과물 카드의 "수정 요청"에서 사용) */
  insertMention: (name: string) => void;
  focus: () => void;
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
  const { members, me, room, trial, sendMessage, setEmotion, toggleReplyLength } = useRoom();
  const [text, setText] = useState('');
  const [caret, setCaret] = useState(0);
  const [selectedEmotion, setSelectedEmotion] = useState<EmotionId | undefined>(undefined);
  const [emotionOpen, setEmotionOpen] = useState(false);
  const [attachments, setAttachments] = useState<MessageAttachment[]>([]);
  const [attachError, setAttachError] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [speechNotice, setSpeechNotice] = useState<string | null>(null);
  const attachSeqRef = useRef(0);
  const inputRef = useRef<TextInputInstance>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const speechBaseRef = useRef('');
  const speechNoticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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
    setAttachments((prev) => prev.filter((a) => a.id !== id));
  };

  /** 📷 사진: 갤러리에서 사진 고르기 (expo-image-picker) */
  const pickPhoto = async () => {
    setAttachError(null);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.8,
      });
      if (!result.canceled && result.assets && result.assets[0]) {
        const asset = result.assets[0];
        const assetAny = asset as unknown as {
          fileName?: string | null;
          fileSize?: number | null;
          mimeType?: string | null;
        };
        addAttachments([
          {
            id: nextAttachmentId(),
            kind: 'image',
            name: assetAny.fileName || `photo_${Date.now()}.jpg`,
            mimeType: assetAny.mimeType ?? 'image/jpeg',
            sizeBytes: assetAny.fileSize ?? 0,
            uri: asset.uri,
          },
        ]);
      }
    } catch {
      setAttachError(t('composerPhotoError'));
    }
  };

  /** 📎 파일: 웹은 <input type="file">, 네이티브는 미지원 안내 */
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
      const isImage = (file.mimeType ?? '').startsWith('image/');
      addAttachments([
        {
          id: nextAttachmentId(),
          kind: isImage ? 'image' : 'file',
          name: file.name,
          mimeType: file.mimeType,
          sizeBytes: file.sizeBytes,
          uri: isImage ? file.uri : undefined,
        },
      ]);
    } catch {
      setAttachError(t('composerFileUnsupported'));
    }
  };

  const canSend = !trial.expired && (text.trim().length > 0 || attachments.length > 0);

  const clearSpeechNoticeTimer = () => {
    if (speechNoticeTimerRef.current) {
      clearTimeout(speechNoticeTimerRef.current);
      speechNoticeTimerRef.current = null;
    }
  };

  const stopSpeechRecognition = (abort = false) => {
    const recognition = recognitionRef.current;
    recognitionRef.current = null;
    setListening(false);
    if (!recognition) return;
    try {
      if (abort && typeof recognition.abort === 'function') recognition.abort();
      else recognition.stop();
    } catch {
      // 이미 종료된 인식기는 무시한다
    }
  };

  /** 🎤 음성 입력: 누르면 현재 앱 언어로 Web Speech API 인식을 시작하고, 다시 누르면 정지한다. */
  const toggleMic = () => {
    setAttachError(null);
    if (recognitionRef.current) {
      stopSpeechRecognition(false);
      return;
    }
    const SpeechRecognitionCtor = getSpeechRecognitionCtor();
    if (!SpeechRecognitionCtor) {
      // 미지원 환경(네이티브·구형 브라우저 등)은 짧은 안내만 보여 준다
      clearSpeechNoticeTimer();
      setSpeechNotice(t('composerMicUnsupported'));
      speechNoticeTimerRef.current = setTimeout(() => setSpeechNotice(null), 4000);
      return;
    }
    try {
      const recognition = new SpeechRecognitionCtor();
      recognition.lang = speechLangForLocale(locale);
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;
      speechBaseRef.current = text;
      clearSpeechNoticeTimer();
      setSpeechNotice(null);
      recognition.onstart = () => setListening(true);
      recognition.onresult = (event) => {
        const transcript = extractSpeechTranscript(event);
        if (!transcript) return;
        const next = appendSpeechTranscript(speechBaseRef.current, transcript);
        setText(next);
        setCaret(next.length);
      };
      recognition.onerror = (event) => {
        if (event?.error === 'aborted') return;
        recognitionRef.current = null;
        setListening(false);
        setSpeechNotice(t(speechErrorKey(event?.error)));
      };
      recognition.onend = () => {
        recognitionRef.current = null;
        setListening(false);
      };
      recognitionRef.current = recognition;
      setListening(true);
      recognition.start();
    } catch {
      recognitionRef.current = null;
      setListening(false);
      setSpeechNotice(t('composerMicError'));
    }
  };

  useEffect(() => {
    return () => {
      clearSpeechNoticeTimer();
      const recognition = recognitionRef.current;
      recognitionRef.current = null;
      try {
        if (recognition) {
          if (typeof recognition.abort === 'function') recognition.abort();
          else recognition.stop();
        }
      } catch {
        // 무시
      }
    };
  }, []);

  const submit = () => {
    if (!canSend) return;
    // 음성 인식 중이면 결과가 지워진 입력창을 다시 덮어쓰지 않도록 먼저 중단한다
    if (recognitionRef.current) stopSpeechRecognition(true);
    sendMessage(text, locale, selectedEmotion, attachments.length > 0 ? attachments : undefined);
    setText('');
    setCaret(0);
    setSelectedEmotion(undefined);
    setAttachments([]);
    setAttachError(null);
    setEmotionOpen(false);
    setSpeechNotice(null);
    clearSpeechNoticeTimer();
    // 전송 직후 자판을 내려(iOS Safari·네이티브 모두) 위쪽 채팅 말풍선이 가리지 않게 한다
    inputRef.current?.blur();
    Keyboard.dismiss();
  };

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
              accessibilityLabel={att.kind === 'image' ? t('attachmentPhotoLabel') : t('attachmentFileLabel')}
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
                <Text style={styles.attachChipIcon}>📎</Text>
              )}
              <View style={styles.attachChipInfo}>
                <Text style={styles.attachChipName} numberOfLines={1}>
                  {att.name}
                </Text>
                <Text style={styles.attachChipSize}>
                  {att.kind === 'image' ? t('attachmentPhotoLabel') : formatFileSize(att.sizeBytes)}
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

      {listening || speechNotice ? (
        <Text
          style={[styles.speechStatus, listening && styles.speechStatusLive]}
          testID="composer_mic_status"
          accessibilityLiveRegion="polite"
        >
          {listening ? t('composerMicListening') : speechNotice}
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
            style={styles.input}
            textAlignVertical="center"
          />
        </View>
        <Pressable
          testID="composer_send"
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

        <Pressable
          testID="composer_mic_button"
          onPress={toggleMic}
          accessibilityRole="button"
          accessibilityState={{ selected: listening }}
          accessibilityLabel={listening ? t('composerMicStop') : t('composerMicButton')}
          style={[styles.squareBtn, styles.micBtn, listening && styles.micBtnActive]}
        >
          <Text style={[styles.micBtnText, listening && styles.micBtnTextLive]} numberOfLines={1}>
            {listening ? '⏹' : '🎤'}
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
  speechStatus: {
    fontSize: 10.5,
    fontWeight: '700',
    color: colors.muted,
    lineHeight: 15,
  },
  speechStatusLive: {
    color: colors.coral,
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
  micBtn: {
    paddingHorizontal: 5,
    minWidth: 30,
  },
  micBtnActive: {
    backgroundColor: colors.coralSoft,
    borderColor: colors.coral,
  },
  micBtnText: {
    fontSize: 13,
    lineHeight: 15,
  },
  micBtnTextLive: {
    color: colors.coral,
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
