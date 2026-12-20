// @vitest-environment happy-dom
/**
 * 웹 파일 첨부 선택기 — 실제 <input type="file">을 만들고 change/cancel 이벤트로 검증
 *  - 일반 파일: 메타 + localFile(원본 File) + 로컬 미리보기/다운로드용 blob: URI
 *  - 이미지: data URI 미리보기 (기존)
 *  - 동영상(.mp4 · .mov · .webm): localFile + blob: URI 미리보기 (데모 인라인 재생 / 라이브 업로드용)
 */
import { describe, expect, it } from 'vitest';

import { pickFileFromDevice } from '../attachFile';

function currentInput(): HTMLInputElement {
  const input = document.querySelector('input[type="file"]') as HTMLInputElement | null;
  if (!input) throw new Error('input[type="file"]이 생성되지 않음');
  return input;
}

async function pickWith(file: File) {
  const pending = pickFileFromDevice();
  const input = currentInput();
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  input.dispatchEvent(new Event('change'));
  return pending;
}

describe('웹 파일 선택기 (<input type="file">)', () => {
  it('일반 파일을 고르면 파일명 · 형식 · 크기 · 원본 File · blob 미리보기 URI를 돌려주고 input을 정리한다', async () => {
    const file = new File(['hello'], 'notes.txt', { type: 'text/plain' });
    const result = await pickWith(file);
    expect(result.status).toBe('picked');
    if (result.status !== 'picked') return;
    expect(result.file.name).toBe('notes.txt');
    expect(result.file.mimeType).toBe('text/plain');
    expect(result.file.sizeBytes).toBe(5);
    // 라이브 업로드용 원본 File
    expect(result.file.localFile).toBe(file);
    // 데모 모드에서 탭해 열기/다운로드할 수 있는 blob: URL
    expect(result.file.uri?.startsWith('blob:')).toBe(true);
    expect(document.querySelector('input[type="file"]')).toBeNull();
  });

  it('이미지는 말풍선 미리보기용 data URI를 함께 돌려준다', async () => {
    const file = new File([new Uint8Array([1, 2, 3, 4])], 'cat.png', { type: 'image/png' });
    const result = await pickWith(file);
    expect(result.status).toBe('picked');
    if (result.status !== 'picked') return;
    expect(result.file.name).toBe('cat.png');
    expect(result.file.mimeType).toBe('image/png');
    expect(result.file.sizeBytes).toBe(4);
    expect(result.file.uri?.startsWith('data:image/png;base64,')).toBe(true);
    expect(result.file.localFile).toBe(file);
  });

  it('동영상(.mp4)을 고르면 localFile과 blob: 미리보기 URI를 돌려준다', async () => {
    const file = new File([new Uint8Array([0, 1, 2, 3, 4])], 'clip.mp4', { type: 'video/mp4' });
    const result = await pickWith(file);
    expect(result.status).toBe('picked');
    if (result.status !== 'picked') return;
    expect(result.file.name).toBe('clip.mp4');
    expect(result.file.mimeType).toBe('video/mp4');
    expect(result.file.sizeBytes).toBe(5);
    expect(result.file.localFile).toBe(file);
    expect(result.file.uri?.startsWith('blob:')).toBe(true);
  });

  it('형식이 비어 있으면 확장자로 추정한다 (pdf · mov · webm)', async () => {
    const pdf = await pickWith(new File(['%PDF-1.4'], '기획서.pdf', { type: '' }));
    expect(pdf.status === 'picked' && pdf.file.mimeType).toBe('application/pdf');

    const mov = await pickWith(new File([new Uint8Array([1])], 'iphone.MOV', { type: '' }));
    expect(mov.status === 'picked' && mov.file.mimeType).toBe('video/quicktime');

    const webm = await pickWith(new File([new Uint8Array([1])], 'screen.webm', { type: '' }));
    expect(webm.status === 'picked' && webm.file.mimeType).toBe('video/webm');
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
