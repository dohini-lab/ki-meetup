import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';

import { BroadcastStage } from '../components/BroadcastStage';
import { Composer, type ComposerHandle } from '../components/Composer';
import { MessageBubble } from '../components/MessageBubble';
import { ParticipantStrip } from '../components/ParticipantStrip';
import { PricingBanner } from '../components/PricingBanner';
import { Avatar } from '../components/Avatar';
import { getFontOption } from '../domain/fonts';
import { useNow } from '../hooks/useNow';
import { useI18n, LOCALE_NAMES } from '../i18n';
import { BackgroundEditModal } from '../modals/BackgroundEditModal';
import { FileModal } from '../modals/FileModal';
import { InviteModal } from '../modals/InviteModal';
import { LicenseModal } from '../modals/LicenseModal';
import { MembersModal } from '../modals/MembersModal';
import { PricingModal } from '../modals/PricingModal';
import { ProfileEditModal } from '../modals/ProfileEditModal';
import { SandboxModal } from '../modals/SandboxModal';
import { SettingsModal } from '../modals/SettingsModal';
import { ROOM_TITLE_MAX, useRoom } from '../state/RoomContext';
import { colors, radii, SYSTEM_FONT } from '../theme';

export function MainScreen() {
  const { t, locale } = useI18n();
  const { room, members, messages, artifacts, me, toggleTranslate, setRoomTitle } = useRoom();
  const now = useNow(30000);
  const composerRef = useRef<ComposerHandle>(null);

  const [inviteVisible, setInviteVisible] = useState(false);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(room.title);
  const [profileVisible, setProfileVisible] = useState(false);
  const [backgroundVisible, setBackgroundVisible] = useState(false);
  const [pricingVisible, setPricingVisible] = useState(false);
  const [settingsVisible, setSettingsVisible] = useState(false);
  const [licenseVisible, setLicenseVisible] = useState(false);
  const [membersVisible, setMembersVisible] = useState(false);
  const [sandboxArtifactId, setSandboxArtifactId] = useState<string | null>(null);
  const [fileArtifactId, setFileArtifactId] = useState<string | null>(null);

  const sandboxArtifact = sandboxArtifactId ? artifacts[sandboxArtifactId] : undefined;
  const fileArtifact = fileArtifactId ? artifacts[fileArtifactId] : undefined;

  const memberById = useMemo(() => new Map(members.map((m) => [m.id, m] as const)), [members]);
  const fontOption = getFontOption(room.background.fontId);

  const openSandbox = useCallback((artifactId: string) => {
    setFileArtifactId(null);
    setSandboxArtifactId(artifactId);
  }, []);

  const openFile = useCallback((artifactId: string) => {
    setFileArtifactId(artifactId);
  }, []);

  const requestChanges = useCallback((memberName: string) => {
    if (memberName) composerRef.current?.insertMention(memberName);
  }, []);

  const startEditTitle = useCallback(() => {
    setTitleDraft(room.title || t('roomTitle'));
    setEditingTitle(true);
  }, [room.title, t]);

  const cancelEditTitle = useCallback(() => {
    setEditingTitle(false);
  }, []);

  const saveRoomTitle = useCallback(() => {
    const next = titleDraft.trim().slice(0, ROOM_TITLE_MAX);
    if (!next) return; // 빈 제목은 저장하지 않음
    setRoomTitle(next);
    setEditingTitle(false);
  }, [titleDraft, setRoomTitle]);

  const titleTrimmed = titleDraft.trim();

  return (
    <View style={styles.root}>
      <View style={styles.appBar}>
        <View style={styles.appBarInner}>
          <View style={styles.brandWrap}>
            <Text style={styles.brand}>Ki-Meetup</Text>
            <View style={styles.livePill}>
              <View style={styles.liveDot} />
              <Text style={styles.liveText}>{t('live')}</Text>
            </View>
          </View>
          <View style={styles.appBarActions}>
            <Pressable
              testID="appbar_translate"
              onPress={toggleTranslate}
              accessibilityRole="switch"
              accessibilityState={{ checked: room.translateEnabled }}
              accessibilityLabel={t('translateToggle')}
              style={[styles.pillBtn, room.translateEnabled && styles.pillBtnActive]}
            >
              <Text style={[styles.pillBtnText, room.translateEnabled && { color: colors.white }]}>
                🌐 {room.translateEnabled ? 'ON' : 'OFF'}
              </Text>
            </Pressable>
            <Pressable
              testID="appbar_language"
              onPress={() => setSettingsVisible(true)}
              accessibilityRole="button"
              accessibilityLabel={t('settings')}
              style={styles.pillBtn}
            >
              <Text style={styles.pillBtnText}>{LOCALE_NAMES[locale]}</Text>
            </Pressable>
            <Pressable
              testID="appbar_profile"
              onPress={() => setProfileVisible(true)}
              accessibilityRole="button"
              accessibilityLabel={t('profile')}
              style={{ marginLeft: 2 }}
            >
              <Avatar uri={me.avatarUri} ring={me.avatarRing} size={34} testID="appbar_avatar" />
            </Pressable>
            <Pressable
              testID="appbar_settings"
              onPress={() => setSettingsVisible(true)}
              accessibilityRole="button"
              accessibilityLabel={t('settings')}
              style={styles.gearBtn}
            >
              <Text style={{ fontSize: 17 }}>⚙️</Text>
            </Pressable>
          </View>
        </View>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.column}>
          {/* B 시안 방송형 합방 UI */}
          <BroadcastStage settings={room.background} testID="broadcast_stage" />

          <View style={styles.stageActions}>
            <Pressable
              testID="open_background_edit"
              onPress={() => setBackgroundVisible(true)}
              style={styles.stageActionBtn}
              accessibilityRole="button"
              accessibilityLabel={t('bgEdit')}
            >
              <Text style={styles.stageActionText}>🎨 {t('bgEdit')}</Text>
            </Pressable>
            <Pressable
              onPress={() => setBackgroundVisible(true)}
              style={styles.stageActionBtn}
              accessibilityRole="button"
              accessibilityLabel={t('fontLabelShort')}
            >
              <Text style={styles.stageActionText} numberOfLines={1}>
                🔤 {t('fontLabelShort')}: {fontOption.label}
              </Text>
            </Pressable>
          </View>

          {/* 요금 · 72시간 카운팅 */}
          <PricingBanner onOpenPlans={() => setPricingVisible(true)} />

          {/* 방 헤더 + 초대 + 번역 토글 */}
          <View style={styles.roomHeader}>
            <View style={{ flex: 1, gap: 2 }}>
              {editingTitle ? (
                <View style={styles.titleEditRow}>
                  <TextInput
                    testID="room_title_input"
                    value={titleDraft}
                    onChangeText={setTitleDraft}
                    placeholder={t('roomTitlePlaceholder')}
                    placeholderTextColor={colors.muted}
                    maxLength={ROOM_TITLE_MAX}
                    autoFocus
                    onSubmitEditing={saveRoomTitle}
                    accessibilityLabel={t('roomTitleEdit')}
                    style={styles.titleInput}
                  />
                  <Pressable
                    testID="room_title_save"
                    onPress={saveRoomTitle}
                    disabled={!titleTrimmed}
                    accessibilityRole="button"
                    accessibilityLabel={t('save')}
                    style={[styles.titleEditBtn, styles.titleSaveBtn, !titleTrimmed && { opacity: 0.4 }]}
                  >
                    <Text style={styles.titleSaveText}>✓</Text>
                  </Pressable>
                  <Pressable
                    testID="room_title_cancel"
                    onPress={cancelEditTitle}
                    accessibilityRole="button"
                    accessibilityLabel={t('cancel')}
                    style={styles.titleEditBtn}
                  >
                    <Text style={styles.titleCancelText}>✕</Text>
                  </Pressable>
                </View>
              ) : (
                <View style={styles.roomTitleRow}>
                  <Text style={[styles.roomTitle, { flexShrink: 1 }]} numberOfLines={1} testID="room_title_text">
                    {room.title || t('roomTitle')}
                  </Text>
                  <Pressable
                    testID="room_title_edit"
                    onPress={startEditTitle}
                    accessibilityRole="button"
                    accessibilityLabel={t('roomTitleEdit')}
                    hitSlop={8}
                    style={styles.titleEditIconBtn}
                  >
                    <Text style={styles.titleEditIcon}>✏️</Text>
                  </Pressable>
                </View>
              )}
              <Text style={styles.roomSub} numberOfLines={1}>
                {t('freeTrial')} · {t('dialogueAiUsage', { n: members.filter((m) => m.kind === 'dialogue_ai').length })}
              </Text>
            </View>
            <Pressable
              testID="open_invite"
              onPress={() => setInviteVisible(true)}
              accessibilityRole="button"
              accessibilityLabel={t('inviteTitle')}
              style={styles.inviteBtn}
            >
              <Text style={styles.inviteBtnText}>🔗 {t('invite')}</Text>
            </Pressable>
          </View>

          <View style={styles.translateRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.translateLabel}>🌐 {t('translateToggle')}</Text>
              <Text style={styles.translateCaption}>{t('translateCaption')}</Text>
            </View>
            <Switch
              testID="translate_switch_main"
              value={room.translateEnabled}
              onValueChange={toggleTranslate}
              trackColor={{ false: colors.borderStrong, true: colors.tealSoft }}
              thumbColor={colors.white}
            />
          </View>

          {/* 참여자 (사람 + AI 프로필 구분) */}
          <ParticipantStrip
            onPressMe={() => setProfileVisible(true)}
            onManage={() => setMembersVisible(true)}
          />

          {/* 메시지 */}
          <View style={styles.messages}>
            {messages.map((msg) => (
              <MessageBubble
                key={msg.id}
                message={msg}
                member={memberById.get(msg.memberId)}
                artifact={msg.artifactId ? artifacts[msg.artifactId] : undefined}
                onRunArtifact={openSandbox}
                onOpenArtifact={openFile}
                onRequestChanges={requestChanges}
                nowMs={now}
              />
            ))}
          </View>

          {/* 입력창: 감정 칩 6종 + @멘션 자동완성 + 응답 대상 미리보기 */}
          <Composer ref={composerRef} onViewPlans={() => setPricingVisible(true)} />

          <Text style={styles.footerNote}>{t('aboutNote')}</Text>
        </View>
      </ScrollView>

      <InviteModal visible={inviteVisible} onClose={() => setInviteVisible(false)} />
      <ProfileEditModal visible={profileVisible} onClose={() => setProfileVisible(false)} />
      <BackgroundEditModal visible={backgroundVisible} onClose={() => setBackgroundVisible(false)} />
      <PricingModal visible={pricingVisible} onClose={() => setPricingVisible(false)} />
      <SettingsModal
        visible={settingsVisible}
        onClose={() => setSettingsVisible(false)}
        onOpenLicenses={() => {
          setSettingsVisible(false);
          setLicenseVisible(true);
        }}
      />
      <LicenseModal visible={licenseVisible} onClose={() => setLicenseVisible(false)} />
      <MembersModal
        visible={membersVisible}
        onClose={() => setMembersVisible(false)}
        onOpenPlans={() => {
          setMembersVisible(false);
          setPricingVisible(true);
        }}
      />
      <SandboxModal
        visible={Boolean(sandboxArtifactId && sandboxArtifact)}
        artifact={sandboxArtifact}
        onClose={() => setSandboxArtifactId(null)}
      />
      <FileModal
        visible={Boolean(fileArtifactId && fileArtifact)}
        artifact={fileArtifact}
        onClose={() => setFileArtifactId(null)}
        onRun={() => {
          const id = fileArtifactId;
          setFileArtifactId(null);
          if (id) setSandboxArtifactId(id);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.cream,
  },
  appBar: {
    backgroundColor: colors.card,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingTop: Platform.OS === 'android' ? 30 : 0,
  },
  appBarInner: {
    width: '100%',
    maxWidth: 600,
    alignSelf: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  brandWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  brand: {
    fontSize: 17,
    fontWeight: '900',
    color: colors.deepTeal,
    letterSpacing: 0.3,
  },
  livePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: colors.coralSoft,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radii.pill,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.coral,
  },
  liveText: {
    fontSize: 10,
    fontWeight: '900',
    color: colors.coral,
    letterSpacing: 0.5,
  },
  appBarActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  pillBtn: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.card,
    borderRadius: radii.pill,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  pillBtnActive: {
    backgroundColor: colors.teal,
    borderColor: colors.teal,
  },
  pillBtnText: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.teal,
  },
  gearBtn: {
    padding: 4,
  },
  scrollContent: {
    padding: 12,
    paddingBottom: 40,
  },
  column: {
    width: '100%',
    maxWidth: 600,
    alignSelf: 'center',
    gap: 11,
  },
  stageActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: -3,
  },
  stageActionBtn: {
    flex: 1,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingVertical: 8,
    paddingHorizontal: 10,
    alignItems: 'center',
  },
  stageActionText: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.teal,
  },
  roomHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  roomTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  titleEditIconBtn: {
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: radii.pill,
    backgroundColor: colors.mintSoft,
  },
  titleEditIcon: {
    fontSize: 12,
  },
  titleEditRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  titleInput: {
    flex: 1,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.cream,
    paddingHorizontal: 10,
    paddingVertical: 6,
    fontSize: 15,
    fontWeight: '800',
    color: colors.text,
    fontFamily: SYSTEM_FONT,
  },
  titleEditBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.card,
  },
  titleSaveBtn: {
    backgroundColor: colors.teal,
    borderColor: colors.teal,
  },
  titleSaveText: {
    fontSize: 14,
    fontWeight: '900',
    color: colors.white,
  },
  titleCancelText: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.muted,
  },
  roomTitle: {
    fontSize: 17,
    fontWeight: '900',
    color: colors.text,
  },
  roomSub: {
    fontSize: 11,
    color: colors.muted,
    fontWeight: '700',
  },
  inviteBtn: {
    backgroundColor: colors.coral,
    borderRadius: radii.md,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  inviteBtnText: {
    color: colors.white,
    fontSize: 13,
    fontWeight: '800',
  },
  translateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.card,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 13,
    paddingVertical: 10,
  },
  translateLabel: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.text,
  },
  translateCaption: {
    fontSize: 11,
    color: colors.muted,
    marginTop: 1,
  },
  messages: {
    marginTop: 2,
  },
  footerNote: {
    textAlign: 'center',
    fontSize: 10,
    color: colors.muted,
    marginTop: 4,
    fontFamily: SYSTEM_FONT,
  },
});
