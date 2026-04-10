import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { SensitivityLevel, getSensitivityColors } from '../theme/colors';


interface SensitivityBadgeProps {
  level: SensitivityLevel;
}

const SensitivityBadge: React.FC<SensitivityBadgeProps> = ({ level }) => {
  const sc = getSensitivityColors(level);

  const labels: Record<SensitivityLevel, string> = {
    HIGH: 'High',
    MEDIUM: 'Medium',
    LOW: 'Low',
  };

  return (
    <View style={[styles.badge, { backgroundColor: sc.bg }]}>
      <View style={[styles.dot, { backgroundColor: sc.dot }]} />
      <Text style={[styles.label, { color: sc.text }]}>{labels[level]}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    gap: 5,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  label: {
    fontSize: 10,
    fontWeight: '600',
    letterSpacing: 0.3,
  },
});

export default SensitivityBadge;
