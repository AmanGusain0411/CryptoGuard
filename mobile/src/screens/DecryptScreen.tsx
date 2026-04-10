import React, { useCallback, useRef } from 'react';

import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ListRenderItemInfo,
  StatusBar,
  SafeAreaView,
  Alert,
} from 'react-native';

const IS_WEB = typeof document !== 'undefined';
import * as DocumentPicker from 'expo-document-picker';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useNavigation } from '@react-navigation/native';
import { Colors } from '../theme/colors';
import { useAppStore, FileHistoryEntry } from '../store/useAppStore';
import FileTile from '../components/FileTile';
import { RootStackParamList } from '../../App';

// ── Navigation type ────────────────────────────────────────────────────────────

type DecryptNavProp = NativeStackNavigationProp<RootStackParamList, 'Decrypt'>;

// ── Main Screen ────────────────────────────────────────────────────────────────

const DecryptScreen: React.FC = () => {
  const navigation = useNavigation<DecryptNavProp>();
  const filesHistory = useAppStore((s) => s.filesHistory);

  // Tracks the file chosen from the file browser (used for potential UI display)
  const selectedBrowserFileRef = useRef<string | null>(null);


  // ── Decrypt from vault ────────────────────────────────────────────────────

  const handleDecryptVaultItem = useCallback(
    (item: FileHistoryEntry) => {
      let encFileUri = item.outputPath;

      if (IS_WEB && item.encFileB64) {
        try {
          const byteChars = atob(item.encFileB64);
          const byteArr   = new Uint8Array(byteChars.length);
          for (let i = 0; i < byteChars.length; i++) {
            byteArr[i] = byteChars.charCodeAt(i);
          }
          const blob = new Blob([byteArr], { type: 'application/octet-stream' });
          encFileUri = URL.createObjectURL(blob);
        } catch { /* keep original path if decode fails */ }
      } else if (IS_WEB && !item.encFileB64) {
        Alert.alert(
          'Use Browse instead',
          'Tap “Browse files app” and select the downloaded .enc file.',
        );
        return;
      }

      navigation.navigate('Auth', {
        encFileUri,
        encFileName: item.fileName,
        originalAlgorithm: item.algorithm,
      });
    },
    [navigation],
  );

  // ── Browse & pick a .enc file ─────────────────────────────────────────────

  const handleBrowseFiles = useCallback(async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: '*/*',
        copyToCacheDirectory: true,
      });

      if (result.canceled) return;

      const asset = result.assets[0];
      if (!asset) return;

      selectedBrowserFileRef.current = asset.name;

      const navToAuth = () =>
        navigation.navigate('Auth', {
          encFileUri: asset.uri,
          encFileName: asset.name,
          originalAlgorithm: 'Unknown',
        });

      if (IS_WEB) {
        navToAuth(); // Alert.alert is a no-op on web; navigate directly
      } else {
        Alert.alert(
          'File selected',
          `Proceed to decrypt "${asset.name}"?`,
          [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Decrypt', onPress: navToAuth },
          ],
        );
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not open file picker';
      if (!IS_WEB) Alert.alert('Error', message);
      else console.error('[DecryptScreen]', message);
    }
  }, [navigation]);

  // ── Render ────────────────────────────────────────────────────────────────

  const renderItem = ({ item }: ListRenderItemInfo<FileHistoryEntry>) => (
    <FileTile
      item={item}
      showDecryptButton
      onDecryptPress={handleDecryptVaultItem}
    />
  );

  const keyExtractor = (item: FileHistoryEntry): string => item.id;

  const ListHeader = (
    <View style={styles.listHeader}>
      {/* Top bar */}
      <View style={styles.topBar}>
        <Text style={styles.topBarTitle}>Decrypt</Text>
      </View>

      {/* Browse button */}
      <TouchableOpacity
        style={styles.browseButton}
        activeOpacity={0.85}
        onPress={handleBrowseFiles}
        accessibilityLabel="Browse files app"
        accessibilityRole="button"
      >
        <View style={styles.browseIconBox}>
          <Text style={styles.browseIcon}>📂</Text>
        </View>
        <View style={styles.browseTextBox}>
          <Text style={styles.browseLabel}>Browse files app</Text>
          <Text style={styles.browseSubtitle}>Open a .enc file from any folder</Text>
        </View>
        <Text style={styles.browseArrow}>›</Text>
      </TouchableOpacity>

      {/* Vault section title */}
      <Text style={styles.sectionTitle}>Encrypted vault</Text>
    </View>
  );

  const ListEmpty = (
    <View style={styles.emptyBox}>
      <Text style={styles.emptyIcon}>🔐</Text>
      <Text style={styles.emptyText}>Vault is empty</Text>
      <Text style={styles.emptyHint}>
        Files you encrypt appear here.{'\n'}Or tap "Browse files app" to open any .enc file.
      </Text>
    </View>
  );

  const ItemSeparator = () => <View style={styles.separator} />;

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="light-content" backgroundColor={Colors.background} />
      <FlatList<FileHistoryEntry>
        data={filesHistory}
        renderItem={renderItem}
        keyExtractor={keyExtractor}
        ListHeaderComponent={ListHeader}
        ListEmptyComponent={ListEmpty}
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
    gap: 14,
    paddingBottom: 8,
  },

  // Top bar
  topBar: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 4,
  },
  topBarTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: Colors.textPrimary,
  },

  // Browse button
  browseButton: {
    marginHorizontal: 16,
    backgroundColor: Colors.decryptPrimary,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 14,
    gap: 12,
  },
  browseIconBox: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: Colors.decryptDark,
    alignItems: 'center',
    justifyContent: 'center',
  },
  browseIcon: {
    fontSize: 18,
  },
  browseTextBox: {
    flex: 1,
    gap: 2,
  },
  browseLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: Colors.white,
  },
  browseSubtitle: {
    fontSize: 11,
    color: Colors.decryptLight,
  },
  browseArrow: {
    fontSize: 24,
    color: Colors.decryptLight,
    lineHeight: 28,
  },

  // Section title
  sectionTitle: {
    fontSize: 9,
    fontWeight: '600',
    color: Colors.textMuted,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    paddingHorizontal: 16,
    marginBottom: 2,
  },

  // List separator / item wrapper
  separator: {
    height: 10,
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
    lineHeight: 18,
  },
});

export default DecryptScreen;
