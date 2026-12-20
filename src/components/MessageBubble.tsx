import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';

import { formatFileSize } from '../domain/attachments';
import { getEmotion } from '../domain/emotions';
import { scaleFontSize } from '../domain/fonts';
import { MENTION_ALL_TOKENS } from '../domain/mentions';
import { getMessageTranslation } from '../domain/translation';
import type { Artifact, Locale, Member, Message } from '../domain/types';
import { useI18n } from '../i18n';
import { useRoom } from '../state/RoomContext';
import { colors, radii, roleColor } from '../theme';
import { roleLabelKey } from './roleHelpers';
import { Avatar } from './Avatar';
import { AppButton, Badge } from './ui';

function isKnownMention(token: string, members: readonly Member[]): boolean {
  const lower = token.toLowerCase();
  if (MENTION_ALL_TOKENS.includes(lower) || MENTION_ALL_TOKENS.includes(token)) return true;
  return members.some((m) => m.name.toLowerCase() === lower || m.id === token);
}

function MentionText({
  body,
  members,
  style,
}: {
  body: string;
  members: readonly Member[];
  style?: object;
}) {
  const parts = body.split(/(@[\p{L}\p{N}_]+)/gu);
  return (
    <Text style={style}>
      {parts.map((part, idx) => {
        if (part.startsWith('@') && isKnownMention(part.slice(1), members)) {
          return (
            <Text key={idx} style={styles.mention}>
              {part}
            </Text>
          );
        }
        return <React.Fragment key={idx}>{part}</React.Fragment>;
      })}
    </Text>
  );
}

