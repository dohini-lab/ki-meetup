import { describe, expect, it } from 'vitest';

import {
  attachmentDownloadHref,
  attachmentSummary,
  buildRoomFilePath,
  formatFileSize,
  guessMimeType,
  isBlobUri,
  isVideoAttachment,
  isVideoMime,
  MAX_ROOM_FILE_BYTES,
  MAX_VIDEO_ATTACHMENT_BYTES,
  resolveAttachmentKind,
  revokeObjectUrl,
  ROOM_FILES_BUCKET,
  sanitizeStorageFileName,
  videoAspectRatio,
  videoBoxSize,
} from '../attachments';

describe('채팅 첨부 공용 규칙', () => {
  it('파일 크기를 B · KB · MB로 읽기 쉽게 표시한다', () => {
    expect(formatFileSize(0)).toBe('0 B');
    expect(formatFileSize(512)).toBe('512 B');
    expect(formatFileSize(2048)).toBe('2.0 KB');
    expect(formatFileSize(15360)).toBe('15 KB');
    expect(formatFileSize(1024 * 1024 * 2.5)).toBe('2.5 MB');
    expect(formatFileSize(1024 * 1024 * 20)).toBe('20 MB');
  });

  it('확장자로 MIME 형식을 추정한다 (선택기가 MIME을 안 줄 때)', () => {
    expect(guessMimeType('cat.PNG')).toBe('image/png');
    expect(guessMimeType('photo.jpeg')).toBe('image/jpeg');
    expect(guessMimeType('notes.md')).toBe('text/plain');
    expect(guessMimeType('기획서.pdf')).toBe('application/pdf');
    expect(guessMimeType('unknown.bin')).toBeUndefined();
  });

  it('동영상 확장자(.mp4 · .mov · .webm · .m4v · .ogv)로 video/… MIME을 추정한다', () => {
    expect(guessMimeType('clip.mp4')).toBe('video/mp4');
    expect(guessMimeType('CLIP.MOV')).toBe('video/quicktime');
    expect(guessMimeType('screen.webm')).toBe('video/webm');
    expect(guessMimeType('iphone.m4v')).toBe('video/x-m4v');
    expect(guessMimeType('sample.ogv')).toBe('video/ogg');
  });

  it('파일명·MIME으로 첨부 종류(image · video · file)를 판별한다', () => {
    expect(resolveAttachmentKind('cat.png', 'image/png')).toBe('image');
    expect(resolveAttachmentKind('clip.mp4', 'video/mp4')).toBe('video');
    expect(resolveAttachmentKind('clip.mov', '')).toBe('video');
    expect(resolveAttachmentKind('화면녹화.webm', undefined)).toBe('video');
    expect(resolveAttachmentKind('기획서.pdf', 'application/pdf')).toBe('file');
    expect(resolveAttachmentKind('unknown.bin', undefined)).toBe('file');
    expect(isVideoMime('video/quicktime')).toBe(true);
    expect(isVideoMime('image/mp4')).toBe(false);
    expect(isVideoMime(undefined)).toBe(false);
    expect(isVideoAttachment({ kind: 'video' })).toBe(true);
    expect(isVideoAttachment({ kind: 'file', mimeType: 'video/webm' })).toBe(true);
    expect(isVideoAttachment({ kind: 'file', mimeType: 'application/pdf' })).toBe(false);
  });

  it('첨부 요약 라벨: 사진은 이름, 파일·동영상은 이름(크기)', () => {
    expect(
      attachmentSummary({ id: 'a1', kind: 'image', name: 'cat.png', mimeType: 'image/png', sizeBytes: 2048 }),
    ).toBe('cat.png');
    expect(attachmentSummary({ id: 'a2', kind: 'file', name: '기획서.pdf', sizeBytes: 15360 })).toBe(
      '기획서.pdf (15 KB)',
    );
    expect(attachmentSummary({ id: 'a3', kind: 'file', name: 'empty.txt', sizeBytes: 0 })).toBe('empty.txt');
    expect(attachmentSummary({ id: 'a4', kind: 'video', name: 'clip.mp4', mimeType: 'video/mp4', sizeBytes: 2 * 1024 * 1024 })).toBe(
      'clip.mp4 (2.0 MB)',
    );
  });

  it('동영상·파일 업로드 상한은 50MB이고 room-files 버킷 이름이 고정돼 있다', () => {
    expect(MAX_VIDEO_ATTACHMENT_BYTES).toBe(50 * 1024 * 1024);
    expect(MAX_ROOM_FILE_BYTES).toBe(50 * 1024 * 1024);
    expect(ROOM_FILES_BUCKET).toBe('room-files');
  });
});

