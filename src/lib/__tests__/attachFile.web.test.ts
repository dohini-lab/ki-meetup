// @vitest-environment happy-dom
/**
 * 웹 파일 첨부 선택기 — 실제 <input type="file">을 만들고 change/cancel 이벤트로 검증
 */
import { describe, expect, it } from 'vitest';

import { pickFileFromDevice } from '../attachFile';

function currentInput(): HTMLInputElement {
  const input = document.querySelector('input[type="file"]') as HTMLInputElement | null;
  if (!input) throw new Error('input[type="file"]이 생성되지 않음');
  return input;
}

describe('웹 파일 선택기 (<input type="file">)', () => {
  it('일반 파일을 고르면 파일명 · 형식 · 크기를 돌려주고 input을 정리한다', async () => {
    const pending = pickFileFromDevice();
    const input = currentInput();
    const file = new File(['hello'], 'notes.txt', { type: 'text/plain' });
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.dispatchEvent(new Event('change'));

    const result = await pending;
    expect(result).toEqual({
      status: 'picked',
      file: { name: 'notes.txt', mimeType: 'text/plain', sizeBytes: 5 },
    });
    expect(result.status === 'picked' && result.file.uri).toBeUndefined();
    expect(document.querySelector('input[type="file"]')).toBeNull();
  });

  it('이미지는 말풍선 미리보기용 data URI를 함께 돌려준다', async () => {
    const pending = pickFileFromDevice();
    const input = currentInput();
    const file = new File([new Uint8Array([1, 2, 3, 4])], 'cat.png', { type: 'image/png' });
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.dispatchEvent(new Event('change'));

    const result = await pending;
    expect(result.status).toBe('picked');
    if (result.status !== 'picked') return;
    expect(result.file.name).toBe('cat.png');
    expect(result.file.mimeType).toBe('image/png');
    expect(result.file.sizeBytes).toBe(4);
    expect(result.file.uri?.startsWith('data:image/png;base64,')).toBe(true);
  });

  it('형식이 비어 있으면 확장자로 추정한다', async () => {
    const pending = pickFileFromDevice();
    const input = currentInput();
    const file = new File(['%PDF-1.4'], '기획서.pdf', { type: '' });
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.dispatchEvent(new Event('change'));

    const result = await pending;
    expect(result.status).toBe('picked');
    if (result.status !== 'picked') return;
    expect(result.file.mimeType).toBe('application/pdf');
  });

  it('선택을 취소하면 canceled', async () => {
    const pending = pickFileFromDevice();
    const input = currentInput();
    input.dispatchEvent(new Event('cancel'));

    const result = await pending;
    expect(result).toEqual({ status: 'canceled' });
    expect(document.querySelector('input[type="file"]')).toBeNull();
  });
});
