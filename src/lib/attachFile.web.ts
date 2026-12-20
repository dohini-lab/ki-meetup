/**
 * 파일 첨부 선택기 (웹)
 *  - expo-document-picker 같은 추가 패키지 없이 브라우저의 <input type="file">로 파일을 고른다
 *  - 고른 파일은 파일명 · 형식 · 크기 · 원본 File(localFile)을 뽑고,
 *    이미지는 말풍선 미리보기용 data URI를, 동영상·일반 파일은 로컬 미리보기/다운로드용 blob: URL을 함께 돌려준다.
 *  - 동영상(.mp4 · .mov · .webm …)은 라이브 방에서 Supabase Storage `room-files` 버킷으로 업로드된다.
 */

import { guessMimeType } from '../domain/attachments';

export interface PickedFile {
  name: string;
  mimeType?: string;
  sizeBytes: number;
  /** 이미지=data URI · 동영상/파일=blob: 미리보기 URL */
  uri?: string;
  /** 업로드용 원본 File (라이브 방에서 Supabase Storage로 올릴 때 사용) */
  localFile?: Blob;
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

/** 로컬 미리보기·다운로드용 objectURL — 미지원 환경(happy-dom 등 일부)에서는 undefined */
function createObjectUrlSafe(file: Blob): string | undefined {
  try {
    if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      return URL.createObjectURL(file);
    }
  } catch {
    // objectURL을 만들 수 없으면 미리보기 URI 없이 메타만 돌려준다
  }
  return undefined;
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
      const base = { name: file.name || 'file', mimeType, sizeBytes: file.size ?? 0, localFile: file };
      if ((mimeType ?? '').startsWith('image/')) {
        void readAsDataUrl(file).then((uri) => finish({ status: 'picked', file: { ...base, uri } }));
      } else {
        // 동영상·일반 파일: 로컬 미리보기·다운로드용 blob: URL (데모 모드에서 바로 재생/열기 가능)
        finish({ status: 'picked', file: { ...base, uri: createObjectUrlSafe(file) } });
      }
    });

    document.body.appendChild(input);
    input.click();
  });
}
