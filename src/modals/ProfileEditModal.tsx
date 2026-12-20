import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { ModalSheet } from '../components/ModalSheet';
import { AppButton, AvatarCircle, SectionCard } from '../components/ui';
import { EMOTIONS } from '../domain/emotions';
import { AVATAR_PRESETS } from '../domain/mockData';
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
 *  - 실시간 잔여 포인트 표시, 금칙어/허용 문자 검증
 *  - 아바타 프리셋 · 소개(0–60자) · 기본 감정
 */
export function ProfileEditModal({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { t } = useI18n();
  const { me, updateProfile } = useRoom();

  const [nickname, setNickname] = useState(me.name);
  const [avatar, setAvatar] = useState(me.avatar);
  const [color, setColor] = useState(me.color);
  const [bio, setBio] = useState(me.bio);
  const [emotion, setEmotion] = useState<EmotionId | undefined>(me.emotion);

  useEffect(() => {
    if (visible) {
      setNickname(me.name);
      setAvatar(me.avatar);
      setColor(me.color);
      setBio(me.bio);
      setEmotion(me.emotion);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const validation = useMemo(() => validateNickname(nickname), [nickname]);
  const progress = Math.min(1, validation.points / validation.maxPoints);

  const save = () => {
    if (!validation.valid) return;
    updateProfile({ name: nickname, avatar, color, bio: bio.slice(0, BIO_MAX), emotion });
    onClose();
  };

  return (
    <ModalSheet
      visible={visible}
      title={t('profileTitle')}
      onClose={onClose}
      closeLabel={t('close')}
      testID="profile_modal"
      footer={
        <>
          <AppButton label={t('cancel')} onPress={onClose} tone="ghost" style={{ flex: 1 }} />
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
          <AvatarCircle
            emoji={avatar}
            color={color}
            size={56}
            emotionFace={EMOTIONS.find((e) => e.id === emotion)?.face}
          />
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
          </View>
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
        <Text style={styles.label}>{t('avatarLabel')}</Text>
        <View style={styles.avatarGrid}>
          {AVATAR_PRESETS.map((p) => {
            const active = p.emoji === avatar && p.color === color;
            return (
              <Pressable
                key={`${p.emoji}-${p.color}`}
                onPress={() => {
                  setAvatar(p.emoji);
                  setColor(p.color);
                }}
                accessibilityRole="button"
                accessibilityLabel={`avatar ${p.emoji}`}
                style={[styles.avatarPick, active && { borderColor: p.color, backgroundColor: `${p.color}1A` }]}
              >
                <AvatarCircle emoji={p.emoji} color={p.color} size={38} />
              </Pressable>
            );
          })}
        </View>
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
  label: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.text,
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
  avatarGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  avatarPick: {
    padding: 5,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: 'transparent',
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
