import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type GestureResponderEvent,
  type ScrollViewInstance,
  type ViewInstance,
  type ViewStyle,
} from 'react-native';

import { BroadcastStage } from '../components/BroadcastStage';
import { Composer, type ComposerHandle } from '../components/Composer';
import { MessageBubble } from '../components/MessageBubble';
import { ParticipantStrip } from '../components/ParticipantStrip';
import { PricingBanner } from '../components/PricingBanner';
import { Avatar } from '../components/Avatar';
import { AppButton, Badge } from '../components/ui';
import { getFontOption } from '../domain/fonts';
import type { Artifact } from '../domain/types';
import { useI18n, LOCALE_NAMES } from '../i18n';
import { BackgroundEditModal } from '../modals/BackgroundEditModal';
import { FileModal } from '../modals/FileModal';
import { InviteModal } from '../modals/InviteModal';
import { LicenseModal } from '../modals/LicenseModal';
import { MembersModal } from '../modals/MembersModal';
import { PricingModal } from '../modals/PricingModal';
import { ProfileEditModal } from '../modals/ProfileEditModal';
import { SandboxModal } from '../modals/SandboxModal';
import { SettingsModal } from '../modals/SettingsModal';
import { ROOM_TITLE_MAX, useRoom } from '../state/RoomContext';
import { colors, radii, SYSTEM_FONT } from '../theme';

/** 메인 화면 탭: 1번 홈(배경·타이머·참여자) / 2번 채팅(IT 결과물 창 + 독립 채팅창) */
export type MainTab = 'home' | 'chat';

/** 탭 스와이프 최소 수평 이동(px) — 수평으로 18px를 넘게 밀어야 탭을 넘긴다 (탭·버튼 터치와 구분) */
export const SWIPE_MIN_DX = 18;
/** 탭 스와이프 방향 판정 비율 — |dx| > |dy| * 1.5 일 때만 뚜렷한 수평 이동으로 본다 (세로 스크롤 중 오인 방지) */
export const SWIPE_DIRECTION_RATIO = 1.5;

/**
 * 웹(iOS 사파리 포함): 세로 스크롤만 브라우저에 맡기고 가로 제스처는 앱(탭 스와이프)이 처리한다.
 * touchstart/touchmove DOM 리스너는 모두 { passive: true } 로 등록해 스크롤·탭 반응을 가로채지 않는다.
 */
const TOUCH_ACTION_PAN_Y = { touchAction: 'pan-y' } as unknown as ViewStyle;
const PASSIVE_TOUCH_OPTIONS: AddEventListenerOptions = { passive: true };

type TouchLike = { pageX?: number; pageY?: number; clientX?: number; clientY?: number };

/** 터치 이벤트(웹 TouchEvent · 네이티브 GestureResponderEvent)에서 첫 좌표를 읽는다 */
export function readTouchPoint(event: GestureResponderEvent, preferChanged = false): { x: number; y: number } | null {
  const native = event.nativeEvent as unknown as {
    touches?: TouchLike[];
    changedTouches?: TouchLike[];
    pageX?: number;
    pageY?: number;
  };
  const lists = preferChanged
    ? [native.changedTouches, native.touches]
    : [native.touches, native.changedTouches];
  let touch: TouchLike | undefined;
  for (const list of lists) {
    if (list && list.length > 0) {
      touch = list[0];
      break;
    }
  }
  if (!touch) {
    if (native.pageX !== undefined && native.pageY !== undefined) return { x: native.pageX, y: native.pageY };
    return null;
  }
  return { x: touch.pageX ?? touch.clientX ?? 0, y: touch.pageY ?? touch.clientY ?? 0 };
}

/** 수평 스와이프 판정: 왼쪽으로 밀면 'chat', 오른쪽으로 밀면 'home', 그 외에는 null */
export function resolveSwipeTab(start: { x: number; y: number }, end: { x: number; y: number }): MainTab | null {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  if (Math.abs(dx) <= SWIPE_MIN_DX) return null;
  if (Math.abs(dx) <= Math.abs(dy) * SWIPE_DIRECTION_RATIO) return null;
  return dx < 0 ? 'chat' : 'home';
}

/** 당겨서 새로고침 최소 세로 이동(px) — 홈 맨 위(scrollY <= 0)에서 이만큼 아래로 당기면 새로고침 */
export const PULL_REFRESH_MIN_DY = 70;
/** 당겨서 새로고침 방향 판정 — 세로 이동이 가로 이동의 1.5배를 넘어야 한다 (좌우 탭 스와이프와 충돌 방지) */
export const PULL_REFRESH_DIRECTION_RATIO = 1.5;
/** `↻ 새로고침…` 인디케이터를 보여 준 뒤 페이지를 새로고침하기까지의 시간(ms) */
export const PULL_REFRESH_DELAY_MS = 450;
/** 당겨서 새로고침 시 화면이 손가락을 따라 내려오는 최대 거리(px) */
export const PULL_MAX_OFFSET = 56;
/** 당김 거리 감쇠 계수 — 손가락 이동량의 0.45배만큼 화면이 내려온다 */
export const PULL_DAMPING = 0.45;

/** 아래로 당긴 거리(dy, px) → 화면 세로 오프셋(px). 아래쪽(dy > 0)만, 최대 56px(0.45 감쇠) */
export function pullOffsetFor(dy: number): number {
  if (!Number.isFinite(dy) || dy <= 0) return 0;
  return Math.min(PULL_MAX_OFFSET, Math.round(dy * PULL_DAMPING * 100) / 100);
}

/**
 * 웹(iOS 사파리 포함) 전용: 당김을 놓으면 제자리로 부드럽게 돌아오게 하는 CSS 전환.
 * react-native-web이 style 객체를 CSS로 변환하므로 ViewStyle 타입을 우회해 넘긴다.
 */
const PULL_RETURN_TRANSITION = {
  transitionProperty: 'transform',
  transitionDuration: '200ms',
  transitionTimingFunction: 'ease-out',
} as unknown as ViewStyle;

/** 앱바 브랜드 `Ki-Meetup` — 390px iPhone 폭에서도 절대 두 줄로 꺾이지 않게 한 줄 고정 */
export const APP_BRAND_NAME = 'Ki-Meetup';

/** 카톡식 상단 새 채팅 배너가 자동으로 닫히기까지의 시간(ms) */
export const NEW_CHAT_BANNER_MS = 3500;
/** Meetup 탭 읽지 않은 메시지 배지에 표시하는 최대 숫자 (초과 시 '9+') */
export const UNREAD_BADGE_MAX_COUNT = 9;
/** 상단 배너 미리보기의 최대 글자 수 (1~2줄 말줄임은 numberOfLines 가 처리) */
export const NEW_CHAT_BANNER_PREVIEW_MAX = 140;

/** 상단 새 채팅 배너 상태 */
interface ChatBannerState {
  id: string;
  memberId: string;
  name: string;
  preview: string;
}

/** 채팅 목록을 세로로 드래그(스크롤)하면 자판을 내릴 최소 이동 거리(px) */
export const CHAT_DRAG_DISMISS_PX = 10;

/**
 * 채팅 말풍선 영역을 터치(탭)해 자판을 내릴 때 제외할 인터랙티브 요소 선택자
 *  - 말풍선 안 결과물 실행/파일 열기/수정 요청 버튼과 링크 클릭은 방해하지 않는다
 */
export const CHAT_INTERACTIVE_SELECTOR =
  'a, button, input, textarea, select, [role="button"], [role="link"], [contenteditable="true"]';

/** 클릭(터치) 대상이 말풍선 안의 버튼·링크 등 인터랙티브 요소(또는 그 자식)인지 판별 */
export function isChatInteractiveTarget(target: EventTarget | null): boolean {
  const el = target as Element | null;
  if (!el || typeof el.closest !== 'function') return false;
  return Boolean(el.closest(CHAT_INTERACTIVE_SELECTOR));
}

/** 배너 미리보기 본문을 한 줄로 정리하고 최대 길이로 자른다 (줄바꿈·연속 공백 → 공백 1칸) */
export function formatBannerPreview(raw: string, maxChars: number = NEW_CHAT_BANNER_PREVIEW_MAX): string {
  const cleaned = (raw ?? '').replace(/\s+/g, ' ').trim();
  return cleaned.length > maxChars ? `${cleaned.slice(0, maxChars - 1)}…` : cleaned;
}

