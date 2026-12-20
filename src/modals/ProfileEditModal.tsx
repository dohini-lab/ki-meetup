import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';

import { Avatar } from '../components/Avatar';
import { ModalSheet } from '../components/ModalSheet';
import { AppButton, MutedText, SectionCard } from '../components/ui';
import { AVATAR_CROP_ASPECT, AVATAR_RINGS, type AvatarRingId } from '../domain/avatar';
import { EMOTIONS } from '../domain/emotions';
import { validateNickname, type NicknameErrorCode } from '../domain/nickname';
import type { EmotionId } from '../domain/types';
import { useI18n, type TranslationKey } from '../i18n';
import { useRoom } from '../state/RoomContext';
import { colors, radii, SYSTEM_FONT } from '../theme';

const BIO_MAX = 60;

const ERROR_KEY: Record<NicknameErrorCode, TranslationKey> = {
  required: 'nicknameErrRequired',
  too_short: 'nicknameErrShort',
  too_long: 'nicknameErrLong',
  invalid_char: 'nicknameErrChar',
  banned_word: 'nicknameErrBanned',
};

/**
 * 프로필 편집 (사람·AI 공통 스펙 중 내 프로필)
 *  - 닉네임 가중치 20포인트 검증기: 한글 2pt · 영문/숫자 1pt · 최소 2pt · 최대 20pt
 *  - 아바타: 갤러리에서 1:1 사진 고르기 / 기본 실루엣으로 복원 / 테두리 컬러 링 꾸미기
 *  - 아바타 미리보기를 누르면 바로 갤러리 사진 선택이 열린다
 *  - 고른 사진·링은 헤더·참여자 목록·말풍선 아바타에 즉시 반영되고, 취소하면 원래대로 돌아간다
 */
