import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Image, Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import {
  attachmentDownloadHref,
  DEFAULT_VIDEO_ASPECT_RATIO,
  formatFileSize,
  isVideoAttachment,
  videoAspectRatio,
  videoBoxSize,
} from '../domain/attachments';
import { getEmotion } from '../domain/emotions';
import { scaleFontSize } from '../domain/fonts';
import { MENTION_ALL_TOKENS } from '../domain/mentions';
import { getMessageTranslation } from '../domain/translation';
import type { Artifact, Locale, Member, Message, MessageAttachment } from '../domain/types';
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
              {message.attachments.map((att) => {
                if (isVideoAttachment(att)) {
                  return (
                    <VideoAttachmentCard
                      key={att.id}
                      att={att}
                      pending={Boolean(message.pending)}
                    />
                  );
                }
                if (att.kind === 'image' && att.uri) {
                  return (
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
                  );
                }
                return (
                  <FileAttachmentCard key={att.id} att={att} pending={Boolean(message.pending)} />
                );
              })}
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
 * 첨부 다운로드·열기 링크 — 웹은 실제 <a>(새 탭/다운로드)로 렌더해 우클릭·길게 누르기·접근성까지 브라우저 기본 동작을 따른다.
 */
function AttachmentAnchor({
  href,
  download,
  testID,
  style,
  label,
}: {
  href: string;
  download?: string;
  testID: string;
  style: Record<string, unknown>;
  label: string;
}) {
  if (Platform.OS === 'web') {
    return React.createElement(
      'a',
      {
        href,
        download: download || undefined,
        target: download ? undefined : '_blank',
        rel: download ? undefined : 'noopener noreferrer',
        'data-testid': testID,
        style: style as React.CSSProperties,
      },
      label,
    );
  }
  return (
    <Pressable
      testID={testID}
      accessibilityRole="link"
      onPress={() => {
        if (href) void Linking.openURL(href);
      }}
    >
      <Text style={styles.downloadLinkText}>{label}</Text>
    </Pressable>
  );
}

/**
 * 동영상 첨부 — 웹은 인라인 <video controls playsInline preload="metadata"> 플레이어로 바로 재생한다.
 *  - 9:16 세로·16:9 가로 모두 말풍선 폭 안에서 비율을 유지하도록 videoBoxSize 로 박스 크기를 정하고,
 *    영상 메타데이터가 로드되면 실제 videoWidth/videoHeight 비율로 박스를 맞춘다.
 *  - 서명 URL이 만료돼 재생에 실패하면 storagePath 로 새 서명 URL을 한 번 발급받아 다시 연결한다.
 *  - 아래에 파일명 · 크기 · 다운로드 버튼을 둔다.
 */
function VideoAttachmentCard({ att, pending }: { att: MessageAttachment; pending?: boolean }) {
  const { t } = useI18n();
  const { resolveAttachmentUrl } = useRoom();
  const [ratio, setRatio] = useState(DEFAULT_VIDEO_ASPECT_RATIO);
  const [src, setSrc] = useState<string | undefined>(att.uri);
  const [uploading, setUploading] = useState(false);
  const [failed, setFailed] = useState(false);
  const refreshedRef = useRef(false);

  useEffect(() => {
    setSrc(att.uri);
    setFailed(false);
    refreshedRef.current = false;
  }, [att.id, att.uri]);

  const refreshUrl = useCallback(async () => {
    if (!att.storagePath || uploading) return;
    setUploading(true);
    try {
      const fresh = await resolveAttachmentUrl(att.storagePath);
      if (fresh) {
        setSrc(fresh);
        setFailed(false);
      } else {
        setFailed(true);
      }
    } catch {
      setFailed(true);
    } finally {
      setUploading(false);
    }
  }, [att.storagePath, uploading, resolveAttachmentUrl]);

  // uri 가 없고 storagePath 만 있으면(서명 URL 미발급) 바로 새 서명 URL을 요청한다
  useEffect(() => {
    if (src || !att.storagePath || refreshedRef.current) return;
    refreshedRef.current = true;
    void refreshUrl();
  }, [src, att.storagePath, refreshUrl]);

  const handleError = () => {
    if (!att.storagePath || refreshedRef.current) {
      setFailed(true);
      return;
    }
    refreshedRef.current = true;
    void refreshUrl();
  };

  const { width, height } = videoBoxSize(ratio);
  const downloadHref = src ? attachmentDownloadHref(src, att.name) : '';

  return (
    <View style={styles.videoCard} testID={`message_attachment_video_${att.id}`}>
      <View style={[styles.videoFrame, { width, height }]}>
        {Platform.OS === 'web' && src ? (
          React.createElement('video', {
            'data-testid': `message_attachment_video_${att.id}_player`,
            'aria-label': att.name,
            src,
            controls: true,
            playsInline: true,
            preload: 'metadata',
            style: {
              width: '100%',
              height: '100%',
              objectFit: 'contain',
              backgroundColor: '#000',
              borderRadius: radii.md,
              display: 'block',
            },
            onLoadedMetadata: (e: React.SyntheticEvent<HTMLVideoElement>) => {
              const v = e.currentTarget;
              setRatio(videoAspectRatio(v.videoWidth, v.videoHeight));
            },
            onError: handleError,
          })
        ) : (
          <Pressable
            testID={`message_attachment_video_${att.id}_open`}
            accessibilityRole="button"
            accessibilityLabel={`▶ ${att.name}`}
            onPress={() => {
              if (src) void Linking.openURL(src);
            }}
            style={styles.videoFallback}
          >
            <Text style={styles.videoFallbackIcon}>▶</Text>
            <Text style={styles.videoFallbackText} numberOfLines={2}>
              {att.name}
            </Text>
          </Pressable>
        )}
        {failed ? (
          <Text style={styles.videoFailedText} testID={`message_attachment_video_${att.id}_failed`}>
            {t('videoPlayFailed')}
          </Text>
        ) : null}
      </View>
      <View style={styles.videoMetaRow}>
        <Text style={styles.videoName} numberOfLines={1}>
          🎬 {att.name}
          {att.sizeBytes > 0 ? ` · ${formatFileSize(att.sizeBytes)}` : ''}
        </Text>
        {downloadHref ? (
          <AttachmentAnchor
            href={downloadHref}
            download={att.name}
            testID={`message_attachment_video_download_${att.id}`}
            style={downloadLinkStyle}
            label={`⬇ ${t('attachmentDownload')}`}
          />
        ) : null}
      </View>
      {pending ? (
        <Text style={styles.uploadingText} testID={`message_attachment_uploading_${att.id}`}>
          ⏳ {t('attachmentUploading')}
        </Text>
      ) : null}
    </View>
  );
}

