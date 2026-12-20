/**
 * 채팅 첨부(사진 · 파일) 공용 규칙
 *  - 사진: 미리보기 URI를 함께 보관해 말풍선에 썸네일로 표시
 *  - 파일: 파일명·크기·형식만 보관해 말풍선에 파일 카드로 표시
 */

import type { MessageAttachment } from './types';

export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024; // 10MB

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

/** 이미지 파일 확장자로 형식 추정 (파일 선택기가 MIME을 안 줄 때) */
export function guessMimeType(name: string): string | undefined {
  const lower = name.toLowerCase();
  if (/\.(png|apng)$/.test(lower)) return 'image/png';
  if (/\.(jpe?g)$/.test(lower)) return 'image/jpeg';
  if (/\.(gif)$/.test(lower)) return 'image/gif';
  if (/\.(webp)$/.test(lower)) return 'image/webp';
  if (/\.(heic|heif)$/.test(lower)) return 'image/heic';
  if (/\.(svg)$/.test(lower)) return 'image/svg+xml';
  if (/\.(pdf)$/.test(lower)) return 'application/pdf';
  if (/\.(txt|md)$/.test(lower)) return 'text/plain';
  if (/\.(zip)$/.test(lower)) return 'application/zip';
  return undefined;
}

export function isImageAttachment(a: Pick<MessageAttachment, 'kind' | 'mimeType'>): boolean {
  return a.kind === 'image';
}

/** 첨부 요약 라벨 (말풍선 접근성 라벨용) */
export function attachmentSummary(a: MessageAttachment): string {
  if (a.kind === 'image') return a.name;
  return a.sizeBytes > 0 ? `${a.name} (${formatFileSize(a.sizeBytes)})` : a.name;
}
