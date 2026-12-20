import React from 'react';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { StyleSheet, Text, View } from 'react-native';

import { FONT_LOAD_MAP } from './src/domain/fontAssets';
import { I18nProvider } from './src/i18n';
import { MainScreen } from './src/screens/MainScreen';
import { RoomProvider } from './src/state/RoomContext';
import { colors, SYSTEM_FONT } from './src/theme';

export default function App() {
  // SIL OFL 1.1 무료 폰트 5종을 원본 그대로 로드 (실패해도 기본 글꼴로 앱은 계속 동작)
  const [fontsLoaded, fontError] = useFonts(FONT_LOAD_MAP);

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