describe('인라인 동영상 플레이어 반응형 박스 (9:16 · 16:9)', () => {
  it('16:9 가로 영상은 최대 폭 280 안에서 280×158 로 들어간다', () => {
    const box = videoBoxSize(videoAspectRatio(1920, 1080));
    expect(box).toEqual({ width: 280, height: 158 });
  });

  it('9:16 세로 영상은 최대 높이 420 안에서 236×420 으로 들어간다', () => {
    const box = videoBoxSize(videoAspectRatio(1080, 1920));
    expect(box).toEqual({ width: 236, height: 420 });
  });

  it('메타데이터가 없거나 잘못되면 16:9 기본 비율을 쓴다', () => {
    expect(videoAspectRatio(0, 0)).toBeCloseTo(16 / 9);
    expect(videoAspectRatio(undefined, undefined)).toBeCloseTo(16 / 9);
    expect(videoBoxSize(NaN)).toEqual({ width: 280, height: 158 });
    expect(videoBoxSize(-3)).toEqual({ width: 280, height: 158 });
    // 정사각형 1:1 → 280×280 (최대 높이 420 이내)
    expect(videoBoxSize(1)).toEqual({ width: 280, height: 280 });
  });
});

describe('room-files Storage 경로 ({room_id}/{uuid}/{filename})', () => {
  it('Storage 키는 ASCII만 허용하므로 한글·공백·경로 구분자를 안전한 ASCII 파일명으로 바꾸고 확장자는 보존한다', () => {
    expect(sanitizeStorageFileName('clip.mp4')).toBe('clip.mp4');
    expect(sanitizeStorageFileName('../../etc/passwd')).toBe('passwd');
    expect(sanitizeStorageFileName('my video (final).mov')).toBe('my_video_final.mov');
    expect(sanitizeStorageFileName('a/b\\c.webm')).toBe('c.webm');
    // 한글 파일명은 'file' + 확장자로 — 원본 이름은 attachments.name 에 그대로 남는다
    expect(sanitizeStorageFileName('내 동영상 (최종).mov')).toBe('file.mov');
    expect(sanitizeStorageFileName('회의 메모.txt')).toBe('file.txt');
    expect(sanitizeStorageFileName('')).toBe('file');
    expect(sanitizeStorageFileName('...')).toBe('file');
    // 아주 긴 ASCII 이름은 80자로 줄인다 (확장자 보존)
    const long = `${'a'.repeat(120)}.mp4`;
    const sanitized = sanitizeStorageFileName(long);
    expect(sanitized.length).toBe(80);
    expect(sanitized.endsWith('.mp4')).toBe(true);
    expect(sanitized).toBe(`${'a'.repeat(76)}.mp4`);
    // 어떤 이름이든 Storage 키는 ASCII [A-Za-z0-9._-] 만 포함한다
    for (const name of ['clip.mp4', '내 동영상 (최종).mov', '회의 메모.txt', '日本語 ファイル.zip', '...']) {
      expect(sanitizeStorageFileName(name)).toMatch(/^[A-Za-z0-9._-]+$/);
    }
  });

  it('경로는 {room_id}/{uuid}/{filename} 형식으로 만든다', () => {
    expect(
      buildRoomFilePath('9a518133-d176-4c09-9726-0709e71514a8', 'clip.mp4', '11111111-2222-4333-8444-555555555555'),
    ).toBe('9a518133-d176-4c09-9726-0709e71514a8/11111111-2222-4333-8444-555555555555/clip.mp4');
    expect(buildRoomFilePath('room-1', '../secret.mp4', 'u1')).toBe('room-1/u1/secret.mp4');
  });
});

describe('로컬 미리보기(blob:) · 다운로드 링크 도우미', () => {
  it('blob: URI만 objectURL로 판별·해제한다', () => {
    expect(isBlobUri('blob:http://localhost/abc')).toBe(true);
    expect(isBlobUri('data:image/png;base64,AAAA')).toBe(false);
    expect(isBlobUri('https://example.com/a.mp4')).toBe(false);
    expect(isBlobUri(undefined)).toBe(false);

    const revoked: string[] = [];
    const original = URL.revokeObjectURL;
    URL.revokeObjectURL = ((u: string) => {
      revoked.push(u);
    }) as typeof URL.revokeObjectURL;
    try {
      revokeObjectUrl('blob:http://localhost/abc');
      revokeObjectUrl('data:image/png;base64,AAAA');
      revokeObjectUrl('https://example.com/a.mp4');
      revokeObjectUrl(undefined);
      expect(revoked).toEqual(['blob:http://localhost/abc']);
    } finally {
      URL.revokeObjectURL = original;
    }
  });

  it('blob:/data: URI는 그대로, Supabase 서명 URL에는 download=<파일명>을 붙인다', () => {
    expect(attachmentDownloadHref('blob:http://localhost/x', 'clip.mp4')).toBe('blob:http://localhost/x');
    expect(attachmentDownloadHref('data:image/png;base64,AA', 'cat.png')).toBe('data:image/png;base64,AA');
    const signed =
      'https://gjpkdhskhryvtmkncchc.supabase.co/storage/v1/object/sign/room-files/r/u/clip.mp4?token=abc';
    expect(attachmentDownloadHref(signed, 'clip.mp4')).toBe(`${signed}&download=clip.mp4`);
    // 이미 download 파라미터가 있으면 다시 붙이지 않는다
    const already = `${signed}&download=old.mp4`;
    expect(attachmentDownloadHref(already, 'clip.mp4')).toBe(already);
    expect(attachmentDownloadHref('', 'clip.mp4')).toBe('');
  });
});
