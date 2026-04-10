import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  FlatList,
  ListRenderItemInfo,
  StatusBar,
  SafeAreaView,
} from 'react-native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useNavigation } from '@react-navigation/native';
import { Colors } from '../theme/colors';
import { useAppStore, FileHistoryEntry } from '../store/useAppStore';
import SensitivityBadge from '../components/SensitivityBadge';
import { RootStackParamList } from '../../App';

// ── Navigation type ────────────────────────────────────────────────────────────

type HomeNavProp = NativeStackNavigationProp<RootStackParamList, 'Home'>;

// ── Helpers ────────────────────────────────────────────────────────────────────

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function algorithmShortLabel(algorithm: string): string {
  // Already-stored technical name, displayed as-is in the file list
  return algorithm;
}

// ── Sub-components ─────────────────────────────────────────────────────────────

const FileIcon: React.FC = () => (
  <View style={styles.fileIconBox}>
    <Text style={styles.fileIconText}>🔒</Text>
  </View>
);

interface StatCardProps {
  label: string;
  value: string | number;
}

const StatCard: React.FC<StatCardProps> = ({ label, value }) => (
  <View style={styles.statCard}>
    <Text style={styles.statValue}>{value}</Text>
    <Text style={styles.statLabel}>{label}</Text>
  </View>
);

interface RecentFileRowProps {
  item: FileHistoryEntry;
}

const RecentFileRow: React.FC<RecentFileRowProps> = ({ item }) => (
  <View style={styles.fileRow}>
    <FileIcon />
    <View style={styles.fileInfo}>
      <Text style={styles.fileName} numberOfLines={1}>
        {item.fileName}
      </Text>
      <Text style={styles.fileMeta}>
        {formatFileSize(item.fileSize)} · {algorithmShortLabel(item.algorithm)}
      </Text>
    </View>
    <SensitivityBadge level={item.sensitivity} />
  </View>
);

// ── Main Screen ────────────────────────────────────────────────────────────────

const HomeScreen: React.FC = () => {
  const navigation = useNavigation<HomeNavProp>();
  const filesEncrypted = useAppStore((s) => s.filesEncrypted);
  const filesHistory = useAppStore((s) => s.filesHistory);

  const recentFiles = filesHistory.slice(0, 10);

  const renderItem = ({ item }: ListRenderItemInfo<FileHistoryEntry>) => (
    <RecentFileRow item={item} />
  );

  const keyExtractor = (item: FileHistoryEntry): string => item.id;

  const ListHeaderComponent = (
    <View style={styles.listHeader}>
      {/* ── App Header ──────────────────────────────────────────────────── */}
      <View style={styles.header}>
        <View>
          <Text style={styles.appName}>CryptoGuard</Text>
          <Text style={styles.subtitle}>Welcome back</Text>
        </View>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>AG</Text>
        </View>
      </View>

      {/* ── Stats Grid ──────────────────────────────────────────────────── */}
      <View style={styles.statsGrid}>
        <StatCard label="Files encrypted" value={filesEncrypted} />
        <StatCard label="Security score" value="98%" />
      </View>

      {/* ── Encrypt CTA ─────────────────────────────────────────────────── */}
      <TouchableOpacity
        style={styles.ctaButton}
        activeOpacity={0.85}
        onPress={() => navigation.navigate('Encrypt')}
        accessibilityLabel="Encrypt a file"
        accessibilityRole="button"
      >
        <View style={styles.ctaIconBox}>
          <Text style={styles.ctaIcon}>🔐</Text>
        </View>
        <View style={styles.ctaTextBox}>
          <Text style={styles.ctaLabel}>Encrypt a file</Text>
          <Text style={styles.ctaSubtitle}>AI selects the best mode</Text>
        </View>
        <Text style={styles.ctaArrow}>›</Text>
      </TouchableOpacity>

      {/* ── Section title ────────────────────────────────────────────────── */}
      <Text style={styles.sectionTitle}>Recent files</Text>
    </View>
  );

  const ListEmptyComponent = (
    <View style={styles.emptyBox}>
      <Text style={styles.emptyIcon}>📂</Text>
      <Text style={styles.emptyText}>No files encrypted yet</Text>
      <Text style={styles.emptyHint}>Tap "Encrypt a file" to get started</Text>
    </View>
  );

  const ItemSeparator = () => <View style={styles.separator} />;

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="light-content" backgroundColor={Colors.background} />
      <FlatList<FileHistoryEntry>
        data={recentFiles}
        renderItem={renderItem}
        keyExtractor={keyExtractor}
        ListHeaderComponent={ListHeaderComponent}
        ListEmptyComponent={ListEmptyComponent}
        ItemSeparatorComponent={ItemSeparator}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
      />
    </SafeAreaView>
  );
};

// ── Styles ─────────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  listContent: {
    paddingBottom: 32,
  },
  listHeader: {
    paddingHorizontal: 16,
    paddingTop: 16,
    gap: 14,
  },

  // Header
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  appName: {
    fontSize: 15,
    fontWeight: '500',
    color: Colors.textPrimary,
    letterSpacing: 0.2,
  },
  subtitle: {
    fontSize: 11,
    color: Colors.textSecondary,
    marginTop: 2,
  },
  avatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: Colors.encryptPrimary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 10,
    fontWeight: '700',
    color: Colors.encryptSurface,
    letterSpacing: 0.5,
  },

  // Stats grid
  statsGrid: {
    flexDirection: 'row',
    gap: 10,
  },
  statCard: {
    flex: 1,
    backgroundColor: Colors.surface,
    borderWidth: 0.5,
    borderColor: Colors.border,
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 14,
    gap: 4,
  },
  statValue: {
    fontSize: 22,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  statLabel: {
    fontSize: 11,
    color: Colors.textSecondary,
  },

  // CTA button
  ctaButton: {
    backgroundColor: Colors.encryptPrimary,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 14,
    gap: 12,
  },
  ctaIconBox: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: Colors.encryptDark,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctaIcon: {
    fontSize: 18,
  },
  ctaTextBox: {
    flex: 1,
    gap: 2,
  },
  ctaLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: Colors.encryptSurface,
  },
  ctaSubtitle: {
    fontSize: 11,
    color: Colors.encryptLight,
  },
  ctaArrow: {
    fontSize: 24,
    color: Colors.encryptLight,
    lineHeight: 28,
  },

  // Section title
  sectionTitle: {
    fontSize: 9,
    fontWeight: '600',
    color: Colors.textMuted,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    marginTop: 6,
    marginBottom: 2,
  },

  // File rows
  fileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 12,
  },
  fileIconBox: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: Colors.surface,
    borderWidth: 0.5,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fileIconText: {
    fontSize: 18,
  },
  fileInfo: {
    flex: 1,
    gap: 3,
  },
  fileName: {
    fontSize: 13,
    fontWeight: '500',
    color: Colors.textPrimary,
  },
  fileMeta: {
    fontSize: 11,
    color: Colors.textSecondary,
  },
  separator: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: Colors.border,
    marginLeft: 66,
    marginRight: 16,
  },

  // Empty state
  emptyBox: {
    alignItems: 'center',
    paddingTop: 48,
    paddingHorizontal: 32,
    gap: 8,
  },
  emptyIcon: {
    fontSize: 40,
    marginBottom: 4,
  },
  emptyText: {
    fontSize: 14,
    fontWeight: '500',
    color: Colors.textSecondary,
  },
  emptyHint: {
    fontSize: 12,
    color: Colors.textMuted,
    textAlign: 'center',
  },
});

export default HomeScreen;
