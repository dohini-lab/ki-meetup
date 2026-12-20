import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      // 컴포넌트 스모크 테스트가 react-native-web으로 렌더되도록 별칭 (앱 빌드는 Metro가 처리)
      'react-native': 'react-native-web',
    },
    extensions: ['.web.tsx', '.web.ts', '.tsx', '.ts', '.jsx', '.js', '.json'],
  },
  test: {
    environment: 'node',
    include: ['src/**/__tests__/**/*.test.{ts,tsx}'],
  },
});