/** 읽지 않은 메시지 수 → 배지 표기 (1~9는 숫자, 10 이상은 '9+') */
export function formatUnreadBadge(count: number): string {
  if (count <= 0) return '';
  return count > UNREAD_BADGE_MAX_COUNT ? `${UNREAD_BADGE_MAX_COUNT}+` : String(count);
}

/**
 * 당겨서 새로고침(Pull-to-Refresh) 판정
 *  - 스크롤이 맨 위(scrollY <= 0)이고, 아래로 70px 초과 && 세로 이동 > |가로 이동| * 1.5 일 때만 true.
 *  - 좌우 탭 스와이프(resolveSwipeTab)와는 방향 조건이 서로 배타적이다.
 */
export function resolvePullToRefresh(
  start: { x: number; y: number },
  end: { x: number; y: number },
  scrollY: number,
): boolean {
  if (scrollY > 0) return false;
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  if (dy <= PULL_REFRESH_MIN_DY) return false;
  if (dy <= Math.abs(dx) * PULL_REFRESH_DIRECTION_RATIO) return false;
  return true;
}

/** 웹·PWA(홈 화면 추가)에서 헤더의 ↻ 버튼으로 페이지를 새로고침한다 (라이브 방 재조회) */
export function reloadPage(): void {
  try {
    if (typeof window !== 'undefined' && typeof window.location?.reload === 'function') {
      window.location.reload();
    }
  } catch {
    // 새로고침이 막힌 환경(테스트 등)에서는 아무 일도 하지 않는다
  }
}

/**
 * 새로고침 처리 — 라이브 모드에서는 무거운 페이지 reload 대신 방 스냅샷만 가볍게 다시 읽는다(refreshLive).
 * 비라이브 모드거나 라이브 재조회가 실패했을 때만 reloadPage() 로 fallback 한다.
 * @returns 라이브 스냅샷 재조회로 새로고침에 성공했으면 true
 */
export async function refreshRoomLight(
  isLiveMode: boolean,
  refreshLive: () => Promise<boolean>,
): Promise<boolean> {
  if (isLiveMode) {
    try {
      if (await refreshLive()) return true;
    } catch {
      // 실패 시 아래 reloadPage fallback 으로 넘어간다
    }
  }
  reloadPage();
  return false;
}

/** 좁은 폭(<380px)에서는 헤더 버튼을 컴팩트하게 줄여 브랜드·LIVE·↻ 버튼과 겹치지 않게 한다 */
export const COMPACT_HEADER_BREAKPOINT = 430;

/** 새로고침 완료 피드백(✓ 아이콘 + `새로고침 완료` 토스트)을 보여 주는 시간(ms) */
export const REFRESH_DONE_FEEDBACK_MS = 1000;
/** ↻ 새로고침 버튼의 최소 터치 영역(px) — iOS 웹앱에서는 hitSlop 이 무시되므로 버튼 자체를 이 크기 이상으로 둔다 */
export const REFRESH_BUTTON_MIN_SIZE = 32;

/**
 * 상단 헤더의 ↻ 새로고침 버튼 (standalone PWA에는 브라우저 새로고침이 없어 추가)
 *  - 최소 32×32px 터치 영역 + zIndex 로 다른 요소에 가리지 않게 한다.
 *  - 누르는 동안 스피너(ActivityIndicator)로 바뀌고, 끝나면 1.5초간 ✓ 아이콘과 onDone 피드백을 보여 준다.
 */
export function RefreshButton({
  compact = false,
  onDone,
  refresh,
}: {
  compact?: boolean;
  /** 새로고침 완료 직후 호출 (상위 화면의 `새로고침 완료` 토스트용) */
  onDone?: () => void;
  /** 테스트·대체용 새로고침 함수 (없으면 refreshRoomLight 사용) */
  refresh?: () => Promise<boolean>;
}) {
  const { t } = useI18n();
  const { isLiveMode, refreshLive } = useRoom();
  const [refreshing, setRefreshing] = useState(false);
  const [done, setDone] = useState(false);
  const doneTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (doneTimerRef.current) {
        clearTimeout(doneTimerRef.current);
        doneTimerRef.current = null;
      }
    };
  }, []);

  const handlePress = useCallback(() => {
    if (refreshing) return;
    setRefreshing(true);
    setDone(false);
    if (doneTimerRef.current) {
      clearTimeout(doneTimerRef.current);
      doneTimerRef.current = null;
    }
    const run = refresh ? refresh() : refreshRoomLight(isLiveMode, refreshLive);
    void Promise.resolve(run)
      .catch(() => false)
      .finally(() => {
        setRefreshing(false);
        setDone(true);
        onDone?.();
        doneTimerRef.current = setTimeout(() => {
          doneTimerRef.current = null;
          setDone(false);
        }, REFRESH_DONE_FEEDBACK_MS);
      });
  }, [isLiveMode, refreshLive, refreshing, onDone, refresh]);

  return (
    <Pressable
      testID="appbar_refresh"
      onPress={handlePress}
      accessibilityRole="button"
      accessibilityLabel={done ? t('refreshDone') : t('refresh')}
      accessibilityState={{ busy: refreshing }}
      aria-busy={refreshing}
      hitSlop={10}
      style={[
        styles.refreshBtn,
        compact && styles.refreshBtnCompact,
        refreshing && styles.refreshBtnBusy,
        done && styles.refreshBtnDone,
      ]}
    >
      {refreshing ? (
        <ActivityIndicator
          size="small"
          color={colors.teal}
          style={styles.refreshSpinner}
          testID="appbar_refresh_spinner"
        />
      ) : (
        <Text
          style={[
            styles.refreshBtnText,
            compact && styles.refreshBtnTextCompact,
            done && styles.refreshBtnTextDone,
          ]}
        >
          {done ? '✓' : '↻'}
        </Text>
      )}
    </Pressable>
  );
}

/**
 * 라이브 방 연결 중 화면 — Supabase 스냅샷이 도착하기 전에는 데모 멤버(민지·피클·키래)를
 * 전혀 렌더하지 않고 깔끔한 연결 중 안내만 보여준다.
 */
function LiveConnectingScreen() {
  const { t } = useI18n();
  const { width: viewportWidth } = useWindowDimensions();
  const compactHeader = viewportWidth > 0 && viewportWidth < COMPACT_HEADER_BREAKPOINT;
  return (
    <View style={styles.root} testID="live_connecting">
      <View style={styles.appBar} testID="app_bar">
        <View style={[styles.appBarInner, compactHeader && styles.appBarInnerCompact]}>
          <View style={[styles.brandWrap, compactHeader && styles.brandWrapCompact]}>
            <Text testID="app_brand" style={[styles.brand, compactHeader && styles.brandCompact]} numberOfLines={1}>
              {APP_BRAND_NAME}
            </Text>
            <View style={[styles.livePill, compactHeader && styles.livePillCompact]}>
              <View style={styles.liveDot} />
              <Text style={styles.liveText}>{t('live')}</Text>
            </View>
            <RefreshButton compact={compactHeader} />
          </View>
        </View>
      </View>
      <View style={styles.connectingBody}>
        <View style={styles.connectingCard}>
          <ActivityIndicator size="large" color={colors.teal} testID="live_connecting_spinner" />
          <Text style={styles.connectingTitle} testID="live_connecting_text">
            {t('liveConnecting')}
          </Text>
          <Text style={styles.connectingHint}>{t('liveConnectingHint')}</Text>
        </View>
      </View>
    </View>
  );
}

export function MainScreen({ initialTab = 'home' }: { initialTab?: MainTab } = {}) {
  const { isLoadingLive } = useRoom();
  // 라이브 연결 중에는 본 화면을 마운트하지 않아 데모 멤버·메시지가 깜빡일 여지가 없다.
  if (isLoadingLive) return <LiveConnectingScreen />;
  return <MainScreenBody initialTab={initialTab} />;
}

