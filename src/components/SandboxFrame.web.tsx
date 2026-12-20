import React, { useEffect, useRef, useState } from 'react';

import type { SandboxFrameProps } from './sandboxTypes';

/**
 * 웹 샌드박스 프레임
 *  - iframe `sandbox="allow-scripts"` 만 허용:
 *    allow-same-origin 없음(불투명 origin), top-navigation·forms·popups 금지
 *  - HTML 내부 CSP `default-src 'none'` 로 외부 네트워크·리소스 차단
 *  - 부모는 이 iframe(contentWindow)에서 온 ki-meetup-sandbox 메시지만 수용
 */
export function SandboxFrame({ html, title, onMessage }: SandboxFrameProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [height, setHeight] = useState(400);
  const handlerRef = useRef(onMessage);
  handlerRef.current = onMessage;

  useEffect(() => {
    const handler = (event: MessageEvent) => {
      const frameWindow = iframeRef.current?.contentWindow;
      if (!frameWindow || event.source !== frameWindow) return;
      const data = event.data as { source?: string; type?: string; payload?: Record<string, unknown> } | null;
      if (!data || data.source !== 'ki-meetup-sandbox' || typeof data.type !== 'string') return;
      if (data.type === 'resize' && typeof data.payload?.height === 'number') {
        const h = Number(data.payload.height);
        if (Number.isFinite(h)) setHeight(Math.min(560, Math.max(220, h + 8)));
      }
      handlerRef.current?.({ type: data.type, payload: data.payload });
    };
    window.addEventListener('message', handler);
    return () => window.removeEventListener('message', handler);
  }, []);

  return React.createElement('iframe', {
    ref: iframeRef,
    title: title ?? 'Ki-Meetup sandbox',
    srcDoc: html,
    sandbox: 'allow-scripts',
    referrerPolicy: 'no-referrer',
    style: {
      width: '100%',
      height,
      border: '0',
      borderRadius: 16,
      backgroundColor: '#ffffff',
      display: 'block',
    },
  });
}
