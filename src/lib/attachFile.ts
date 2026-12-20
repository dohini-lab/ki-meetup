/**
 * 파일 첨부 선택기 (네이티브 기본 구현)
 *  - 이 프로젝트에는 아직 문서 선택기 패키지(expo-document-picker)가 설치돼 있지 않아
 *    네이티브에서는 지원하지 않음으로 응답한다. (웹은 attachFile.web.ts의 <input type="file"> 사용)
 *  - 사진 첨부는 모든 플랫폼에서 expo-image-picker로 동작한다.
 */

export interface PickedFile {
  name: string;
  mimeType?: string;
  sizeBytes: number;
  uri?: string;
  /** 업로드용 원본 File (웹 구현에서만 채워진다) */
  localFile?: Blob;
}

export type PickFileResult =
  | { status: 'picked'; file: PickedFile }
  | { status: 'canceled' }
  | { status: 'unsupported' };

export function isFilePickerSupported(): boolean {
  return false;
}

export function pickFileFromDevice(): Promise<PickFileResult> {
  return Promise.resolve({ status: 'unsupported' });
}
