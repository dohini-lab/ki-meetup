import React, { useEffect } from 'react';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { Platform, StyleSheet, Text, View } from 'react-native';

import { FONT_LOAD_MAP } from './src/domain/fontAssets';
import { I18nProvider } from './src/i18n';
import { MainScreen } from './src/screens/MainScreen';
import { installViewportScrollReset, type ScrollResetDocument, type ScrollResetWindow } from './src/lib/viewportLock';

import { RoomProvider } from './src/state/RoomContext';
import { colors, SYSTEM_FONT } from './src/theme';

export default function App() {
  // SIL OFL 1.1 무료 폰트 5종을 원본 그대로 로드 (실패해도 기본 글꼴로 앱은 계속 동작)
  const [fontsLoaded, fontError] = useFonts(FONT_LOAD_MAP);

  // 웹 루트 가로 넘침 잠금 + 뷰포트 고정 — 아이폰 사파리/PWA 에서 화면 밖 요소나 자판으로
  // 문서(html/body/#root)가 밀려 상단바가 노치 뒤로 말려 들어가지 않게 fixed; inset: 0 으로 못 박는다
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const html = document.documentElement;
    html.style.position = 'fixed';
    html.style.inset = '0';
    html.style.overflow = 'hidden';
    html.style.overflowX = 'hidden';
    html.style.overscrollBehavior = 'none';
    document.body.style.position = 'fixed';
    document.body.style.inset = '0';
    document.body.style.overflow = 'hidden';
    document.body.style.overflowX = 'hidden';
    document.body.style.overscrollBehavior = 'none';
    document.body.style.maxWidth = '100%';
    const root = document.getElementById('root');
    if (root) {
      root.style.position = 'fixed';
      root.style.inset = '0';
      root.style.width = '100%';
      root.style.height = '100%';
      root.style.maxWidth = '100vw';
      root.style.minWidth = '0';
      root.style.overflow = 'hidden';
      root.style.overflowX = 'hidden';
    }
  }, []);

  // 웹(iOS 홈 화면 웹앱 PWA 포함): 다른 앱을 갔다 돌아오거나 자판이 열렸다 닫힐 때(iOS WebKit)
  // 뷰포트가 위로 밀려 상단바가 노치/상태바 뒤로 말려 올라가는 현상
  // → visibilitychange·pageshow·focus + visualViewport resize/scroll 시 즉시 (0, 0)으로 원복
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined' || typeof document === 'undefined') return;
    return installViewportScrollReset(
      window as unknown as ScrollResetWindow,
      document as unknown as ScrollResetDocument,
    );
  }, []);

  if (!fontsLoaded && !fontError) {
    return (
      <View style={styles.loading}>
        <Text style={styles.loadingText}>Ki-Meetup · LIVE</Text>
      </View>
    );
  }

  return (
    <I18nProvider>
      <RoomProvider>
        <StatusBar style="dark" />
        <MainScreen />
      </RoomProvider>
    </I18nProvider>
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    width: '100%',
    maxWidth: '100%',
    minWidth: 0,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.cream,
  },
  loadingText: {
    fontSize: 20,
    fontWeight: '900',
    color: colors.deepTeal,
    fontFamily: SYSTEM_FONT,
  },
});