function MainScreenBody({ initialTab = 'home' }: { initialTab?: MainTab } = {}) {
  const { t, locale } = useI18n();
  const { width: viewportWidth } = useWindowDimensions();
  const compactHeader = viewportWidth > 0 && viewportWidth < COMPACT_HEADER_BREAKPOINT;
  const { room, members, messages, artifacts, me, lastIncoming, toggleTranslate, setRoomTitle, isLiveMode, refreshLive } = useRoom();
  const composerRef = useRef<ComposerHandle>(null);
  const chatScrollRef = useRef<ScrollViewInstance>(null);
  const [tab, setTab] = useState<MainTab>(initialTab);
  const [artifactCollapsed, setArtifactCollapsed] = useState(false);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const ignoreSwipeRef = useRef(false);
  /** 웹(iOS 사파리 포함)에서는 tab_content DOM 노드에 직접 터치 리스너를 붙인다 */
  const tabContentRef = useRef<ViewInstance>(null);
  const scrollTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  /** 당겨서 새로고침 인디케이터 표시 상태 */
  const [pullRefreshing, setPullRefreshing] = useState(false);
  /** 홈 탭을 아래로 당기는 동안 화면(Home 컨테이너·인디케이터)을 손가락 따라 내리는 오프셋(px, 최대 56) */
  const [pullOffset, setPullOffset] = useState(0);
  /** 현재 손가락으로 당기는 중인지 (당기는 중엔 전환 없이 즉시 따라오고, 놓으면 부드럽게 돌아온다) */
  const [pullDragging, setPullDragging] = useState(false);
  const tabRef = useRef(tab);
  tabRef.current = tab;
  const pullTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  /** Meetup 탭 버튼에 표시할 읽지 않은 새 메시지 개수 (홈에 있는 동안 상대가 보낸 메시지) */
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  /** 홈 탭 화면 상단에 띄우는 카톡식 새 채팅 배너 */
  const [chatBanner, setChatBanner] = useState<ChatBannerState | null>(null);
  const bannerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** 이미 배너·배지 처리한 수신 메시지 id (같은 메시지 중복 처리 방지) */
  const handledIncomingIdRef = useRef<string | null>(null);
  /** ↻ 새로고침 완료 뒤 1.5초간 보여 줄 작은 피드백 토스트 */
  const [refreshToast, setRefreshToast] = useState(false);
  const refreshToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleRefreshDone = useCallback(() => {
    if (refreshToastTimerRef.current) clearTimeout(refreshToastTimerRef.current);
    setRefreshToast(true);
    refreshToastTimerRef.current = setTimeout(() => {
      refreshToastTimerRef.current = null;
      setRefreshToast(false);
    }, REFRESH_DONE_FEEDBACK_MS);
  }, []);

  useEffect(() => {
    return () => {
      if (refreshToastTimerRef.current) {
        clearTimeout(refreshToastTimerRef.current);
        refreshToastTimerRef.current = null;
      }
    };
  }, []);

  const clearBannerTimer = useCallback(() => {
    if (bannerTimerRef.current) {
      clearTimeout(bannerTimerRef.current);
      bannerTimerRef.current = null;
    }
  }, []);

  /**
   * 탭 전환 — Meetup(chat) 탭으로 들어가면 상단 배너를 닫고 읽지 않은 배지를 지운다.
   * (탭 버튼·홈의 이동 버튼·배너 탭·좌우 스와이프 모두 이 함수를 거친다)
   */
  const selectTab = useCallback(
    (next: MainTab) => {
      setTab(next);
      if (next === 'chat') {
        clearBannerTimer();
        setChatBanner(null);
        setUnreadChatCount(0);
      }
    },
    [clearBannerTimer],
  );

  /**
   * 홈 맨 위에서 아래로 당기면 스피너가 도는 `새로고침…` 인디케이터를 띄우고 새로고침한다.
   * 라이브 모드에서는 페이지 전체 reload 대신 방 스냅샷만 즉시 다시 읽고(refreshLive, 0.2초 내외),
   * 비라이브 모드이거나 재조회가 실패했을 때만 PULL_REFRESH_DELAY_MS 뒤 페이지를 새로고침한다.
   */
  const triggerPullRefresh = useCallback(() => {
    pullTimersRef.current.forEach((id) => clearTimeout(id));
    setPullRefreshing(true);
    const fallbackReload = () => {
      pullTimersRef.current = [
        setTimeout(reloadPage, PULL_REFRESH_DELAY_MS),
        setTimeout(() => setPullRefreshing(false), PULL_REFRESH_DELAY_MS + 1200),
      ];
    };
    if (!isLiveMode) {
      fallbackReload();
      return;
    }
    void refreshLive()
      .then((ok) => {
        if (ok) {
          // 완료: 인디케이터를 닫고 `✓ 새로고침 완료` 피드백을 1초간 보여 준다
          pullTimersRef.current = [
            setTimeout(() => {
              setPullRefreshing(false);
              handleRefreshDone();
            }, PULL_REFRESH_DELAY_MS),
          ];
        } else {
          fallbackReload();
        }
      })
      .catch(() => {
        reloadPage();
        setPullRefreshing(false);
      });
  }, [isLiveMode, refreshLive, handleRefreshDone]);

  useEffect(() => {
    return () => {
      pullTimersRef.current.forEach((id) => clearTimeout(id));
      pullTimersRef.current = [];
    };
  }, []);

  const scrollChatToEnd = useCallback(() => {    const node = chatScrollRef.current;
    if (!node || typeof node.scrollToEnd !== 'function') return;
    try {
      node.scrollToEnd({ animated: true });
    } catch {
      // 테스트·비스크롤 환경에서는 무시
    }
  }, []);

  /** 자판이 열리거나 닫히는 애니메이션 동안 여러 번 맨 아래로 스크롤 */
  const scheduleScrollToEnd = useCallback(() => {
    scrollChatToEnd();
    scrollTimersRef.current.forEach((id) => clearTimeout(id));
    scrollTimersRef.current = [
      setTimeout(scrollChatToEnd, 120),
      setTimeout(scrollChatToEnd, 340),
    ];
    // 한시적 타이머 — 언마운트 정리는 아래 effect에서 한 번에 처리
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scrollChatToEnd]);

  // 새 메시지가 추가되면(전송 직후 자판이 내려가는 동안 포함) 최신 말풍선이 맨 아래로 보이게 스크롤
  const messageCount = messages.length;
  useEffect(() => {
    scheduleScrollToEnd();
  }, [messageCount, scheduleScrollToEnd]);

  useEffect(() => {
    return () => {
      scrollTimersRef.current.forEach((id) => clearTimeout(id));
      scrollTimersRef.current = [];
    };
  }, []);

  /** 입력창 포커스(자판 열림): 상단 IT 결과물 창을 접어 채팅 말풍선 영역을 확보하고 맨 아래로 스크롤 */
  const handleComposerFocus = useCallback(() => {
    setArtifactCollapsed(true);
    scheduleScrollToEnd();
  }, [scheduleScrollToEnd]);

  /** 채팅 목록(글 써진 말풍선 영역)을 터치(탭)하면 자판을 내린다 — 전송 직후에는 입력창 포커스를 유지하고 여기서만 내린다 */
  const dismissChatKeyboard = useCallback(() => {
    composerRef.current?.blur();
    Keyboard.dismiss();
  }, []);

  // 웹(iOS 사파리 포함): react-native-web의 ScrollView는 탭으로 자판을 내리지 않고,
  // keyboardDismissMode="on-drag"도 프로그램이 일으킨 스크롤(scrollToEnd)에까지 반응해 전송 직후 자판을 내려 버린다.
  // 그래서 웹에서는 채팅 말풍선 목록 DOM 노드에 리스너를 직접 붙여
  //  · 인터랙티브 요소가 아닌 곳을 탭(click) → 자판 내림
  //  · 세로 터치 드래그(touchmove) → 자판 내림
  // 을 판정한다. (네이티브는 ScrollView의 on-drag·keyboardShouldPersistTaps="handled"가 처리)
  useEffect(() => {
    if (Platform.OS !== 'web' || tab !== 'chat') return;
    const node = chatScrollRef.current as unknown as HTMLElement | null;
    if (!node || typeof node.addEventListener !== 'function') return;
    const onClick = (event: MouseEvent) => {
      if (isChatInteractiveTarget(event.target)) return;
      dismissChatKeyboard();
    };
    let dragStart: { x: number; y: number } | null = null;
    let dragDismissed = false;
    const touchPoint = (event: TouchEvent): { x: number; y: number } | null => {
      const list = event.touches && event.touches.length > 0 ? event.touches : event.changedTouches;
      const touch = list && list.length > 0 ? list[0] : null;
      return touch ? { x: touch.clientX ?? 0, y: touch.clientY ?? 0 } : null;
    };
    const onTouchStart = (event: TouchEvent) => {
      dragStart = touchPoint(event);
      dragDismissed = false;
    };
    const onTouchMove = (event: TouchEvent) => {
      if (!dragStart || dragDismissed) return;
      const point = touchPoint(event);
      if (!point) return;
      if (Math.abs(point.y - dragStart.y) > CHAT_DRAG_DISMISS_PX) {
        dragDismissed = true;
        dismissChatKeyboard();
      }
    };
    const onTouchEnd = () => {
      dragStart = null;
      dragDismissed = false;
    };
    node.addEventListener('click', onClick);
    node.addEventListener('touchstart', onTouchStart, PASSIVE_TOUCH_OPTIONS);
    node.addEventListener('touchmove', onTouchMove, PASSIVE_TOUCH_OPTIONS);
    node.addEventListener('touchend', onTouchEnd, PASSIVE_TOUCH_OPTIONS);
    node.addEventListener('touchcancel', onTouchEnd, PASSIVE_TOUCH_OPTIONS);
    return () => {
      node.removeEventListener('click', onClick);
      node.removeEventListener('touchstart', onTouchStart);
      node.removeEventListener('touchmove', onTouchMove);
      node.removeEventListener('touchend', onTouchEnd);
      node.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [tab, dismissChatKeyboard]);

  const [inviteVisible, setInviteVisible] = useState(false);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(room.title);
  /** 프로필 편집 모달 대상 — null이면 닫힘. me.id면 내 프로필, AI 멤버 id면 호스트가 그 AI를 꾸민다 */
  const [profileTargetId, setProfileTargetId] = useState<string | null>(null);
  const profileVisible = profileTargetId !== null;
  const [backgroundVisible, setBackgroundVisible] = useState(false);
  const [pricingVisible, setPricingVisible] = useState(false);
  const [settingsVisible, setSettingsVisible] = useState(false);
  const [licenseVisible, setLicenseVisible] = useState(false);
  const [membersVisible, setMembersVisible] = useState(false);
  const [sandboxArtifactId, setSandboxArtifactId] = useState<string | null>(null);
  const [fileArtifactId, setFileArtifactId] = useState<string | null>(null);

  const sandboxArtifact = sandboxArtifactId ? artifacts[sandboxArtifactId] : undefined;
  const fileArtifact = fileArtifactId ? artifacts[fileArtifactId] : undefined;

  const memberById = useMemo(() => new Map(members.map((m) => [m.id, m] as const)), [members]);
  const fontOption = getFontOption(room.background.fontId);

  /**
   * 상대(내가 아닌 다른 사람·AI)가 새 메시지를 보내면
   *  - 홈 탭에 있을 때만: 화면 상단에 `💬 {보낸사람}: {미리보기}` 배너를 3.5초간 띄우고
   *    Meetup 탭 버튼에 읽지 않은 개수 배지를 올린다.
   *  - 채팅(Meetup) 탭을 보고 있으면 이미 읽은 것으로 보고 아무것도 띄우지 않는다.
   *  - 이 알림은 UPSERT_MESSAGE(새 메시지)로만 생기며 HYDRATE_LIVE(초기 로딩·새로고침)에서는 오지 않는다.
   */
  useEffect(() => {
    if (!lastIncoming) return;
    if (handledIncomingIdRef.current === lastIncoming.id) return;
    handledIncomingIdRef.current = lastIncoming.id;
    if (lastIncoming.memberId === me.id) return;
    if (tabRef.current !== 'home') return;
    const senderName = memberById.get(lastIncoming.memberId)?.name?.trim() || t('newMessageSenderFallback');
    const preview = formatBannerPreview(lastIncoming.preview);
    setChatBanner({ id: lastIncoming.id, memberId: lastIncoming.memberId, name: senderName, preview });
    setUnreadChatCount((count) => count + 1);
    clearBannerTimer();
    bannerTimerRef.current = setTimeout(() => {
      bannerTimerRef.current = null;
      setChatBanner(null);
    }, NEW_CHAT_BANNER_MS);
  }, [lastIncoming, memberById, me.id, t, clearBannerTimer]);

  // 언마운트 시 배너 자동 닫힘 타이머 정리
  useEffect(() => clearBannerTimer, [clearBannerTimer]);

  /** 채팅 탭 상단에 고정할 공유된 IT 결과물: 가장 최근 메시지에 첨부된 결과물 우선 */
  const sharedArtifact = useMemo<Artifact | undefined>(() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      const artifactId = messages[i]?.artifactId;
      if (artifactId && artifacts[artifactId]) return artifacts[artifactId];
    }
    const all = Object.values(artifacts);
    all.sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
    return all[0];
  }, [messages, artifacts]);
  const sharedArtifactAuthor = sharedArtifact ? memberById.get(sharedArtifact.createdByMemberId) : undefined;
  const sharedArtifactFirstLine = sharedArtifact
    ? sharedArtifact.code.split('\n').find((line) => line.trim().length > 0) ?? ''
    : '';

  /** 참여자 스트립·입력창처럼 자체 가로 스크롤/가로 스크롤 칩이 있는 영역의 터치는 탭 스와이프에서 제외 */
  const markHorizontalRegion = useCallback(() => {
    ignoreSwipeRef.current = true;
  }, []);

  const handleTouchStart = useCallback((e: GestureResponderEvent) => {
    if (ignoreSwipeRef.current) {
      ignoreSwipeRef.current = false;
      swipeStartRef.current = null;
      return;
    }
    swipeStartRef.current = readTouchPoint(e);
  }, []);

  const handleTouchEnd = useCallback((e: GestureResponderEvent) => {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start) {
      ignoreSwipeRef.current = false;
      return;
    }
    const end = readTouchPoint(e, true);
    if (!end) return;
    const next = resolveSwipeTab(start, end);
    if (next) selectTab(next);
  }, [selectTab]);

  const handleTouchCancel = useCallback(() => {
    swipeStartRef.current = null;
    ignoreSwipeRef.current = false;
  }, []);

  // 웹(iOS 사파리 포함): react-native-web의 ScrollView가 RN 터치 핸들러를 가로채므로
  // tab_content DOM 노드에 직접 passive touch 리스너를 붙여 스와이프를 판정한다.
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const node = tabContentRef.current as unknown as HTMLElement | null;
    if (!node || typeof node.addEventListener !== 'function') return;

    let start: { x: number; y: number } | null = null;
    let startScrollY = 0;
    /** 이번 터치가 홈 맨 위에서의 아래쪽 "당겨서 새로고침" 드래그인지 */
    let pulling = false;
    /** 같은 오프셋으로는 다시 렌더하지 않는다 (touchmove 마다 불필요한 전체 리렌더 방지) */
    let lastPullOffset = 0;
    const applyPullOffset = (offset: number) => {
      if (offset === lastPullOffset) return;
      lastPullOffset = offset;
      setPullOffset(offset);
    }; 
    const pointFrom = (event: TouchEvent, preferChanged: boolean): { x: number; y: number } | null => {
      const lists = preferChanged
        ? [event.changedTouches, event.touches]
        : [event.touches, event.changedTouches];
      let touch: Touch | null | undefined;
      for (const list of lists) {
        if (list && list.length > 0) {
          touch = list[0];
          break;
        }
      }
      if (!touch) return null;
      const x = touch.clientX ?? touch.pageX ?? 0;
      const y = touch.clientY ?? touch.pageY ?? 0;
      return { x, y };
    };
    /** 홈 ScrollView(home_tab) 또는 window 의 현재 세로 스크롤 위치 — 맨 위(<=0)일 때만 당겨서 새로고침 */
    const scrollTopFor = (target: EventTarget | null): number => {
      const el = target as Element | null;
      let containerTop = 0;
      if (el && typeof el.closest === 'function') {
        const homeNode = el.closest('[data-testid="home_tab"]') as unknown as { scrollTop?: number } | null;
        if (homeNode && typeof homeNode.scrollTop === 'number') containerTop = homeNode.scrollTop;
      }
      const docTop = typeof document !== 'undefined' ? document.documentElement?.scrollTop ?? 0 : 0;
      const winTop = typeof window !== 'undefined' ? window.scrollY || 0 : 0;
      return Math.max(containerTop, docTop, winTop);
    };
    const isHorizontalRegionTarget = (target: EventTarget | null): boolean => {
      const el = target as Element | null;
      if (!el || typeof el.closest !== 'function') return false;
      return Boolean(
        el.closest(
          '[data-testid="chat_composer_dock"], [data-testid="participant_strip_region"], [data-testid="new_chat_banner"]',
        ),
      );
    };
    const onTouchStart = (event: TouchEvent) => {
      pulling = false;
      if (ignoreSwipeRef.current || isHorizontalRegionTarget(event.target)) {
        ignoreSwipeRef.current = false;
        start = null;
        return;
      }
      start = pointFrom(event, false);
      startScrollY = scrollTopFor(event.target);
    };
    const resetPull = () => {
      if (!pulling) return;
      pulling = false;
      setPullDragging(false);
      applyPullOffset(0);
    };
    const onTouchMove = (event: TouchEvent) => {
      if (!start || ignoreSwipeRef.current) return;
      if (tabRef.current !== 'home' || startScrollY > 0) return;
      const point = pointFrom(event, false);
      if (!point) return;
      const dx = point.x - start.x;
      const dy = point.y - start.y;
      // 좌우 탭 스와이프(dx 우세)가 아닌 아래쪽 세로 당김일 때만 화면을 손가락 따라 내린다
      if (dy > 0 && dy > Math.abs(dx) * PULL_REFRESH_DIRECTION_RATIO) {
        if (!pulling) {
          pulling = true;
          setPullDragging(true);
        }
        applyPullOffset(pullOffsetFor(dy));
      } else if (pulling && dy <= 0) {
        // 다시 위로 밀면 오프셋을 0으로 되돌린다
        applyPullOffset(0);
      }
    };
    const onTouchEnd = (event: TouchEvent) => {
      const from = start;
      const fromTop = startScrollY;
      start = null;
      // 손을 놓으면 화면이 제자리로 부드럽게 돌아온다 (전환은 PULL_RETURN_TRANSITION)
      resetPull();
      if (ignoreSwipeRef.current) {
        ignoreSwipeRef.current = false;
        return;
      }
      if (!from) return;
      const end = pointFrom(event, true);
      if (!end) return;
      const next = resolveSwipeTab(from, end);
      if (next) {
        selectTab(next);
        return;
      }
      // 홈 탭 맨 위에서 아래로 쭉 당기면(세로 dy > 70 && dy > |dx| * 1.5) 새로고침
      if (tabRef.current === 'home' && resolvePullToRefresh(from, end, fromTop)) {
        triggerPullRefresh();
      }
    };
    const onTouchCancel = () => {
      start = null;
      ignoreSwipeRef.current = false;
      resetPull();
    };

    node.addEventListener('touchstart', onTouchStart, PASSIVE_TOUCH_OPTIONS);
    node.addEventListener('touchmove', onTouchMove, PASSIVE_TOUCH_OPTIONS);
    node.addEventListener('touchend', onTouchEnd, PASSIVE_TOUCH_OPTIONS);
    node.addEventListener('touchcancel', onTouchCancel, PASSIVE_TOUCH_OPTIONS);
    return () => {
      node.removeEventListener('touchstart', onTouchStart);
      node.removeEventListener('touchmove', onTouchMove);
      node.removeEventListener('touchend', onTouchEnd);
      node.removeEventListener('touchcancel', onTouchCancel);
    };
  }, [triggerPullRefresh, selectTab]);

  const openSandbox = useCallback((artifactId: string) => {
    setFileArtifactId(null);
    setSandboxArtifactId(artifactId);
  }, []);

  const openFile = useCallback((artifactId: string) => {
    setFileArtifactId(artifactId);
  }, []);

  const requestChanges = useCallback((memberName: string) => {
    if (memberName) composerRef.current?.insertMention(memberName);
  }, []);

  const startEditTitle = useCallback(() => {
    setTitleDraft(room.title || t('roomTitle'));
    setEditingTitle(true);
  }, [room.title, t]);

  const cancelEditTitle = useCallback(() => {
    setEditingTitle(false);
  }, []);

  const saveRoomTitle = useCallback(() => {
    const next = titleDraft.trim().slice(0, ROOM_TITLE_MAX);
    if (!next) return; // 빈 제목은 저장하지 않음
    setRoomTitle(next);
    setEditingTitle(false);
  }, [titleDraft, setRoomTitle]);

  const titleTrimmed = titleDraft.trim();

  return (
    <View style={styles.root}>
      <View style={styles.appBar} testID="app_bar">
        <View style={[styles.appBarInner, compactHeader && styles.appBarInnerCompact]}>
          <View style={[styles.brandWrap, compactHeader && styles.brandWrapCompact]}>
            <Text testID="app_brand" style={[styles.brand, compactHeader && styles.brandCompact]} numberOfLines={1}>
              {APP_BRAND_NAME}
            </Text>
            <View
              testID="mode_badge"
              style={[
                styles.livePill,
                !isLiveMode && styles.demoPill,
                compactHeader && styles.livePillCompact,
              ]}
            >
              <View style={[styles.liveDot, !isLiveMode && styles.demoDot]} />
              <Text style={[styles.liveText, !isLiveMode && styles.demoText]}>{isLiveMode ? t('live') : t('demo')}</Text>
            </View>
            <RefreshButton compact={compactHeader} onDone={handleRefreshDone} />
          </View>
          <View style={[styles.appBarActions, compactHeader && styles.appBarActionsCompact]}>
            <Pressable
              testID="appbar_translate"
              onPress={toggleTranslate}
              accessibilityRole="switch"
              accessibilityState={{ checked: room.translateEnabled }}
              accessibilityLabel={t('translateToggle')}
              style={[
                styles.pillBtn,
                compactHeader && styles.pillBtnCompact,
                room.translateEnabled && styles.pillBtnActive,
              ]}
            >
              <Text style={[styles.pillBtnText, room.translateEnabled && { color: colors.white }]}>
                {compactHeader ? '🌐' : `🌐 ${room.translateEnabled ? 'ON' : 'OFF'}`}
              </Text>
            </Pressable>
            <Pressable
              testID="appbar_language"
              onPress={() => setSettingsVisible(true)}
              accessibilityRole="button"
              accessibilityLabel={t('settings')}
              style={[styles.pillBtn, compactHeader && styles.pillBtnCompact]}
            >
              <Text style={styles.pillBtnText}>{compactHeader ? locale.toUpperCase() : LOCALE_NAMES[locale]}</Text>
            </Pressable>
            <Pressable
              testID="appbar_profile"
              onPress={() => setProfileTargetId(me.id)}
              accessibilityRole="button"
              accessibilityLabel={t('profile')}
              style={{ marginLeft: 2 }}
            >
              <Avatar uri={me.avatarUri} ring={me.avatarRing} size={34} showAddBadge testID="appbar_avatar" />
            </Pressable>
            <Pressable
              testID="appbar_settings"
              onPress={() => setSettingsVisible(true)}
              accessibilityRole="button"
              accessibilityLabel={t('settings')}
              style={styles.gearBtn}
            >
              <Text style={{ fontSize: 17 }}>⚙️</Text>
            </Pressable>
          </View>
        </View>
      </View>

      {/* 2탭 전환 바: 1번 홈 / 2번 채팅 */}
      <View style={styles.tabBar} testID="tab_bar" accessibilityRole="tablist">
        <View style={styles.tabBarInner}>
          <Pressable
            testID="tab_home"
            onPress={() => selectTab('home')}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === 'home' }}
            aria-selected={tab === 'home'}
            accessibilityLabel={t('tabHome')}
            style={[styles.tabBtn, tab === 'home' && styles.tabBtnActive]}
          >
            <Text style={[styles.tabBtnText, tab === 'home' && styles.tabBtnTextActive]} numberOfLines={1}>
              {t('tabHome')}
            </Text>
          </Pressable>
          <Pressable
            testID="tab_chat"
            onPress={() => selectTab('chat')}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === 'chat' }}
            aria-selected={tab === 'chat'}
            accessibilityLabel={
              unreadChatCount > 0
                ? `${t('tabChat')} · ${t('unreadMessagesLabel', { n: unreadChatCount })}`
                : t('tabChat')
            }
            style={[styles.tabBtn, tab === 'chat' && styles.tabBtnActive]}
          >
            <View style={styles.tabLabelRow}>
              <Text style={[styles.tabBtnText, tab === 'chat' && styles.tabBtnTextActive]} numberOfLines={1}>
                {t('tabChat')}
              </Text>
              {unreadChatCount > 0 ? (
                <View style={styles.tabUnreadBadge} testID="tab_chat_unread_badge">
                  <Text style={styles.tabUnreadBadgeText}>{formatUnreadBadge(unreadChatCount)}</Text>
                </View>
              ) : null}
            </View>
          </Pressable>
        </View>
      </View>

      <View
        ref={tabContentRef}
        style={[styles.tabContent, TOUCH_ACTION_PAN_Y]}
        testID="tab_content"
        onTouchStart={Platform.OS === 'web' ? undefined : handleTouchStart}
        onTouchEnd={Platform.OS === 'web' ? undefined : handleTouchEnd}
        onTouchCancel={Platform.OS === 'web' ? undefined : handleTouchCancel}
      >
      {/* 카톡식 상단 새 채팅 배너 — 홈 탭에 있는 동안 상대가 새 메시지를 보내면 3.5초간 뜨고, 탭하면 Meetup 탭으로 이동 */}
      {tab === 'home' && chatBanner ? (
        <View style={styles.newChatBannerLayer} pointerEvents="box-none" testID="new_chat_banner_layer">
          <Pressable
            testID="new_chat_banner"
            onPress={() => selectTab('chat')}
            onTouchStart={markHorizontalRegion}
            accessibilityRole="button"
            accessibilityLabel={t('newMessageBannerA11y', { name: chatBanner.name, message: chatBanner.preview })}
            style={({ pressed }) => [styles.newChatBanner, pressed && styles.newChatBannerPressed]}
          >
            <Text style={styles.newChatBannerText} numberOfLines={2} testID="new_chat_banner_text">
              💬 {chatBanner.name}: {chatBanner.preview}
            </Text>
          </Pressable>
        </View>
      ) : null}
      {refreshToast ? (
        <View style={styles.refreshToastLayer} pointerEvents="none" testID="refresh_done_toast">
          <Text style={styles.refreshToastText} accessibilityLiveRegion="polite">
            ✓ {t('refreshDone')}
          </Text>
        </View>
      ) : null}
      {pullRefreshing || pullOffset > 0 ? (
        <View
          style={[
            styles.pullRefreshOverlay,
            pullDragging ? null : PULL_RETURN_TRANSITION,
            // 당기는 동안엔 스피너 알약이 화면과 함께 손가락을 따라 내려오고, 놓으면 맨 위로 돌아온다
            { transform: [{ translateY: pullRefreshing ? 0 : pullOffset }] },
          ]}
          pointerEvents="none"
          testID="pull_refresh_indicator"
        >
          <View style={styles.pullRefreshPill}>
            <ActivityIndicator size="small" color={colors.white} testID="pull_refresh_spinner" />
            <Text style={styles.pullRefreshText}>{t('pullToRefresh')}</Text>
          </View>
        </View>
      ) : null}
      {tab === 'home' ? (
        /* ───────────── 탭 1 : 홈 (방송 스테이지 · 타이머 · 방 제목 · 번역 · 참여자) ───────────── */
        <ScrollView
          testID="home_tab"
          style={[
            styles.homeTab,
            TOUCH_ACTION_PAN_Y,
            pullDragging ? null : PULL_RETURN_TRANSITION,
            // 당겨서 새로고침: 손가락을 따라 화면(Home 내용)이 실제로 아래로 내려온다(최대 56px, 0.45 감쇠)
            { transform: [{ translateY: pullOffset }] },
          ]}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.column}>
            <BroadcastStage settings={room.background} live={isLiveMode} testID="broadcast_stage" />

            <View style={styles.stageActions}>
              <Pressable
                testID="open_background_edit"
                onPress={() => setBackgroundVisible(true)}
                style={styles.stageActionBtn}
                accessibilityRole="button"
                accessibilityLabel={t('bgEdit')}
              >
                <Text style={styles.stageActionText}>🎨 {t('bgEdit')}</Text>
              </Pressable>
              <Pressable
                onPress={() => setBackgroundVisible(true)}
                style={styles.stageActionBtn}
                accessibilityRole="button"
                accessibilityLabel={t('fontLabelShort')}
              >
                <Text style={styles.stageActionText} numberOfLines={1}>
                  🔤 {t('fontLabelShort')}: {fontOption.label}
                </Text>
              </Pressable>
            </View>

            {/* 무료 체험 임박·만료 경고 배너 (카운트다운 카드는 제거, 요금 안내는 제목 아래 링크로) */}
            <PricingBanner />

            {/* 방 헤더 + 초대 + 번역 토글 */}
            <View style={styles.roomHeader}>
              <View style={{ flex: 1, gap: 2 }}>
                {editingTitle ? (
                  <View style={styles.titleEditRow}>
                    <TextInput
                      testID="room_title_input"
                      value={titleDraft}
                      onChangeText={setTitleDraft}
                      placeholder={t('roomTitlePlaceholder')}
                      placeholderTextColor={colors.muted}
                      maxLength={ROOM_TITLE_MAX}
                      autoFocus
                      onSubmitEditing={saveRoomTitle}
                      accessibilityLabel={t('roomTitleEdit')}
                      style={styles.titleInput}
                    />
                    <Pressable
                      testID="room_title_save"
                      onPress={saveRoomTitle}
                      disabled={!titleTrimmed}
                      accessibilityRole="button"
                      accessibilityLabel={t('save')}
                      style={[styles.titleEditBtn, styles.titleSaveBtn, !titleTrimmed && { opacity: 0.4 }]}
                    >
                      <Text style={styles.titleSaveText}>✓</Text>
                    </Pressable>
                    <Pressable
                      testID="room_title_cancel"
                      onPress={cancelEditTitle}
                      accessibilityRole="button"
                      accessibilityLabel={t('cancel')}
                      style={styles.titleEditBtn}
                    >
                      <Text style={styles.titleCancelText}>✕</Text>
                    </Pressable>
                  </View>
                ) : (
                  <View style={styles.roomTitleRow}>
                    <Text style={[styles.roomTitle, { flexShrink: 1 }]} numberOfLines={1} testID="room_title_text">
                      {room.title || t('roomTitle')}
                    </Text>
                    <Pressable
                      testID="room_title_edit"
                      onPress={startEditTitle}
                      accessibilityRole="button"
                      accessibilityLabel={t('roomTitleEdit')}
                      hitSlop={8}
                      style={styles.titleEditIconBtn}
                    >
                      <Text style={styles.titleEditIcon}>✏️</Text>
                    </Pressable>
                  </View>
                )}
                <View style={styles.roomSubRow}>
                  <Text style={styles.roomSub} numberOfLines={1}>
                    {t('freeTrial')} · {t('dialogueAiUsage', { n: members.filter((m) => m.kind === 'dialogue_ai').length })}
                  </Text>
                  <Pressable
                    testID="open_pricing_link"
                    onPress={() => setPricingVisible(true)}
                    accessibilityRole="button"
                    accessibilityLabel={t('viewPlans')}
                    hitSlop={8}
                  >
                    <Text style={styles.roomSubLink} numberOfLines={1}>{t('viewPlans')} ›</Text>
                  </Pressable>
                </View>
              </View>
              <Pressable
                testID="open_invite"
                onPress={() => setInviteVisible(true)}
                accessibilityRole="button"
                accessibilityLabel={t('inviteTitle')}
                style={styles.inviteBtn}
              >
                <Text style={styles.inviteBtnText}>🔗 {t('invite')}</Text>
              </Pressable>
            </View>

            <View style={styles.translateRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.translateLabel}>🌐 {t('translateToggle')}</Text>
                <Text style={styles.translateCaption}>{t('translateCaption')}</Text>
              </View>
              <Switch
                testID="translate_switch_main"
                value={room.translateEnabled}
                onValueChange={toggleTranslate}
                trackColor={{ false: colors.borderStrong, true: colors.tealSoft }}
                thumbColor={colors.white}
              />
            </View>

            {/* 참여자 (사람 + AI 프로필 구분) — 가로 스크롤 영역은 탭 스와이프에서 제외 */}
            <View testID="participant_strip_region" onTouchStart={markHorizontalRegion}>
              <ParticipantStrip
                onPressMe={() => setProfileTargetId(me.id)}
                onEditMember={(member) => setProfileTargetId(member.id)}
                onManage={() => setMembersVisible(true)}
              />
            </View>

            <Pressable
              testID="home_go_chat"
              onPress={() => selectTab('chat')}
              accessibilityRole="button"
              accessibilityLabel={t('goToChat')}
              style={({ pressed }) => [styles.goChatBtn, pressed && { opacity: 0.85 }]}
            >
              <Text style={styles.goChatText}>{t('goToChat')}</Text>
            </Pressable>

            <Text style={styles.footerNote}>{t('aboutNote')}</Text>
          </View>
        </ScrollView>
      ) : (
        /* ───────────── 탭 2 : 채팅 (상단 IT 결과물 창 고정 + 독립 채팅창) ───────────── */
        <View testID="chat_tab" style={styles.chatTab}>
          {/* 상단 고정: 공유된 IT 결과물 창 (가장 최근/활성 결과물 + 바로 실행) */}
          <View style={styles.artifactDock}>
            <View style={styles.column}>
              <View style={styles.artifactWindow} testID="artifact_window">
                {sharedArtifact ? (
                  <>
                    <View style={styles.artifactWinHead}>
                      <View style={styles.artifactWinHeadLeft}>
                        <Badge
                          label={`🖥 ${t('artifactWindowTitle')}`}
                          bg={colors.purpleSoft}
                          fg={colors.purple}
                        />
                        <Text style={styles.artifactWinBadgeNote} numberOfLines={1}>
                          {t('artifactBadge')}
                        </Text>
                      </View>
                      <Pressable
                        testID="artifact_window_toggle"
                        onPress={() => setArtifactCollapsed((v) => !v)}
                        accessibilityRole="button"
                        accessibilityLabel={artifactCollapsed ? t('artifactWindowExpand') : t('artifactWindowCollapse')}
                        hitSlop={8}
                        style={styles.artifactWinToggleBtn}
                      >
                        <Text style={styles.artifactWinToggleText}>
                          {artifactCollapsed
                            ? `▾ ${t('artifactWindowExpand')}`
                            : `▴ ${t('artifactWindowCollapse')}`}
                        </Text>
                      </Pressable>
                    </View>

                    <View style={styles.artifactWinBody}>
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={styles.artifactWinTitle} numberOfLines={1} testID="artifact_window_title">
                          {sharedArtifact.title}
                        </Text>
                        <Text style={styles.artifactWinMeta} numberOfLines={1}>
                          {sharedArtifactAuthor?.name ?? ''} · ▶ {sharedArtifact.runCount}
                          {sharedArtifact.saved ? ` · 💾 ${t('sandboxSaved')}` : ''}
                        </Text>
                      </View>
                      <AppButton
                        small
                        label={`▶ ${t('runNow')}`}
                        onPress={() => openSandbox(sharedArtifact.id)}
                        tone="primary"
                        testID="artifact_window_run"
                      />
                    </View>

                    {!artifactCollapsed ? (
                      <View style={styles.artifactWinExtra}>
                        <Text style={styles.artifactWinCode} numberOfLines={1}>
                          {sharedArtifactFirstLine}
                        </Text>
                        <AppButton
                          small
                          label={`📄 ${t('openFile')}`}
                          onPress={() => openFile(sharedArtifact.id)}
                          tone="ghost"
                          testID="artifact_window_open_file"
                        />
                      </View>
                    ) : null}
                  </>
                ) : (
                  <View style={styles.artifactWinEmptyRow}>
                    <Badge
                      label={`🖥 ${t('artifactWindowTitle')}`}
                      bg={colors.purpleSoft}
                      fg={colors.purple}
                    />
                    <Text style={styles.artifactWinEmptyText} numberOfLines={1} testID="artifact_window_empty">
                      {t('artifactWindowEmpty')}
                    </Text>
                  </View>
                )}
              </View>
            </View>
          </View>

          {/* 독립 채팅창: 메시지 리스트 스크롤 영역 — 드래그 시 자판 내림(on-drag) + 말풍선 영역 탭 시 자판 내림 */}
          <ScrollView
            ref={chatScrollRef}
            testID="chat_message_list"
            style={[styles.chatScroll, TOUCH_ACTION_PAN_Y]}
            contentContainerStyle={styles.chatScrollContent}
            keyboardDismissMode={Platform.OS === 'web' ? 'none' : 'on-drag'}
            keyboardShouldPersistTaps="handled"
            onContentSizeChange={() => chatScrollRef.current?.scrollToEnd({ animated: true })}
          >
            <View style={styles.column}>
              <View style={styles.messages}>
                {messages.map((msg) => (
                  <MessageBubble
                    key={msg.id}
                    message={msg}
                    member={memberById.get(msg.memberId)}
                    artifact={msg.artifactId ? artifacts[msg.artifactId] : undefined}
                    onRunArtifact={openSandbox}
                    onOpenArtifact={openFile}
                    onRequestChanges={requestChanges}
                  />
                ))}
              </View>
            </View>
          </ScrollView>

          {/* 독립 채팅창: 하단 입력창 고정 */}
          <View style={styles.composerDock} testID="chat_composer_dock" onTouchStart={markHorizontalRegion}>
            <View style={styles.column}>
              <Composer
                ref={composerRef}
                onViewPlans={() => setPricingVisible(true)}
                onFocusInput={handleComposerFocus}
              />
            </View>
          </View>
        </View>
      )}
      </View>

      <InviteModal visible={inviteVisible} onClose={() => setInviteVisible(false)} />
      <ProfileEditModal
        visible={profileVisible}
        onClose={() => setProfileTargetId(null)}
        targetMember={profileTargetId ? members.find((m) => m.id === profileTargetId) ?? me : null}
      />
      <BackgroundEditModal visible={backgroundVisible} onClose={() => setBackgroundVisible(false)} />
      <PricingModal visible={pricingVisible} onClose={() => setPricingVisible(false)} />
      <SettingsModal
        visible={settingsVisible}
        onClose={() => setSettingsVisible(false)}
        onOpenLicenses={() => {
          setSettingsVisible(false);
          setLicenseVisible(true);
        }}
      />
      <LicenseModal visible={licenseVisible} onClose={() => setLicenseVisible(false)} />
      <MembersModal
        visible={membersVisible}
        onClose={() => setMembersVisible(false)}
        onOpenPlans={() => {
          setMembersVisible(false);
          setPricingVisible(true);
        }}
      />
      <SandboxModal
        visible={Boolean(sandboxArtifactId && sandboxArtifact)}
        artifact={sandboxArtifact}
        onClose={() => setSandboxArtifactId(null)}
      />
      <FileModal
        visible={Boolean(fileArtifactId && fileArtifact)}
        artifact={fileArtifact}
        onClose={() => setFileArtifactId(null)}
        onRun={() => {
          const id = fileArtifactId;
          setFileArtifactId(null);
          if (id) setSandboxArtifactId(id);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  connectingBody: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  connectingCard: {
    width: '100%',
    maxWidth: 360,
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.card,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 20,
    paddingVertical: 24,
  },
  connectingTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.deepTeal,
    textAlign: 'center',
  },
  connectingHint: {
    fontSize: 12,
    color: colors.muted,
    textAlign: 'center',
    lineHeight: 18,
  },
  root: {
    flex: 1,
    flexDirection: 'column',
    width: '100%',
    maxWidth: '100%',
    minWidth: 0,
    minHeight: 0,
    overflow: 'hidden',
    backgroundColor: colors.cream,
  },
  /** 상단 헤더 — flexShrink: 0 으로 고정 쉘. 웹(iOS PWA)에서는 index.html CSS 가 env(safe-area-inset-top) 만큼 paddingTop 을 준다 */
  appBar: {
    flexShrink: 0,
    backgroundColor: colors.card,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingTop: Platform.OS === 'android' ? 30 : 0,
  },
  appBarInner: {
    width: '100%',
    maxWidth: 600,
    alignSelf: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  appBarInnerCompact: {
    gap: 6,
  },
  brandWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  /** 320px 폭에서도 32px ↻ 버튼과 오른쪽 액션 버튼이 겹치지 않도록 간격을 좁힌다 */
  brandWrapCompact: {
    gap: 4,
  },
  brand: {
    fontSize: 17,
    fontWeight: '900',
    color: colors.deepTeal,
    letterSpacing: 0.3,
    // 390px iPhone에서도 `Ki-Meetup`이 절대 두 줄로 꺾이지 않게 한다
    flexShrink: 0,
  },
  brandCompact: {
    fontSize: 16,
  },
  livePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: colors.coralSoft,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radii.pill,
  },
  demoPill: {
    backgroundColor: colors.mint,
  },
  livePillCompact: {
    paddingHorizontal: 4,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.coral,
  },
  demoDot: {
    backgroundColor: colors.muted,
  },
  liveText: {
    fontSize: 10,
    fontWeight: '900',
    color: colors.coral,
    letterSpacing: 0.5,
  },
  demoText: {
    color: colors.muted,
  },
  appBarActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  appBarActionsCompact: {
    gap: 4,
  },
  pillBtn: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.card,
    borderRadius: radii.pill,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  pillBtnCompact: {
    paddingHorizontal: 5,
  },
  pillBtnActive: {
    backgroundColor: colors.teal,
    borderColor: colors.teal,
  },
  pillBtnText: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.teal,
  },
  gearBtn: {
    padding: 4,
  },
  refreshBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    position: 'relative',
    zIndex: 20,
  },
  refreshBtnCompact: {
    width: REFRESH_BUTTON_MIN_SIZE,
    height: REFRESH_BUTTON_MIN_SIZE,
    borderRadius: REFRESH_BUTTON_MIN_SIZE / 2,
  },
  refreshBtnBusy: {
    backgroundColor: colors.mintSoft,
  },
  refreshBtnDone: {
    backgroundColor: colors.teal,
    borderColor: colors.teal,
  },
  refreshSpinner: {
    transform: [{ scale: 0.75 }],
  },
  refreshBtnText: {
    fontSize: 18,
    lineHeight: 21,
    fontWeight: '900',
    color: colors.teal,
  },
  refreshBtnTextCompact: {
    fontSize: 16,
    lineHeight: 19,
  },
  refreshBtnTextDone: {
    color: colors.white,
  },
  /** Home / Meetup 탭 바 — flexShrink: 0 으로 고정 쉘 (본문만 스크롤) */
  tabBar: {
    flexShrink: 0,
    backgroundColor: colors.card,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  tabBarInner: {
    width: '100%',
    maxWidth: 600,
    alignSelf: 'center',
    flexDirection: 'row',
    gap: 6,
    backgroundColor: colors.mintSoft,
    borderRadius: radii.pill,
    padding: 3,
  },
  tabBtn: {
    flex: 1,
    borderRadius: radii.pill,
    paddingVertical: 8,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabBtnActive: {
    backgroundColor: colors.teal,
  },
  tabBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.teal,
  },
  tabBtnTextActive: {
    color: colors.white,
  },
  tabLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    minWidth: 0,
    maxWidth: '100%',
  },
  /** Meetup 탭 버튼의 읽지 않은 새 메시지 숫자 배지 */
  tabUnreadBadge: {
    minWidth: 17,
    height: 17,
    paddingHorizontal: 4,
    borderRadius: 9,
    backgroundColor: colors.coral,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabUnreadBadgeText: {
    color: colors.white,
    fontSize: 10,
    fontWeight: '900',
    lineHeight: 12,
  },
  /** 카톡식 상단 새 채팅 배너 — 탭 콘텐츠 맨 위에 겹쳐 띄운다 (레이아웃 밀림 없음) */
  newChatBannerLayer: {
    position: 'absolute',
    top: 8,
    left: 12,
    right: 12,
    zIndex: 40,
    alignItems: 'center',
  },
  newChatBanner: {
    width: '100%',
    maxWidth: 600,
    minWidth: 0,
    backgroundColor: colors.card,
    borderRadius: radii.lg,
    borderWidth: 1.5,
    borderColor: colors.tealSoft,
    paddingHorizontal: 14,
    paddingVertical: 10,
    boxShadow: '0 4px 14px rgba(11, 59, 53, 0.18)',
  },
  newChatBannerPressed: {
    backgroundColor: colors.mintSoft,
  },
  newChatBannerText: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.text,
    lineHeight: 18,
  },
  scrollContent: {
    padding: 12,
    paddingBottom: 40,
  },
  homeTab: {
    flex: 1,
    width: '100%',
    minWidth: 0,
  },
  column: {
    width: '100%',
    maxWidth: 600,
    minWidth: 0,
    alignSelf: 'center',
    gap: 11,
  },
  stageActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: -3,
  },
  stageActionBtn: {
    flex: 1,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingVertical: 8,
    paddingHorizontal: 10,
    alignItems: 'center',
  },
  stageActionText: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.teal,
  },
  roomHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  roomTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  titleEditIconBtn: {
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: radii.pill,
    backgroundColor: colors.mintSoft,
  },
  titleEditIcon: {
    fontSize: 12,
  },
  titleEditRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  titleInput: {
    minWidth: 0,
    maxWidth: '100%',
    flex: 1,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.cream,
    paddingHorizontal: 10,
    paddingVertical: 6,
    fontSize: 16,
    fontWeight: '800',
    color: colors.text,
    fontFamily: SYSTEM_FONT,
  },
  titleEditBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.card,
  },
  titleSaveBtn: {
    backgroundColor: colors.teal,
    borderColor: colors.teal,
  },
  titleSaveText: {
    fontSize: 14,
    fontWeight: '900',
    color: colors.white,
  },
  titleCancelText: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.muted,
  },
  roomTitle: {
    fontSize: 17,
    fontWeight: '900',
    color: colors.text,
  },
  roomSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  roomSub: {
    fontSize: 11,
    color: colors.muted,
    fontWeight: '700',
    flexShrink: 1,
  },
  roomSubLink: {
    fontSize: 11,
    color: colors.coral,
    fontWeight: '800',
  },
  inviteBtn: {
    backgroundColor: colors.coral,
    borderRadius: radii.md,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  inviteBtnText: {
    color: colors.white,
    fontSize: 13,
    fontWeight: '800',
  },
  translateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.card,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 13,
    paddingVertical: 10,
  },
  translateLabel: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.text,
  },
  translateCaption: {
    fontSize: 11,
    color: colors.muted,
    marginTop: 1,
  },
  goChatBtn: {
    backgroundColor: colors.deepTeal,
    borderRadius: radii.lg,
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  goChatText: {
    color: colors.white,
    fontSize: 14,
    fontWeight: '800',
  },
  footerNote: {
    textAlign: 'center',
    fontSize: 10,
    color: colors.muted,
    marginTop: 4,
    fontFamily: SYSTEM_FONT,
  },
  /** 본문 영역(Home / Meetup) — 헤더·탭바 아래 남은 공간만 차지하고 여기서만 스크롤된다.
   *  웹에서는 index.html CSS(`[data-testid="tab_content"]`)가 overflow-y: auto 를 준다 */
  tabContent: {
    flex: 1,
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    width: '100%',
    maxWidth: '100%',
    minWidth: 0,
    minHeight: 0,
    overflow: 'hidden',
  },
  /** 새로고침 완료 피드백 토스트 — 탭 콘텐츠 맨 위 중앙에 잠깐 뜨는 알약 */
  refreshToastLayer: {
    position: 'absolute',
    top: 8,
    left: 0,
    right: 0,
    zIndex: 35,
    alignItems: 'center',
    pointerEvents: 'none',
  },
  refreshToastText: {
    backgroundColor: colors.deepTeal,
    color: colors.white,
    fontSize: 12,
    fontWeight: '800',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: radii.pill,
    overflow: 'hidden',
  },
  /** 당겨서 새로고침 인디케이터 — 탭 콘텐츠 맨 위 중앙에 잠깐 뜨는 알약 */
  pullRefreshOverlay: {
    position: 'absolute',
    top: 10,
    left: 0,
    right: 0,
    zIndex: 30,
    alignItems: 'center',
    pointerEvents: 'none',
  },
  pullRefreshPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.deepTeal,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: radii.pill,
    overflow: 'hidden',
  },
  pullRefreshText: {
    color: colors.white,
    fontSize: 12,
    fontWeight: '800',
  },
  chatTab: {
    flex: 1,
    width: '100%',
    maxWidth: '100%',
    minWidth: 0,
    overflow: 'hidden',
  },
  artifactDock: {
    flexShrink: 0,
    width: '100%',
    maxWidth: '100%',
    minWidth: 0,
    overflow: 'hidden',
    backgroundColor: colors.card,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  artifactWindow: {
    width: '100%',
    maxWidth: '100%',
    minWidth: 0,
    overflow: 'hidden',
    backgroundColor: colors.purpleSoft,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: '#D8D2F6',
    paddingHorizontal: 12,
    paddingVertical: 9,
    gap: 6,
  },
  artifactWinHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    minWidth: 0,
    maxWidth: '100%',
  },
  artifactWinHeadLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  artifactWinBadgeNote: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.purple,
    flexShrink: 1,
  },
  artifactWinToggleBtn: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radii.pill,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: '#D8D2F6',
  },
  artifactWinToggleText: {
    fontSize: 10,
    fontWeight: '800',
    color: colors.purple,
  },
  artifactWinBody: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  artifactWinTitle: {
    fontSize: 15,
    fontWeight: '900',
    color: colors.text,
  },
  artifactWinMeta: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.muted,
  },
  artifactWinExtra: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  artifactWinCode: {
    flex: 1,
    fontSize: 10,
    color: colors.muted,
    fontFamily: 'monospace',
  },
  artifactWinEmptyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  artifactWinEmptyText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    color: colors.muted,
  },
  chatScroll: {
    flex: 1,
  },
  chatScrollContent: {
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 12,
  },
  messages: {
    marginTop: 2,
  },
  composerDock: {
    flexShrink: 0,
    width: '100%',
    maxWidth: '100%',
    minWidth: 0,
    backgroundColor: colors.card,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingHorizontal: 12,
    paddingTop: 6,
    paddingBottom: 8,
  },
});
