import React, { useEffect } from 'react';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { Platform, StyleSheet, Text, View } from 'react-native';

import { FONT_LOAD_MAP } from './src/domain/fontAssets';
import { I18nProvider } from './src/i18n';
import { MainScreen } from './src/screens/MainScreen';
import { RoomProvider } from './src/state/RoomContext';
import { colors, SYSTEM_FONT } from './src/theme';

export default function App() {
  // SIL OFL 1.1 무료 폰트 5종을 원본 그대로 로드 (실패해도 기본 글꼴로 앱은 계속 동작)
  const [fontsLoaded, fontError] = useFonts(FONT_LOAD_MAP);

  // 웹 루트 가로 넘침 잠금 — 아이폰 사파리에서 화면 밖 요소 때문에 좌우로 밀리지 않게 한다
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    document.documentElement.style.overflowX = 'hidden';
    document.body.style.overflowX = 'hidden';
    document.body.style.maxWidth = '100%';
    const root = document.getElementById('root');
    if (root) {
      root.style.width = '100%';
      root.style.maxWidth = '100vw';
      root.style.minWidth = '0';
      root.style.overflowX = 'hidden';
    }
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
