import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';

import { BroadcastStage } from '../components/BroadcastStage';
import { FontSizePicker } from '../components/FontSizePicker';
import { ModalSheet } from '../components/ModalSheet';
import { AppButton, Badge, MutedText, SectionCard } from '../components/ui';
import { isPersistableBackgroundUri } from '../domain/background';
import { DEFAULT_FONT_ID, FONT_OPTIONS, getFontSupportWarning } from '../domain/fonts';
import { isBackgroundShrinkSupported, shrinkBackgroundUri } from '../lib/backgroundImage';
import { useI18n, LOCALE_NAMES } from '../i18n';
import { useRoom } from '../state/RoomContext';
import { colors, radii } from '../theme';

/**
 * 합방 배경화면 편집
 *  - 기본 B 시안(글자 없는 베이스 + 텍스트 레이어 분리형) / 사용자 갤러리 사진 선택
 *  - 16:9 실시간 미리보기 (밝기·오버레이 슬라이더는 제거됨)
 *  - SIL OFL 1.1 무료 폰트 5종 선택 + 지원 언어 배지 + 미지원 언어 경고
 *  - 글씨 크기 4단계(1단계·2단계·3단계·4단계) — ⚙️ 설정과 같은 값(room.background.fontSize)에 연동
 */
export function BackgroundEditModal({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { t, locale } = useI18n();
  const { room, setBackground } = useRoom();
  const bg = room.background;
  const [photoError, setPhotoError] = useState<string | null>(null);
  /** 큰 사진을 16:9 JPEG data URL(약 150KB 이하)로 줄이는 동안 메인 스레드를 잡지 않고 스피너를 보여 준다 */
  const [compressing, setCompressing] = useState(false);
  const activeRef = useRef(false);
  /** 사진 선택 취소·재선택 경쟁 방지용 토큰 — 최신 선택만 반영한다 */
  const pickSeqRef = useRef(0);

  useEffect(() => {
    activeRef.current = visible;
    if (!visible) {
      pickSeqRef.current += 1;
      setCompressing(false);
      setPhotoError(null);
    }
    return () => {
      activeRef.current = false;
    };
  }, [visible]);

  const pickPhoto = async () => {
    if (compressing) return;
    setPhotoError(null);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [16, 9],
        quality: 0.9,
      });
      if (result.canceled || !result.assets || !result.assets[0]?.uri) return;
      const picked = result.assets[0].uri;
      // 이미 저장 가능한 URI(data URL ≤ 150KB · https URL)면 그대로 적용
      if (isPersistableBackgroundUri(picked)) {
        setBackground({ source: 'custom', customUri: picked });
        return;
      }
      // 캔버스 리사이즈가 없는 환경(네이티브 · 테스트 DOM)은 원본 URI로 로컬 미리보기만
      if (!isBackgroundShrinkSupported()) {
        setBackground({ source: 'custom', customUri: picked });
        return;
      }
      const seq = (pickSeqRef.current += 1);
      setCompressing(true);
      // 스피너가 먼저 화면에 그려지도록 한 프레임 양보한 뒤 비동기 이미지 디코드·16:9 크롭 압축을 시작한다
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      const small = await shrinkBackgroundUri(picked);
      if (seq !== pickSeqRef.current || !activeRef.current) return;
      setCompressing(false);
      setBackground({
        source: 'custom',
        customUri: isPersistableBackgroundUri(small) ? small : picked,
      });
    } catch {
      if (activeRef.current) {
        setCompressing(false);
        setPhotoError(t('photoError'));
      }
    }
  };

  const restoreDefault = () => {
    pickSeqRef.current += 1;
    setCompressing(false);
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
      {/* 글씨 크기 4단계 — 모달 상단에서 폰트 종류와 함께 바로 조절 */}
      <SectionCard testID="font_picker_size_section">
        <Text style={styles.label}>🔠 {t('fontSizeLabel')}</Text>
        <FontSizePicker testIDPrefix="font_picker_size" />
      </SectionCard>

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
            label={bg.source === 'custom' ? t('backgroundCustom') : t('backgroundDefault')}
            bg={bg.source === 'custom' ? colors.purpleSoft : colors.mint}
            fg={bg.source === 'custom' ? colors.purple : colors.teal}
          />
        </View>
        <View style={styles.buttonRow}>
          <AppButton
            small
            tone="primary"
            label={`🖼 ${t('pickPhoto')}`}
            onPress={() => void pickPhoto()}
            disabled={compressing}
            testID="pick_photo"
          />
          <AppButton small tone="ghost" label={`↩️ ${t('restoreDefault')}`} onPress={restoreDefault} testID="restore_default_bg" />
        </View>
        {compressing ? (
          <View style={styles.compressingRow} testID="bg_compressing">
            <ActivityIndicator size="small" color={colors.teal} testID="bg_compressing_spinner" />
            <Text style={styles.compressingText}>{t('bgCompressing')}</Text>
          </View>
        ) : null}
        {photoError ? <Text style={styles.errorText}>{photoError}</Text> : null}
        <MutedText>JPG · PNG · HEIC · WebP · 16:9 · 10MB</MutedText>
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
  compressingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  compressingText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.teal,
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
