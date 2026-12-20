import { describe, expect, it } from 'vitest';

import {
  appendSpeechTranscript,
  extractSpeechTranscript,
  getSpeechRecognitionCtor,
  isSpeechRecognitionSupported,
  speechErrorKey,
  speechLangForLocale,
} from '../speech';

describe('Web Speech API 음성 입력 헬퍼 (비용 0원 브라우저 내장)', () => {
  it('앱 언어를 음성 인식 언어 코드로 바꾼다 (ko-KR / en-US / ja-JP / es-ES)', () => {
    expect(speechLangForLocale('ko')).toBe('ko-KR');
    expect(speechLangForLocale('en')).toBe('en-US');
    expect(speechLangForLocale('ja')).toBe('ja-JP');
    expect(speechLangForLocale('es')).toBe('es-ES');
  });

  it('SpeechRecognition 또는 webkitSpeechRecognition 생성자를 찾고, 없으면 null이다', () => {
    class FakeRecognition {}
    expect(getSpeechRecognitionCtor({ SpeechRecognition: FakeRecognition })).toBe(FakeRecognition);
    expect(getSpeechRecognitionCtor({ webkitSpeechRecognition: FakeRecognition })).toBe(FakeRecognition);
    expect(getSpeechRecognitionCtor({})).toBeNull();
    expect(getSpeechRecognitionCtor(null)).toBeNull();
    expect(isSpeechRecognitionSupported({})).toBe(false);
    expect(isSpeechRecognitionSupported({ webkitSpeechRecognition: FakeRecognition })).toBe(true);
  });

  it('결과 이벤트에서 확정·중간 문장을 합쳐 읽는다', () => {
    const event = {
      results: [
        { isFinal: true, 0: { transcript: '안녕 키클아' } },
        { isFinal: false, 0: { transcript: '오늘 뭐 해' } },
      ],
    };
    expect(extractSpeechTranscript(event)).toBe('안녕 키클아 오늘 뭐 해');
    expect(extractSpeechTranscript(event, true)).toBe('안녕 키클아');
    expect(extractSpeechTranscript({ results: [] })).toBe('');
  });

  it('기존 입력 텍스트 뒤에 음성 문장을 자연스럽게 이어 붙인다', () => {
    expect(appendSpeechTranscript('', '안녕')).toBe('안녕');
    expect(appendSpeechTranscript('앞 문장 ', '뒤 문장')).toBe('앞 문장 뒤 문장');
    expect(appendSpeechTranscript('앞 문장', '  뒤 문장  ')).toBe('앞 문장 뒤 문장');
    expect(appendSpeechTranscript('기존', '   ')).toBe('기존');
  });

  it('Web Speech API 오류 코드를 안내 문구 키로 바꾼다', () => {
    expect(speechErrorKey('not-allowed')).toBe('composerMicDenied');
    expect(speechErrorKey('service-not-allowed')).toBe('composerMicDenied');
    expect(speechErrorKey('no-speech')).toBe('composerMicNoSpeech');
    expect(speechErrorKey('network')).toBe('composerMicNetwork');
    expect(speechErrorKey('audio-capture')).toBe('composerMicError');
    expect(speechErrorKey(undefined)).toBe('composerMicError');
  });
});
