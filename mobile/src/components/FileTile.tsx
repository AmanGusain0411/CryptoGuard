import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Colors } from '../theme/colors';
import SensitivityBadge from './SensitivityBadge';
import { FileHistoryEntry } from '../store/useAppStore';

// ── Helpers ────────────────────────────────────────────────────────────────────

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// ── Props ──────────────────────────────────────────────────────────────────────

interface FileTileProps {
  item: FileHistoryEntry;
  onPress?: (item: FileHistoryEntry) => void;
  showDecryptButton?: boolean;
  onDecryptPress?: (item: FileHistoryEntry) => void;
}

// ── Component ──────────────────────────────────────────────────────────────────

const FileTile: React.FC<FileTileProps> = ({
  item,
  onPress,
  showDecryptButton = false,
  onDecryptPress,
}) => {
  const encryptedDate = new Date(item.encryptedAt);
  const dateStr = encryptedDate.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  return (
    <TouchableOpacity
      style={styles.tile}
      activeOpacity={onPress ? 0.75 : 1}
      onPress={onPress ? () => onPress(item) : undefined}
      accessibilityRole="button"
      accessibilityLabel={`File: ${item.fileName}`}
    >
      {/* File icon */}
      <View style={styles.iconBox}>
        <Text style={styles.iconText}>🔒</Text>
      </View>

      {/* Info block */}
      <View style={styles.infoBlock}>
        <Text style={styles.fileName} numberOfLines={1}>
          {item.fileName}
        </Text>
        <Text style={styles.meta}>
          {formatFileSize(item.fileSize)} · {item.algorithm} · {dateStr}
        </Text>
        <SensitivityBadge level={item.sensitivity} />
      </View>

      {/* Decrypt button (optional) */}
      {showDecryptButton && (
        <TouchableOpacity
          style={styles.decryptBtn}
          onPress={() => onDecryptPress?.(item)}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          accessibilityLabel={`Decrypt ${item.fileName}`}
          accessibilityRole="button"
        >
          <Text style={styles.decryptBtnText}>Decrypt</Text>
        </TouchableOpacity>
      )}
    </TouchableOpacity>
  );
};

// ── Styles ─────────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  tile: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surface,
    borderRadius: 12,
    borderWidth: 0.5,
    borderColor: Colors.border,
    padding: 12,
    gap: 12,
  },
  iconBox: {
    width: 42,
    height: 42,
    borderRadius: 10,
    backgroundColor: Colors.surfaceDeep,
    borderWidth: 0.5,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  iconText: {
    fontSize: 20,
  },
  infoBlock: {
    flex: 1,
    gap: 4,
  },
  fileName: {
    fontSize: 13,
    fontWeight: '500',
    color: Colors.textPrimary,
  },
  meta: {
    fontSize: 10,
    color: Colors.textSecondary,
  },
  decryptBtn: {
    backgroundColor: Colors.decryptPrimary,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
    flexShrink: 0,
  },
  decryptBtnText: {
    fontSize: 11,
    fontWeight: '600',
    color: Colors.white,
  },
});

export default FileTile;
