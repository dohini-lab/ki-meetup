import { describe, expect, it } from 'vitest';

import { attachmentSummary, formatFileSize, guessMimeType } from '../attachments';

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

  it('첨부 요약 라벨: 사진은 이름, 파일은 이름(크기)', () => {
    expect(
      attachmentSummary({ id: 'a1', kind: 'image', name: 'cat.png', mimeType: 'image/png', sizeBytes: 2048 }),
    ).toBe('cat.png');
    expect(attachmentSummary({ id: 'a2', kind: 'file', name: '기획서.pdf', sizeBytes: 15360 })).toBe(
      '기획서.pdf (15 KB)',
    );
    expect(attachmentSummary({ id: 'a3', kind: 'file', name: 'empty.txt', sizeBytes: 0 })).toBe('empty.txt');
  });
});
