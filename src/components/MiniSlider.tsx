import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';

import { colors, radii } from '../theme';

/** 탭/클릭으로 값을 조절하는 슬라이더 (밝기·오버레이용) */
export function MiniSlider({
  label,
  value,
  min,
  max,
  step,
  valueLabel,
  onChange,
  testID,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  valueLabel: string;
  onChange: (next: number) => void;
  testID?: string;
}) {
  const [width, setWidth] = useState(0);
  const ratio = Math.min(1, Math.max(0, (value - min) / (max - min)));

  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);

  const setFromLocation = (locationX: number) => {
    if (width <= 0) return;
    const raw = min + (locationX / width) * (max - min);
    const snapped = Math.round(raw / step) * step;
    const clamped = Math.min(max, Math.max(min, snapped));
    onChange(Number(clamped.toFixed(4)));
  };

  return (
    <View style={styles.wrap} testID={testID}>
      <View style={styles.row}>
        <Text style={styles.label}>{label}</Text>
        <Text style={styles.value}>{valueLabel}</Text>
      </View>
      <Pressable
        onLayout={onLayout}
        onPress={(e) => setFromLocation(e.nativeEvent.locationX)}
        accessibilityRole="adjustable"
        accessibilityLabel={`${label} ${valueLabel}`}
        style={styles.track}
      >
        <View style={[styles.fill, { width: `${Math.round(ratio * 100)}%` }]} />
        <View style={[styles.knob, { left: `${Math.round(ratio * 100)}%` }]} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 6,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.text,
  },
  value: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.teal,
  },
  track: {
    height: 28,
    borderRadius: radii.pill,
    backgroundColor: colors.mint,
    justifyContent: 'center',
    overflow: 'hidden',
  },
  fill: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    backgroundColor: colors.tealSoft,
    opacity: 0.45,
  },
  knob: {
    position: 'absolute',
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: colors.teal,
    marginLeft: -9,
    borderWidth: 2,
    borderColor: colors.white,
  },
});
