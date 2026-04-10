import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Colors } from '../theme/colors';

interface AnalysisBarProps {
  label: string;
  /** Fraction 0–1 (determines fill width) */
  fraction: number;
  /** Human-readable value displayed on the right */
  displayValue: string;
  /** Optional fill color — defaults to encrypt purple */
  fillColor?: string;
}

const AnalysisBar: React.FC<AnalysisBarProps> = ({
  label,
  fraction,
  displayValue,
  fillColor = Colors.encryptPrimary,
}) => {
  const clampedFraction = Math.max(0, Math.min(fraction, 1));

  return (
    <View style={styles.container}>
      <View style={styles.labelRow}>
        <Text style={styles.label}>{label}</Text>
        <Text style={styles.value}>{displayValue}</Text>
      </View>
      <View style={styles.track}>
        <View
          style={[
            styles.fill,
            { width: `${clampedFraction * 100}%`, backgroundColor: fillColor },
          ]}
        />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    gap: 6,
  },
  labelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  label: {
    fontSize: 11,
    color: Colors.textSecondary,
  },
  value: {
    fontSize: 11,
    fontWeight: '500',
    color: Colors.encryptLight,
  },
  track: {
    height: 4,
    borderRadius: 2,
    backgroundColor: Colors.border,
    overflow: 'hidden',
  },
  fill: {
    height: 4,
    borderRadius: 2,
  },
});

export default AnalysisBar;
