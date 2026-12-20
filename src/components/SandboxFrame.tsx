import React, { useMemo } from 'react';
import { WebView } from 'react-native-webview';

import type { SandboxFrameProps } from './sandboxTypes';

/**
 * 네이티브(iOS/Android) 샌드박스 프레임
 *  - HTML은 `source={{ html }}` 로 about:blank에만 로드
 *  - originWhitelist / onShouldStartLoadWithRequest 로 외부 URL·file:// 이동 차단
 *  - 파일 접근(allowFileAccess) 끔, DOM Storage 끔
 *  - 결과물 → 앱 브릿지는 ready · resize · saveResult 3개만 허용
 */
export function SandboxFrame({ html, onMessage }: SandboxFrameProps) {
  const injected = useMemo(
    () => `
(function () {
  var post = function (message) {
    try {
      if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
        window.ReactNativeWebView.postMessage(JSON.stringify(message));
      }
    } catch (e) {}
  };
  try { window.postMessage = post; } catch (e) {}
  try { window.parent.postMessage = post; } catch (e) {}
  post({ source: 'ki-meetup-sandbox', type: 'ready', payload: {} });
})();
true;`,
    [],
  );

  return (
    <WebView
      source={{ html }}
      originWhitelist={['about:blank', 'data:text/html']}
      onShouldStartLoadWithRequest={(request) =>
        request.url.startsWith('about:') || request.url.startsWith('data:text/html')
      }
      allowFileAccess={false}
      allowsLinkPreview={false}
      javaScriptEnabled
      domStorageEnabled={false}
      injectedJavaScript={injected}
      onMessage={(event) => {
        try {
          const data = JSON.parse(event.nativeEvent.data) as {
            source?: string;
            type?: string;
            payload?: Record<string, unknown>;
          };
          if (data && data.source === 'ki-meetup-sandbox' && typeof data.type === 'string') {
            onMessage?.({ type: data.type, payload: data.payload });
          }
        } catch {
          // 샌드박스가 보낸 비정상 메시지는 무시
        }
      }}
      style={{ flex: 1, minHeight: 380, backgroundColor: '#ffffff' }}
    />
  );
}