export function MessageBubble({
  message,
  member,
  artifact,
  onRunArtifact,
  onOpenArtifact,
  onRequestChanges,
}: {
  message: Message;
  member: Member | undefined;
  artifact?: Artifact;
  onRunArtifact?: (artifactId: string) => void;
  onOpenArtifact?: (artifactId: string) => void;
  onRequestChanges?: (memberName: string) => void;
}) {
  const { t, locale } = useI18n();
  const { members, me, room } = useRoom();
  const isMine = message.memberId === me.id;
  const emotion = getEmotion(message.emotion);
  const view = getMessageTranslation(message, locale, room.translateEnabled);
  const palette = member ? roleColor[member.kind] : roleColor.human;
  // 글씨 크기 4단계(1단계 14px → 4단계 20px) — 말풍선 본문·번역에 즉시 반영
  const fontSize = room.background.fontSize;

  const responderNames = (message.responderIds ?? [])
    .map((id) => members.find((m) => m.id === id)?.name)
    .filter((n): n is string => Boolean(n));

  return (
    <View style={styles.row}>
      <Avatar
        uri={member?.avatarUri}
        ring={member?.avatarRing}
        size={34}
        showAddBadge={isMine}
        emotionFace={emotion?.face}
        testID="message_avatar"
      />
      <View style={styles.content}>
        <View style={styles.metaRow}>
          <Text style={styles.name} numberOfLines={1}>
            {member?.name ?? '?'}
          </Text>
          {member ? (
            <Badge
              label={t(roleLabelKey(member.kind, member.isOwner))}
              bg={palette.bg}
              fg={palette.fg}
              style={styles.roleBadge}
            />
          ) : null}
          {emotion ? (
            <Text
              accessibilityLabel={t(`emotion_${emotion.id}` as 'emotion_happy')}
              style={styles.emotionBadge}
            >
              {emotion.emoji}
            </Text>
          ) : null}
          <MessageTime createdAt={message.createdAt} />
        </View>

        <View style={[styles.bubble, isMine && styles.bubbleMine]}>
          {message.attachments && message.attachments.length > 0 ? (
            <View style={styles.attachments} testID="message_attachments">
              {message.attachments.map((att) =>
                att.kind === 'image' && att.uri ? (
                  <View key={att.id} style={styles.attachImageBox} testID={`message_attachment_image_${att.id}`}>
                    <Image
                      testID={`message_attachment_image_${att.id}_img`}
                      source={{ uri: att.uri }}
                      resizeMode="cover"
                      accessibilityLabel={att.name}
                      style={styles.attachImage}
                    />
                    <Text style={styles.attachImageName} numberOfLines={1}>
                      📷 {att.name}
                    </Text>
                  </View>
                ) : (
                  <View key={att.id} style={styles.attachFileCard} testID={`message_attachment_file_${att.id}`}>
                    <Text style={styles.attachFileIcon}>📎</Text>
                    <View style={styles.attachFileInfo}>
                      <Text style={styles.attachFileName} numberOfLines={1}>
                        {att.name}
                      </Text>
                      <Text style={styles.attachFileSize}>{formatFileSize(att.sizeBytes)}</Text>
                    </View>
                  </View>
                ),
              )}
            </View>
          ) : null}
          {message.body.trim().length > 0 ? (
            <MentionText
              body={message.body}
              members={members}
              style={{
                fontSize: scaleFontSize(14, fontSize),
                lineHeight: scaleFontSize(20, fontSize),
                color: colors.text,
              }}
            />
          ) : null}

          {view.requested ? (
            view.translated && view.translation ? (
              <View style={styles.translationBox}>
                <View style={styles.translationHead}>
                  <Badge label={`🌐 ${t('translateBadge')}`} bg={colors.purpleSoft} fg={colors.purple} />
                  <Text style={styles.translationLang}>
                    {view.sourceLang.toUpperCase()} → {view.targetLang.toUpperCase()}
                  </Text>
                </View>
                <Text
                  style={[
                    styles.translationText,
                    {
                      fontSize: scaleFontSize(13, fontSize),
                      lineHeight: scaleFontSize(18, fontSize),
                    },
                  ]}
                >
                  {view.translation}
                </Text>
              </View>
            ) : (
              <Text style={styles.translationUnavailable}>… {t('translateUnavailable')}</Text>
            )
          ) : null}
        </View>

        {artifact ? (
          <ArtifactCard
            artifact={artifact}
            onRun={() => onRunArtifact?.(artifact.id)}
            onOpenFile={() => onOpenArtifact?.(artifact.id)}
            onRequestChanges={() => onRequestChanges?.(member?.name ?? '')}
          />
        ) : null}

        {message.respondMode ? (
          <Text style={styles.responder}>
            {responderNames.length > 0
              ? t('sentResponders', { names: responderNames.join(', ') })
              : t('noResponders')}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/**
 * 말풍선 시각 — 상대 시간("3분 전") 대신 실제 시계 시각을 현재 언어로 표시한다.
 * ISO 시각에서 바로 계산하므로 시간이 흐르며 바뀌지 않고, 타이머(useNow)도 없다.
 */
function MessageTime({ createdAt }: { createdAt: string }) {
  const { formatMessageTime } = useI18n();
  return <Text style={styles.time}>{formatMessageTime(createdAt)}</Text>;
}

function ArtifactCard({
  artifact,
  onRun,
  onOpenFile,
  onRequestChanges,
}: {
  artifact: Artifact;
  onRun: () => void;
  onOpenFile: () => void;
  onRequestChanges: () => void;
}) {
  const { t } = useI18n();
  const firstLine = artifact.code.split('\n').find((l) => l.trim().length > 0) ?? '';
  return (
    <View style={styles.artifact} testID={`artifact_${artifact.id}`}>
      <View style={styles.artifactHead}>
        <Badge label={t('artifactBadge')} bg={colors.purpleSoft} fg={colors.purple} />
        <Text style={styles.artifactRuns}>
          ▶ {artifact.runCount}
          {artifact.saved ? ` · 💾 ${t('sandboxSaved')}` : ''}
        </Text>
      </View>
      <Text style={styles.artifactTitle}>{artifact.title}</Text>
      <Text style={styles.artifactCode} numberOfLines={1}>
        {firstLine}
      </Text>
      <View style={styles.artifactButtons}>
        <AppButton small label={`▶ ${t('runNow')}`} onPress={onRun} tone="primary" testID={`run_${artifact.id}`} />
        <AppButton small label={`📄 ${t('openFile')}`} onPress={onOpenFile} tone="ghost" />
        <AppButton small label={`✏️ ${t('requestChanges')}`} onPress={onRequestChanges} tone="subtle" />
      </View>
    </View>
  );
}

// MessageBubble이 RoomProvider 없이 단독으로도 렌더될 수 있게 하는 안전 접근
const styles = StyleSheet.create({
  row: {
    width: '100%',
    maxWidth: '100%',
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    marginBottom: 12,
  },
  content: {
    flex: 1,
    minWidth: 0,
    maxWidth: '100%',
    gap: 4,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  name: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.text,
  },
  roleBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  emotionBadge: {
    fontSize: 13,
  },
  time: {
    marginLeft: 'auto',
    fontSize: 10,
    color: colors.muted,
  },
  bubble: {
    maxWidth: '100%',
    minWidth: 0,
    backgroundColor: colors.card,
    borderRadius: 16,
    borderTopLeftRadius: 4,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 11,
    paddingVertical: 9,
  },
  bubbleMine: {
    backgroundColor: colors.mintSoft,
    borderColor: colors.borderStrong,
  },
  mention: {
    color: colors.teal,
    fontWeight: '800',
  },
  attachments: {
    maxWidth: '100%',
    minWidth: 0,
    gap: 6,
    marginBottom: 4,
  },
  attachImageBox: {
    gap: 3,
    alignSelf: 'flex-start',
  },
  attachImage: {
    width: 176,
    maxWidth: '100%',
    height: 132,
    borderRadius: radii.md,
    backgroundColor: colors.mintSoft,
    borderWidth: 1,
    borderColor: colors.border,
  },
  attachImageName: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.muted,
    maxWidth: 176,
  },
  attachFileCard: {
    maxWidth: '100%',
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.cream,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 9,
    paddingVertical: 7,
  },
  attachFileIcon: {
    fontSize: 16,
  },
  attachFileInfo: {
    flex: 1,
    minWidth: 0,
  },
  attachFileName: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.text,
  },
  attachFileSize: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.muted,
  },
  translationBox: {
    marginTop: 8,
    padding: 8,
    borderRadius: radii.sm,
    backgroundColor: colors.purpleSoft,
    borderWidth: 1,
    borderColor: '#DCD7F7',
    gap: 4,
  },
  translationHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  translationLang: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.purple,
  },
  translationText: {
    fontSize: 13,
    lineHeight: 18,
    color: '#3D328F',
  },
  translationUnavailable: {
    marginTop: 6,
    fontSize: 11,
    color: colors.muted,
    fontStyle: 'italic',
  },
  responder: {
    fontSize: 10,
    color: colors.muted,
    marginLeft: 2,
  },
  artifact: {
    marginTop: 6,
    backgroundColor: colors.card,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: '#D8D2F6',
    padding: 11,
    gap: 6,
  },
  artifactHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  artifactRuns: {
    fontSize: 11,
    color: colors.muted,
    fontWeight: '700',
  },
  artifactTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.text,
  },
  artifactCode: {
    fontSize: 11,
    color: colors.muted,
    fontFamily: 'monospace',
  },
  artifactButtons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 2,
  },
});
