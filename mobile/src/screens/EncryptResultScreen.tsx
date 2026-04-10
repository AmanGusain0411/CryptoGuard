import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Share,
  StatusBar,
  SafeAreaView,
} from 'react-native';
import { NativeStackNavigationProp, NativeStackScreenProps } from '@react-navigation/native-stack';
import { useNavigation } from '@react-navigation/native';
import { Colors, SensitivityLevel, getSensitivityColors } from '../theme/colors';
import { useAppStore } from '../store/useAppStore';
import { RootStackParamList } from '../../App';

// ── Route params type ─────────────────────────────────────────────────────────

type EncryptResultScreenProps = NativeStackScreenProps<RootStackParamList, 'EncryptResult'>;

// ── Navigation type ────────────────────────────────────────────────────────────

type EncryptResultNavProp = NativeStackNavigationProp<RootStackParamList, 'EncryptResult'>;

// ── Helper ─────────────────────────────────────────────────────────────────────

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// ── Sub-components ─────────────────────────────────────────────────────────────

interface DetailRowProps {
  label: string;
  value: string;
  valueColor: string;
}

const DetailRow: React.FC<DetailRowProps> = ({ label, value, valueColor }) => (
  <View style={styles.detailRow}>
    <Text style={styles.detailLabel}>{label}</Text>
    <Text style={[styles.detailValue, { color: valueColor }]}>{value}</Text>
  </View>
);

interface PerfCardProps {
  label: string;
  value: string;
}

const PerfCard: React.FC<PerfCardProps> = ({ label, value }) => (
  <View style={styles.perfCard}>
    <Text style={styles.perfValue}>{value}</Text>
    <Text style={styles.perfLabel}>{label}</Text>
  </View>
);

// ── Main Screen ────────────────────────────────────────────────────────────────

const EncryptResultScreen: React.FC<EncryptResultScreenProps> = ({ route }) => {
  const navigation = useNavigation<EncryptResultNavProp>();
  const addFileEntry = useAppStore((s) => s.addFileEntry);
  const [vaultMessage, setVaultMessage] = useState('');

  const {
    algorithm,
    keyExchange,
    sensitivity,
    integrity,
    outputSize,
    outputFilename,
    timeTakenMs,
    keyBits,
    originalFileName,
    encFileB64,
  } = route.params;

  const sc = getSensitivityColors(sensitivity);

  // ── Sensitivity display value ───────────────────────────────────────────

  const sensitivityDisplay: Record<SensitivityLevel, string> = {
    HIGH: 'High',
    MEDIUM: 'Medium',
    LOW: 'Low',
  };

  // ── Share file ──────────────────────────────────────────────────────────

  const handleShare = useCallback(async () => {
    try {
      await Share.share({
        title: outputFilename,
        message: `Encrypted file: ${outputFilename}`,
        // In a real app, url would be the file URI from expo-file-system
      });
    } catch (err) {
      // Share is native-only; on web the encrypted file is already downloaded automatically
      console.warn('[EncryptResultScreen] Share not supported on this platform:', err);
    }
  }, [outputFilename]);

  // ── Save to vault ───────────────────────────────────────────────────────

  const handleSaveToVault = useCallback(() => {
    addFileEntry({
      id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      fileName: outputFilename,
      fileSize: outputSize,
      algorithm,
      sensitivity,
      encryptedAt: Date.now(),
      outputPath: outputFilename,
      encFileB64,   // store base64 bundle so vault items can be decrypted on web
    });

    // On web, Alert.alert is a no-op — use an on-screen banner instead
    setVaultMessage(`✓ "${outputFilename}" saved to vault`);
    setTimeout(() => setVaultMessage(''), 4000);
  }, [addFileEntry, algorithm, encFileB64, outputFilename, outputSize, sensitivity]);

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="light-content" backgroundColor={Colors.background} />

      {/* ── Top bar ──────────────────────────────────────────────────────── */}
      <View style={styles.topBar}>
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          accessibilityLabel="Go back"
          accessibilityRole="button"
        >
          <Text style={styles.backArrow}>‹</Text>
        </TouchableOpacity>
        <Text style={styles.topBarTitle}>Encryption Complete</Text>
        <View style={styles.topBarSpacer} />
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* ── Success ring ─────────────────────────────────────────────────── */}
        <View style={styles.centeredHeader}>
          <View style={styles.successRing}>
            <Text style={styles.checkmark}>✓</Text>
          </View>
          <Text style={styles.securedTitle}>File secured</Text>
          <Text style={styles.outputFilename} numberOfLines={1}>
            {outputFilename}
          </Text>
        </View>

        {/* ── Details card ─────────────────────────────────────────────────── */}
        <View style={styles.detailsCard}>
          <DetailRow
            label="Algorithm"
            value={algorithm}
            valueColor={Colors.encryptLight}
          />
          <View style={styles.detailDivider} />
          <DetailRow
            label="Key exchange"
            value={keyExchange}
            valueColor={Colors.encryptLight}
          />
          <View style={styles.detailDivider} />
          <DetailRow
            label="Sensitivity"
            value={sensitivityDisplay[sensitivity]}
            valueColor={sc.text}
          />
          <View style={styles.detailDivider} />
          <DetailRow
            label="Integrity"
            value={integrity}
            valueColor={integrity === 'Passed' ? Colors.success : Colors.error}
          />
          <View style={styles.detailDivider} />
          <DetailRow
            label="Output size"
            value={formatFileSize(outputSize)}
            valueColor={Colors.textPrimary}
          />
        </View>

        {/* ── Performance grid ─────────────────────────────────────────────── */}
        <View style={styles.perfGrid}>
          <PerfCard
            label="Time taken"
            value={`${timeTakenMs} ms`}
          />
          <PerfCard
            label="Key bits"
            value={`${keyBits}`}
          />
          <PerfCard
            label="Secure"
            value="100%"
          />
        </View>

        {/* ── Vault save banner ─────────────────────────────────────────── */}
        {vaultMessage !== '' && (
          <View style={styles.vaultBanner}>
            <Text style={styles.vaultBannerText}>{vaultMessage}</Text>
          </View>
        )}

        {/* ── Action buttons ──────────────────────────────────────────────── */}
        <View style={styles.actionRow}>
          <TouchableOpacity
            style={styles.shareButton}
            activeOpacity={0.85}
            onPress={handleShare}
            accessibilityLabel="Share encrypted file"
            accessibilityRole="button"
          >
            <Text style={styles.shareButtonText}>Share file</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.vaultButton}
            activeOpacity={0.85}
            onPress={handleSaveToVault}
            accessibilityLabel="Save to vault"
            accessibilityRole="button"
          >
            <Text style={styles.vaultButtonText}>Save to vault</Text>
          </TouchableOpacity>
        </View>

        {/* ── Source file reference ────────────────────────────────────────── */}
        <Text style={styles.sourceRef} numberOfLines={1}>
          Original: {originalFileName}
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
};

