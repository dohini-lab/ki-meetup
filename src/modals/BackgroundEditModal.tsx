import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';

import { BroadcastStage } from '../components/BroadcastStage';
import { MiniSlider } from '../components/MiniSlider';
import { ModalSheet } from '../components/ModalSheet';
import { AppButton, Badge, MutedText, SectionCard } from '../components/ui';
import { DEFAULT_FONT_ID, FONT_OPTIONS, getFontSupportWarning } from '../domain/fonts';
import { useI18n, LOCALE_NAMES } from '../i18n';
import { useRoom } from '../state/RoomContext';
import { colors, radii } from '../theme';

/**
 * 합방 배경화면 편집
 *  - 기본 B 시안(글자 없는 베이스 + 텍스트 레이어 분리형) / 사용자 갤러리 사진 선택
 *  - 밝기 · 어두운 오버레이 조절 (16:9 실시간 미리보기)
 *  - SIL OFL 1.1 무료 폰트 5종 선택 + 지원 언어 배지 + 미지원 언어 경고
 */
export function BackgroundEditModal({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { t, locale } = useI18n();
  const { room, setBackground } = useRoom();
  const bg = room.background;
  const [photoError, setPhotoError] = useState<string | null>(null);

  const pickPhoto = async () => {
    setPhotoError(null);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [16, 9],
        quality: 0.9,
      });
      if (!result.canceled && result.assets && result.assets[0]?.uri) {
        setBackground({ source: 'custom', customUri: result.assets[0].uri });
      }
    } catch {
      setPhotoError(t('photoError'));
    }
  };

  const restoreDefault = () => {
    setPhotoError(null);
    setBackground({ source: 'default', customUri: undefined, brightness: 1, overlay: 0 });
  };

  return (
    <ModalSheet
      visible={visible}
      title={t('backgroundTitle')}
      onClose={onClose}
      closeLabel={t('close')}
      testID="background_modal"
      footer={<AppButton label={t('done')} onPress={onClose} tone="primary" style={{ flex: 1 }} />}
    >
      <View style={{ gap: 4 }}>
        <Text style={styles.previewLabel}>{t('previewLabel')}</Text>
        <BroadcastStage settings={bg} compact testID="background_preview_stage" />
      </View>

      <SectionCard>
        <View style={styles.rowBetween}>
          <Text style={styles.label}>
            {bg.source === 'custom' ? `🖼 ${t('backgroundCustom')}` : `🎬 ${t('backgroundDefault')}`}
          </Text>
          <Badge
            label={bg.source === 'custom' ? t('backgroundCustom') : 'B'}
            bg={bg.source === 'custom' ? colors.purpleSoft : colors.mint}
            fg={bg.source === 'custom' ? colors.purple : colors.teal}
          />
        </View>
        <View style={styles.buttonRow}>
          <AppButton small tone="primary" label={`🖼 ${t('pickPhoto')}`} onPress={pickPhoto} testID="pick_photo" />
          <AppButton small tone="ghost" label={`↩️ ${t('restoreDefault')}`} onPress={restoreDefault} testID="restore_default_bg" />
        </View>
        {photoError ? <Text style={styles.errorText}>{photoError}</Text> : null}
        <MutedText>JPG · PNG · HEIC · WebP · 16:9 · 10MB</MutedText>
      </SectionCard>

      <SectionCard>
        <MiniSlider
          label={t('brightness')}
          value={bg.brightness}
          min={0.5}
          max={1.3}
          step={0.05}
          valueLabel={`${Math.round(bg.brightness * 100)}%`}
          onChange={(v) => setBackground({ brightness: v })}
          testID="brightness_slider"
        />
        <MiniSlider
          label={t('overlay')}
          value={bg.overlay}
          min={0}
          max={0.7}
          step={0.05}
          valueLabel={`${Math.round(bg.overlay * 100)}%`}
          onChange={(v) => setBackground({ overlay: v })}
          testID="overlay_slider"
        />
      </SectionCard>

      <SectionCard>
        <Text style={styles.label}>🔤 {t('fontPickerTitle')}</Text>
        <View style={{ gap: 6 }}>
          {FONT_OPTIONS.map((font) => {
            const active = bg.fontId === font.id;
            return (
              <Pressable
                key={font.id}
                onPress={() => setBackground({ fontId: font.id })}
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
                accessibilityLabel={font.label}
                testID={`font_${font.id}`}
                style={[styles.fontRow, active && { borderColor: colors.teal, backgroundColor: colors.mintSoft }]}
              >
                <View style={[styles.radio, active && { borderColor: colors.teal }]}>
                  {active ? <View style={styles.radioDot} /> : null}
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.fontName}>{font.label}</Text>
                  <MutedText>
                    {t('fontSupport')}: {font.badge}
                  </MutedText>
                </View>
                <View style={{ alignItems: 'flex-end', gap: 4 }}>
                  <Badge label={font.license} bg={colors.card} fg={colors.muted} style={{ borderWidth: 1, borderColor: colors.border }} />
                  {font.recommended ? <Badge label={t('fontRecommended')} bg={colors.mint} fg={colors.teal} /> : null}
                </View>
              </Pressable>
            );
          })}
        </View>
        {getFontSupportWarning(bg.fontId, locale) ? (
          <Text style={styles.warnText}>
            ⚠️ {t('fontMissingWarning', { lang: LOCALE_NAMES[locale] })}
          </Text>
        ) : null}
        <AppButton
          small
          tone="subtle"
          label={`↺ ${FONT_OPTIONS.find((f) => f.id === DEFAULT_FONT_ID)?.label ?? ''} (${t('fontRecommended')})`}
          onPress={() => setBackground({ fontId: DEFAULT_FONT_ID })}
          style={{ alignSelf: 'flex-start' }}
        />
      </SectionCard>
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  previewLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.muted,
  },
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
    flexWrap: 'wrap',
  },
  buttonRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  errorText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.coral,
  },
  warnText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.amber,
    lineHeight: 17,
  },
  fontRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: 10,
    paddingVertical: 9,
    backgroundColor: colors.card,
  },
  radio: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.teal,
  },
  fontName: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.text,
  },
});