/**
 * 일반 파일 첨부 카드 — uri(로컬 blob: · Supabase 서명 URL)가 있으면 카드를 탭해 다운로드/열기할 수 있다.
 * (데모는 blob: URL, 라이브 방은 room-files 서명 URL. 서명 URL이 없고 storagePath만 있으면 발급받는다)
 */
function FileAttachmentCard({ att, pending }: { att: MessageAttachment; pending?: boolean }) {
  const { t } = useI18n();
  const { resolveAttachmentUrl } = useRoom();
  const [src, setSrc] = useState<string | undefined>(att.uri);
  const resolvingRef = useRef(false);

  useEffect(() => {
    setSrc(att.uri);
    resolvingRef.current = false;
  }, [att.id, att.uri]);

  useEffect(() => {
    if (src || !att.storagePath || resolvingRef.current) return;
    resolvingRef.current = true;
    void resolveAttachmentUrl(att.storagePath)
      .then((fresh) => {
        if (fresh) setSrc(fresh);
      })
      .catch(() => undefined);
  }, [src, att.storagePath, resolveAttachmentUrl]);

  const href = src ? attachmentDownloadHref(src, att.name) : '';
  const cardContent = (
    <>
      <Text style={styles.attachFileIcon}>📎</Text>
      <View style={styles.attachFileInfo}>
        <Text style={styles.attachFileName} numberOfLines={1}>
          {att.name}
        </Text>
        <Text style={styles.attachFileSize}>
          {formatFileSize(att.sizeBytes)}
          {pending ? ` · ⏳ ${t('attachmentUploading')}` : ''}
        </Text>
      </View>
      {href ? (
        <Text style={styles.attachFileAction}>{`⬇ ${t('attachmentDownload')}`}</Text>
      ) : null}
    </>
  );

  return (
    <View style={styles.attachFileCardWrap} testID={`message_attachment_file_${att.id}`}>
      {Platform.OS === 'web' && href ? (
        React.createElement(
          'a',
          {
            href,
            download: att.name,
            'data-testid': `message_attachment_file_link_${att.id}`,
            style: fileCardLinkStyle as React.CSSProperties,
          },
          cardContent,
        )
      ) : (
        <View style={styles.attachFileCard}>{cardContent}</View>
      )}
    </View>
  );
}

/** 다운로드 링크 — react-native 스타일이 아닌 웹 <a> 용 CSS */
const downloadLinkStyle: Record<string, unknown> = {
  color: colors.teal,
  fontSize: 11,
  fontWeight: 800,
  textDecoration: 'none',
  whiteSpace: 'nowrap',
  backgroundColor: colors.mintSoft,
  border: `1px solid ${colors.borderStrong}`,
  borderRadius: 6,
  padding: '3px 7px',
  display: 'inline-block',
};

const fileCardLinkStyle: Record<string, unknown> = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  width: '100%',
  minWidth: 0,
  maxWidth: '100%',
  textDecoration: 'none',
  color: 'inherit',
  backgroundColor: colors.cream,
  borderRadius: radii.md,
  border: `1px solid ${colors.border}`,
  padding: '7px 9px',
  cursor: 'pointer',
};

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
  videoCard: {
    maxWidth: '100%',
    minWidth: 0,
    gap: 4,
    alignSelf: 'flex-start',
  },
  videoFrame: {
    maxWidth: '100%',
    minWidth: 0,
    borderRadius: radii.md,
    overflow: 'hidden',
    backgroundColor: '#000',
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  videoFallback: {
    flex: 1,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    padding: 8,
  },
  videoFallbackIcon: {
    fontSize: 24,
    color: colors.white,
  },
  videoFallbackText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.white,
    textAlign: 'center',
  },
  videoFailedText: {
    position: 'absolute',
    bottom: 4,
    left: 6,
    right: 6,
    fontSize: 10,
    fontWeight: '700',
    color: colors.white,
    textAlign: 'center',
  },
  videoMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    maxWidth: '100%',
    minWidth: 0,
  },
  videoName: {
    flexShrink: 1,
    minWidth: 0,
    fontSize: 11,
    fontWeight: '800',
    color: colors.text,
  },
  downloadingText: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.muted,
  },
  downloadLinkText: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.teal,
  },
  uploadingText: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.muted,
  },
  attachFileCardWrap: {
    maxWidth: '100%',
    minWidth: 0,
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
  attachFileAction: {
    fontSize: 10,
    fontWeight: '800',
    color: colors.teal,
    flexShrink: 0,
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