// ── Styles ─────────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Colors.background,
  },

  // Top bar
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
  },
  backArrow: {
    fontSize: 28,
    color: Colors.encryptPrimary,
    lineHeight: 32,
  },
  topBarTitle: {
    flex: 1,
    textAlign: 'center',
    fontSize: 15,
    fontWeight: '600',
    color: Colors.textPrimary,
  },
  topBarSpacer: {
    width: 24,
  },

  scrollContent: {
    padding: 16,
    gap: 16,
    alignItems: 'stretch',
  },

  // Centered header
  centeredHeader: {
    alignItems: 'center',
    gap: 8,
    paddingTop: 12,
    paddingBottom: 4,
  },
  successRing: {
    width: 70,
    height: 70,
    borderRadius: 35,
    borderWidth: 3,
    borderColor: Colors.encryptPrimary,
    backgroundColor: Colors.surfaceDeep,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  checkmark: {
    fontSize: 28,
    color: Colors.encryptPrimary,
    fontWeight: '700',
    lineHeight: 32,
  },
  securedTitle: {
    fontSize: 14,
    fontWeight: '500',
    color: Colors.textPrimary,
    letterSpacing: 0.2,
  },
  outputFilename: {
    fontSize: 8,
    color: Colors.textDim,
    maxWidth: '80%',
    textAlign: 'center',
  },

  // Details card
  detailsCard: {
    backgroundColor: Colors.surface,
    borderRadius: 14,
    borderWidth: 0.5,
    borderColor: Colors.border,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 11,
  },
  detailLabel: {
    fontSize: 12,
    color: Colors.textSecondary,
  },
  detailValue: {
    fontSize: 12,
    fontWeight: '600',
  },
  detailDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: Colors.border,
  },

  // Performance grid
  perfGrid: {
    flexDirection: 'row',
    gap: 10,
  },
  perfCard: {
    flex: 1,
    backgroundColor: Colors.surface,
    borderRadius: 12,
    borderWidth: 0.5,
    borderColor: Colors.border,
    paddingVertical: 14,
    paddingHorizontal: 10,
    alignItems: 'center',
    gap: 4,
  },
  perfValue: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  perfLabel: {
    fontSize: 10,
    color: Colors.textSecondary,
    textAlign: 'center',
  },

  // Vault save banner
  vaultBanner: {
    backgroundColor: '#0d2e1e',
    borderWidth: 1,
    borderColor: '#1a7a4a',
    borderRadius: 8,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  vaultBannerText: {
    color: '#34d87e',
    fontSize: 12,
    textAlign: 'center',
  },

  // Action buttons
  actionRow: {
    flexDirection: 'row',
    gap: 10,
  },
  shareButton: {
    flex: 1,
    backgroundColor: Colors.encryptPrimary,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
  },
  shareButtonText: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.encryptSurface,
  },
  vaultButton: {
    flex: 1,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.encryptDark,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
  },
  vaultButtonText: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.encryptLight,
  },

  // Source reference
  sourceRef: {
    fontSize: 10,
    color: Colors.textDim,
    textAlign: 'center',
    paddingBottom: 8,
  },
});

export default EncryptResultScreen;
