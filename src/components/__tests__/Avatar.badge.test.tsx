/**
 * 공용 Avatar `+` 배지 규칙 (컴포넌트 단위)
 *  - 기본 실루엣의 우측 하단 `+` 배지는 기본적으로 숨김 — 크기(size)와 무관하게 자동 표시하지 않는다.
 *  - 본인(me)이 편집할 수 있는 아바타에서만 `showAddBadge`를 명시적으로 켜서 표시한다.
 *  - 사진이 있으면 `+` 배지는 보이지 않는다.
 */
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { Avatar } from '../Avatar';

function render(props: React.ComponentProps<typeof Avatar>): string {
  return renderToStaticMarkup(<Avatar {...props} />);
}

describe('Avatar + 배지 표시 규칙', () => {
  it('기본 실루엣은 showAddBadge를 주지 않으면 큰 크기(40)여도 + 배지를 표시하지 않는다', () => {
    const html = render({ size: 40, testID: 'av' });
    expect(html).toContain('data-testid="av_default"');
    expect(html).not.toContain('data-testid="av_add"');
  });

  it('showAddBadge={true}일 때만 기본 실루엣에 + 배지를 표시한다', () => {
    const html = render({ size: 40, showAddBadge: true, testID: 'av' });
    expect(html).toContain('data-testid="av_default"');
    expect(html).toContain('data-testid="av_add"');
  });

  it('showAddBadge={false}이면 + 배지를 표시하지 않는다', () => {
    const html = render({ size: 40, showAddBadge: false, testID: 'av' });
    expect(html).not.toContain('data-testid="av_add"');
  });

  it('사진 아바타에는 showAddBadge={true}여도 + 배지를 표시하지 않는다', () => {
    const html = render({ size: 40, showAddBadge: true, uri: 'file:///photo.png', testID: 'av' });
    expect(html).toContain('data-testid="av_photo"');
    expect(html).not.toContain('data-testid="av_add"');
  });
});
