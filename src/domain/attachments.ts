/**
 * 채팅 첨부(사진 · 동영상 · 파일) 공용 규칙
 *  - 사진: 미리보기 URI를 함께 보관해 말풍선에 썸네일로 표시
 *  - 동영상(.mp4 · .mov · .webm …): 말풍선 안 인라인 <video> 플레이어로 바로 재생
 *  - 파일: 파일명·크기·형식만 보관해 말풍선에 파일 카드로 표시
 *  - 라이브 방에서는 동영상·파일(웹 사진 포함)을 Supabase Storage `room-files` 버킷에 업로드한다
 */

import type { MessageAttachment } from './types';

export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024; // 10MB (기존 값 유지)
/** 동영상 · 일반 파일 업로드 상한 (Supabase room-files 버킷 file_size_limit 과 동일) */
export const MAX_VIDEO_ATTACHMENT_BYTES = 50 * 1024 * 1024; // 50MB
export const MAX_ROOM_FILE_BYTES = 50 * 1024 * 1024; // 50MB

/** Supabase Storage 첨부 버킷 이름 */
export const ROOM_FILES_BUCKET = 'room-files';

/** 파일 크기를 사람이 읽는 문자열로 (B · KB · MB) */
export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) {
    const kb = bytes / 1024;
    return `${kb >= 10 ? Math.round(kb) : kb.toFixed(1)} KB`;
  }
  const mb = bytes / (1024 * 1024);
  return `${mb >= 10 ? Math.round(mb) : mb.toFixed(1)} MB`;
}

/** 파일 확장자로 MIME 형식 추정 (파일 선택기가 MIME을 안 줄 때) */
export function guessMimeType(name: string): string | undefined {
  const lower = name.toLowerCase();
  if (/\.(png|apng)$/.test(lower)) return 'image/png';
  if (/\.(jpe?g)$/.test(lower)) return 'image/jpeg';
  if (/\.(gif)$/.test(lower)) return 'image/gif';
  if (/\.(webp)$/.test(lower)) return 'image/webp';
  if (/\.(heic|heif)$/.test(lower)) return 'image/heic';
  if (/\.(svg)$/.test(lower)) return 'image/svg+xml';
  if (/\.(mp4)$/.test(lower)) return 'video/mp4';
  if (/\.(m4v)$/.test(lower)) return 'video/x-m4v';
  if (/\.(mov)$/.test(lower)) return 'video/quicktime';
  if (/\.(webm)$/.test(lower)) return 'video/webm';
  if (/\.(ogv)$/.test(lower)) return 'video/ogg';
  if (/\.(pdf)$/.test(lower)) return 'application/pdf';
  if (/\.(txt|md)$/.test(lower)) return 'text/plain';
  if (/\.(zip)$/.test(lower)) return 'application/zip';
  return undefined;
}

export function isVideoMime(mimeType: string | undefined | null): boolean {
  return (mimeType ?? '').toLowerCase().startsWith('video/');
}

export function isImageMime(mimeType: string | undefined | null): boolean {
  return (mimeType ?? '').toLowerCase().startsWith('image/');
}

/**
 * 파일명·MIME으로 첨부 종류 판별
 *  - MIME이 없으면 확장자로 추정한다 (예: 동영상 선택기가 video/quicktime 대신 빈 MIME을 주는 경우)
 */
export function resolveAttachmentKind(
  name: string,
  mimeType?: string | null,
): 'image' | 'video' | 'file' {
  const mime = (mimeType || guessMimeType(name) || '').toLowerCase();
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('video/')) return 'video';
  return 'file';
}

export function isImageAttachment(a: Pick<MessageAttachment, 'kind' | 'mimeType'>): boolean {
  return a.kind === 'image';
}

/** 동영상 첨부 판별 — kind='video' 이거나 MIME이 video/… (레거시 행 포함) */
export function isVideoAttachment(a: Pick<MessageAttachment, 'kind' | 'mimeType'>): boolean {
  return a.kind === 'video' || isVideoMime(a.mimeType);
}

/** 첨부 요약 라벨 (말풍선 접근성 라벨용) */
export function attachmentSummary(a: MessageAttachment): string {
  if (a.kind === 'image') return a.name;
  return a.sizeBytes > 0 ? `${a.name} (${formatFileSize(a.sizeBytes)})` : a.name;
}

// ---------------------------------------------------------------------------
// 인라인 동영상 플레이어 크기 (9:16 세로 · 16:9 가로 모두 말풍선에 깔끔하게)
// ---------------------------------------------------------------------------

