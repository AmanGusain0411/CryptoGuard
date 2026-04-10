import React, { useCallback } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Colors } from '../theme/colors';

// ── Props ──────────────────────────────────────────────────────────────────────

interface PinPadProps {
  /** Current PIN digits as array, max 6 */
  digits: string[];
  /** Called when a digit key is pressed */
  onDigit: (digit: string) => void;
  /** Called when delete key is pressed */
  onDelete: () => void;
}

// ── Keypad layout ──────────────────────────────────────────────────────────────

const ROWS: string[][] = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['', '0', '⌫'],
];

const MAX_DIGITS = 6;

// ── Component ──────────────────────────────────────────────────────────────────

const PinPad: React.FC<PinPadProps> = ({ digits, onDigit, onDelete }) => {
  const handleKey = useCallback(
    (key: string) => {
      if (key === '⌫') {
        onDelete();
      } else if (key !== '' && digits.length < MAX_DIGITS) {
        onDigit(key);
      }
    },
    [digits.length, onDigit, onDelete],
  );

  return (
    <View style={styles.container}>
      {/* PIN dots */}
      <View style={styles.dotsRow} accessibilityLabel={`PIN: ${digits.length} digits entered`}>
        {Array.from({ length: MAX_DIGITS }).map((_, i) => (
          <View
            key={i}
            style={[
              styles.dot,
              i < digits.length ? styles.dotFilled : styles.dotEmpty,
            ]}
          />
        ))}
      </View>

      {/* Numeric keypad */}
      <View style={styles.keypad}>
        {ROWS.map((row, rowIdx) => (
          <View key={rowIdx} style={styles.row}>
            {row.map((key, colIdx) => (
              <TouchableOpacity
                key={colIdx}
                style={[styles.key, key === '' && styles.keyHidden]}
                activeOpacity={key === '' ? 1 : 0.7}
                onPress={() => handleKey(key)}
                disabled={key === ''}
                accessibilityLabel={key === '⌫' ? 'Delete' : key === '' ? undefined : `Digit ${key}`}
                accessibilityRole={key === '' ? 'none' : 'button'}
              >
                <Text style={[styles.keyText, key === '⌫' && styles.deleteText]}>
                  {key}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        ))}
      </View>
    </View>
  );
};

// ── Styles ─────────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: {
    gap: 28,
    alignItems: 'center',
  },

  // Dots
  dotsRow: {
    flexDirection: 'row',
    gap: 14,
  },
  dot: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  dotFilled: {
    backgroundColor: Colors.decryptPrimary,
  },
  dotEmpty: {
    backgroundColor: Colors.border,
    borderWidth: 1,
    borderColor: Colors.textMuted,
  },

  // Keypad
  keypad: {
    gap: 12,
    alignSelf: 'stretch',
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 12,
  },
  key: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: Colors.surface,
    borderWidth: 0.5,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyHidden: {
    backgroundColor: 'transparent',
    borderColor: 'transparent',
  },
  keyText: {
    fontSize: 20,
    fontWeight: '400',
    color: Colors.textPrimary,
  },
  deleteText: {
    fontSize: 18,
    color: Colors.textSecondary,
  },
});

export default PinPad;