export function ProfileEditModal({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { t } = useI18n();
  const { me, updateProfile } = useRoom();

  const [nickname, setNickname] = useState(me.name);
  const [avatarUri, setAvatarUri] = useState<string | undefined>(me.avatarUri);
  const [avatarRing, setAvatarRing] = useState<AvatarRingId | undefined>(me.avatarRing);
  const [bio, setBio] = useState(me.bio);
  const [emotion, setEmotion] = useState<EmotionId | undefined>(me.emotion);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  /** 모달을 연 시점의 아바타 상태 — 취소 시 되돌린다 */
  const originalAvatar = useRef<{ avatarUri?: string; avatarRing?: AvatarRingId }>({});

  useEffect(() => {
    if (visible) {
      setNickname(me.name);
      setAvatarUri(me.avatarUri);
      setAvatarRing(me.avatarRing);
      setBio(me.bio);
      setEmotion(me.emotion);
      setPhotoError(null);
      setNotice(null);
      originalAvatar.current = { avatarUri: me.avatarUri, avatarRing: me.avatarRing };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const validation = useMemo(() => validateNickname(nickname), [nickname]);
  const progress = Math.min(1, validation.points / validation.maxPoints);

  /** 아바타 변경을 방 상태에 즉시 반영 (헤더·참여자·말풍선 실시간 갱신) */
  const applyAvatar = (nextUri: string | undefined, nextRing: AvatarRingId | undefined) => {
    setAvatarUri(nextUri);
    setAvatarRing(nextRing);
    updateProfile({ avatarUri: nextUri, avatarRing: nextRing });
  };

  const pickAvatarPhoto = async () => {
    setPhotoError(null);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: AVATAR_CROP_ASPECT,
        quality: 0.9,
      });
      if (!result.canceled && result.assets && result.assets[0]?.uri) {
        applyAvatar(result.assets[0].uri, avatarRing);
        setNotice(t('avatarPhotoSelected'));
      }
    } catch {
      setPhotoError(t('avatarPhotoError'));
    }
  };

  const restoreDefaultAvatar = () => {
    setPhotoError(null);
    applyAvatar(undefined, avatarRing);
    setNotice(t('avatarRestored'));
  };

  const revertAvatar = () => {
    const orig = originalAvatar.current;
    if (avatarUri !== orig.avatarUri || avatarRing !== orig.avatarRing) {
      updateProfile({ avatarUri: orig.avatarUri, avatarRing: orig.avatarRing });
    }
  };

  const handleClose = () => {
    revertAvatar();
    onClose();
  };

  const save = () => {
    if (!validation.valid) return;
    updateProfile({
      name: nickname,
      avatarUri,
      avatarRing,
      bio: bio.slice(0, BIO_MAX),
      emotion,
    });
    onClose();
  };

  const emotionFace = EMOTIONS.find((e) => e.id === emotion)?.face;

  return (
    <ModalSheet
      visible={visible}
      title={t('profileTitle')}
      onClose={handleClose}
      closeLabel={t('close')}
      testID="profile_modal"
      footer={
        <>
          <AppButton label={t('cancel')} onPress={handleClose} tone="ghost" style={{ flex: 1 }} />
          <AppButton
            label={t('save')}
            onPress={save}
            tone="primary"
            disabled={!validation.valid}
            testID="profile_save"
            style={{ flex: 1.4 }}
          />
        </>
      }
    >
      <SectionCard>
        <View style={styles.previewRow}>
          <Pressable
            testID="profile_avatar_preview"
            onPress={pickAvatarPhoto}
            accessibilityRole="button"
            accessibilityLabel={t('avatarPick')}
            style={({ pressed }) => [styles.previewAvatarPress, pressed && { opacity: 0.8 }]}
          >
            <Avatar
              uri={avatarUri}
              ring={avatarRing}
              size={66}
              emotionFace={emotionFace}
              testID="profile_avatar"
            />
          </Pressable>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={styles.previewName} numberOfLines={1}>
              {nickname || '—'}
            </Text>
            <Text style={styles.previewBio} numberOfLines={2}>
              {bio || t('bioPlaceholder')}
            </Text>
            <Text style={styles.previewMeta}>
              {t('roleHuman')} · {t('owner')}
            </Text>
            <Text style={styles.previewHint} numberOfLines={2}>
              {t('avatarTapHint')}
            </Text>
          </View>
        </View>
      </SectionCard>

      <SectionCard testID="avatar_decorate_card">
        <Text style={styles.label}>🎨 {t('avatarDecorate')}</Text>
        <View style={styles.buttonRow}>
          <AppButton
            small
            tone="primary"
            label={`🖼 ${t('avatarPick')}`}
            onPress={pickAvatarPhoto}
            testID="pick_avatar_photo"
          />
          <AppButton
            small
            tone="ghost"
            label={`↩️ ${t('avatarRestore')}`}
            onPress={restoreDefaultAvatar}
            disabled={!avatarUri}
            testID="restore_default_avatar"
          />
        </View>
        {photoError ? <Text style={styles.errorText}>{photoError}</Text> : null}
        {notice && !photoError ? <Text style={styles.noticeText}>{notice}</Text> : null}
        <MutedText>{t('avatarPhotoHint')}</MutedText>

        <Text style={styles.subLabel}>🎨 {t('avatarRingLabel')}</Text>
        <View style={styles.ringGrid} accessibilityRole="radiogroup">
          <Pressable
            testID="avatar_ring_none"
            onPress={() => applyAvatar(avatarUri, undefined)}
            accessibilityRole="radio"
            accessibilityState={{ selected: avatarRing === undefined }}
            accessibilityLabel={`${t('avatarRingLabel')} ${t('avatarRingNone')}`}
            style={[styles.ringChip, avatarRing === undefined && styles.ringChipActive]}
          >
            <Avatar uri={avatarUri} size={42} showAddBadge={false} testID="avatar_ring_preview_none" />
            <Text style={styles.ringCaption} numberOfLines={1}>
              {t('avatarRingNone')}
            </Text>
          </Pressable>
          {AVATAR_RINGS.map((ring) => {
            const active = avatarRing === ring.id;
            return (
              <Pressable
                key={ring.id}
                testID={`avatar_ring_${ring.id}`}
                onPress={() => applyAvatar(avatarUri, ring.id)}
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
                accessibilityLabel={`${t('avatarRingLabel')} ${ring.name}`}
                style={[styles.ringChip, active && { borderColor: ring.color, backgroundColor: `${ring.color}1A` }]}
              >
                <Avatar
                  uri={avatarUri}
                  ring={ring.id}
                  size={44}
                  showAddBadge={false}
                  testID={`avatar_ring_preview_${ring.id}`}
                />
              </Pressable>
            );
          })}
        </View>
      </SectionCard>

      <SectionCard>
        <Text style={styles.label}>{t('nicknameLabel')}</Text>
        <TextInput
          testID="nickname_input"
          value={nickname}
          onChangeText={setNickname}
          placeholder={t('nicknamePlaceholder')}
          placeholderTextColor={colors.muted}
          autoCapitalize="none"
          autoCorrect={false}
          style={[styles.input, !validation.valid && nickname.length > 0 && { borderColor: colors.coral }]}
        />
        <Text style={styles.rule}>{t('nicknameRule')}</Text>

        {/* 가중치 진행 바 + 실시간 잔여 포인트 */}
        <View style={styles.weightRow}>
          <View style={styles.weightTrack}>
            <View
              style={[
                styles.weightFill,
                {
                  width: `${Math.round(progress * 100)}%`,
                  backgroundColor: validation.valid ? colors.teal : colors.coral,
                },
              ]}
            />
          </View>
          <Text style={[styles.weightValue, !validation.valid && nickname.length > 0 && { color: colors.coral }]}>
            {t('nicknamePoints', { n: validation.points })}
          </Text>
        </View>
        <View style={styles.weightMetaRow}>
          <Text style={styles.weightRemaining}>{t('nicknameRemaining', { n: validation.remainingPoints })}</Text>
        </View>

        {nickname.length > 0 && validation.valid ? (
          <Text style={styles.okText}>✓ {t('nicknameOk')}</Text>
        ) : null}
        {nickname.length > 0
          ? validation.errors.map((err) => (
              <Text key={err} style={styles.errorText}>
                • {t(ERROR_KEY[err])}
              </Text>
            ))
          : null}
      </SectionCard>

      <SectionCard>
        <View style={styles.rowBetween}>
          <Text style={styles.label}>{t('bioLabel')}</Text>
          <Text style={styles.counter}>{t('bioCounter', { n: bio.length })}</Text>
        </View>
        <TextInput
          testID="bio_input"
          value={bio}
          onChangeText={(v) => setBio(v.slice(0, BIO_MAX))}
          placeholder={t('bioPlaceholder')}
          placeholderTextColor={colors.muted}
          maxLength={BIO_MAX}
          multiline
          style={[styles.input, { minHeight: 64, textAlignVertical: 'top' }]}
        />
      </SectionCard>

      <SectionCard>
        <Text style={styles.label}>{t('defaultEmotionLabel')}</Text>
        <View style={styles.emotionGrid}>
          {EMOTIONS.map((em) => {
            const active = emotion === em.id;
            return (
              <Pressable
                key={em.id}
                onPress={() => setEmotion(em.id)}
                accessibilityRole="button"
                accessibilityLabel={t(`emotion_${em.id}` as 'emotion_happy')}
                style={[styles.emotionChip, active && { borderColor: em.color, backgroundColor: `${em.color}22` }]}
              >
                <Text style={{ fontSize: 16 }}>{em.emoji}</Text>
                <Text style={[styles.emotionText, active && { color: em.color }]}>
                  {t(`emotion_${em.id}` as 'emotion_happy')}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </SectionCard>
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  previewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  previewAvatarPress: {
    borderRadius: 40,
  },
  previewName: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.text,
  },
  previewBio: {
    fontSize: 12,
    color: colors.muted,
  },
  previewMeta: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.teal,
  },
  previewHint: {
    fontSize: 10,
    color: colors.muted,
  },
  label: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.text,
  },
  subLabel: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.text,
    marginTop: 2,
  },
  input: {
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
  rule: {
    fontSize: 11,
    color: colors.muted,
    lineHeight: 16,
  },
  weightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  weightTrack: {
    flex: 1,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.mint,
    overflow: 'hidden',
  },
  weightFill: {
    height: 8,
    borderRadius: 4,
  },
  weightValue: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.teal,
    minWidth: 92,
    textAlign: 'right',
  },
  weightMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  weightRemaining: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.teal,
  },
  okText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.teal,
  },
  errorText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.coral,
  },
  noticeText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.teal,
  },
  buttonRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  ringGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  ringChip: {
    minWidth: 56,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 5,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: 'transparent',
    gap: 3,
  },
  ringChipActive: {
    borderColor: colors.teal,
    backgroundColor: colors.mintSoft,
  },
  ringCaption: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.muted,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  counter: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.muted,
  },
  emotionGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  emotionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.mint,
    backgroundColor: colors.mintSoft,
  },
  emotionText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.teal,
  },
});