export const VIDEO_MAX_WIDTH = 280;
export const VIDEO_MAX_HEIGHT = 420;
export const DEFAULT_VIDEO_ASPECT_RATIO = 16 / 9;

/** videoWidth/videoHeight → 유효한 가로세로 비율 (없으면 16:9) */
export function videoAspectRatio(width?: number, height?: number): number {
  if (
    typeof width === 'number' &&
    typeof height === 'number' &&
    Number.isFinite(width) &&
    Number.isFinite(height) &&
    width > 0 &&
    height > 0
  ) {
    return width / height;
  }
  return DEFAULT_VIDEO_ASPECT_RATIO;
}

/**
 * 플레이어 박스 크기(px) — 가로 영상은 최대 280×158, 세로 9:16 영상은 최대 236×420 안에 비율 그대로 들어간다.
 */
export function videoBoxSize(
  aspectRatio: number = DEFAULT_VIDEO_ASPECT_RATIO,
  maxWidth: number = VIDEO_MAX_WIDTH,
  maxHeight: number = VIDEO_MAX_HEIGHT,
): { width: number; height: number } {
  const ratio =
    Number.isFinite(aspectRatio) && aspectRatio > 0 ? aspectRatio : DEFAULT_VIDEO_ASPECT_RATIO;
  const width = Math.max(1, Math.round(Math.min(maxWidth, maxHeight * ratio)));
  const height = Math.max(1, Math.round(width / ratio));
  return { width, height };
}

// ---------------------------------------------------------------------------
// Supabase Storage `room-files` 경로 ({room_id}/{uuid}/{filename})
// ---------------------------------------------------------------------------

/**
 * Storage 경로에 쓸 안전한 파일명 — Supabase Storage 키는 ASCII 만 허용하므로(AI/한글 키는 400 Invalid key)
 * 영문·숫자·._- 외 문자는 '_'로 바꾸고, 남는 이름이 없으면 'file' + 확장자로 대체한다.
 * 원본 파일명(한글 등)은 attachments.name 에 그대로 보관하고 표시·다운로드 파일명에도 원본을 쓴다.
 */
export function sanitizeStorageFileName(name: string): string {
  const base = (name ?? '').split(/[\\/]/).pop() ?? '';
  const ascii = base
    .normalize('NFKC')
    .replace(/[^A-Za-z0-9._-]+/g, '_')
    .replace(/\.{2,}/g, '.')
    .replace(/_{2,}/g, '_');
  const extMatch = /\.[A-Za-z0-9]{1,10}$/.exec(ascii);
  const ext = extMatch ? extMatch[0] : '';
  const maxStem = Math.max(1, 80 - ext.length);
  let stem = (ext ? ascii.slice(0, -ext.length) : ascii)
    .replace(/^[._]+|_+$/g, '')
    .slice(0, maxStem);
  if (!stem) stem = 'file';
  const out = `${stem}${ext}`;
  return out.length > 0 ? out : 'file';
}

/** room-files 버킷 안 저장 경로: {room_id}/{uuid}/{filename} */
export function buildRoomFilePath(roomId: string, fileName: string, uuid: string): string {
  const room = sanitizeStorageFileName(roomId);
  const id = sanitizeStorageFileName(uuid);
  return `${room}/${id}/${sanitizeStorageFileName(fileName)}`;
}

// ---------------------------------------------------------------------------
// 로컬 미리보기 URL(blob:) · 다운로드 링크 도우미
// ---------------------------------------------------------------------------

export function isBlobUri(uri: string | undefined | null): boolean {
  return typeof uri === 'string' && uri.startsWith('blob:');
}

/** 브라우저 objectURL 해제 — blob: URI가 아니거나 환경에 URL.revokeObjectURL 이 없으면 아무 것도 하지 않는다 */
export function revokeObjectUrl(uri: string | undefined | null): void {
  if (!isBlobUri(uri)) return;
  try {
    if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(uri as string);
    }
  } catch {
    // 이미 해제됐거나 미지원 환경은 무시
  }
}

/**
 * 다운로드 링크 href — blob:/data: URI는 그대로 내려받고,
 * Supabase 서명 URL(http…)은 `download=<파일명>` 쿼리를 붙여 Content-Disposition 첨부로 받게 한다.
 */
export function attachmentDownloadHref(uri: string, name: string): string {
  if (!uri) return '';
  if (uri.startsWith('blob:') || uri.startsWith('data:')) return uri;
  try {
    const url = new URL(uri);
    if (!url.searchParams.has('download')) url.searchParams.set('download', name || 'download');
    return url.toString();
  } catch {
    return uri;
  }
}
