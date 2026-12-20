/**
 * 파일 첨부 선택기 (웹)
 *  - expo-document-picker 같은 추가 패키지 없이 브라우저의 <input type="file">로 파일을 고른다
 *  - 고른 파일은 파일명 · 형식 · 크기만 뽑고, 이미지는 말풍선 미리보기용 data URI를 함께 읽는다
 */

import { guessMimeType } from '../domain/attachments';

export interface PickedFile {
  name: string;
  mimeType?: string;
  sizeBytes: number;
  /** 이미지면 미리보기용 data URI */
  uri?: string;
}

export type PickFileResult =
  | { status: 'picked'; file: PickedFile }
  | { status: 'canceled' }
  | { status: 'unsupported' };

export function isFilePickerSupported(): boolean {
  return typeof document !== 'undefined';
}

function readAsDataUrl(file: Blob): Promise<string | undefined> {
  return new Promise((resolve) => {
    try {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : undefined);
      reader.onerror = () => resolve(undefined);
      reader.readAsDataURL(file);
    } catch {
      resolve(undefined);
    }
  });
}

export function pickFileFromDevice(): Promise<PickFileResult> {
  if (typeof document === 'undefined') return Promise.resolve({ status: 'unsupported' });

  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.setAttribute('data-testid', 'composer_file_input');
    input.style.position = 'fixed';
    input.style.left = '-9999px';
    input.style.top = '0';
    input.style.width = '1px';
    input.style.height = '1px';
    input.style.opacity = '0';

    let settled = false;
    const cleanup = () => {
      if (input.parentNode) input.parentNode.removeChild(input);
    };
    const finish = (result: PickFileResult) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(result);
    };

    input.addEventListener('cancel', () => finish({ status: 'canceled' }));
    input.addEventListener('change', () => {
      const file = input.files && input.files[0];
      if (!file) {
        finish({ status: 'canceled' });
        return;
      }
      const mimeType = file.type || guessMimeType(file.name);
      const base = { name: file.name || 'file', mimeType, sizeBytes: file.size ?? 0 };
      if ((mimeType ?? '').startsWith('image/')) {
        void readAsDataUrl(file).then((uri) => finish({ status: 'picked', file: { ...base, uri } }));
      } else {
        finish({ status: 'picked', file: base });
      }
    });

    document.body.appendChild(input);
    input.click();
  });
}
