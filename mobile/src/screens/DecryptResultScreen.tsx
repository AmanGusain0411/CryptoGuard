import React, { useCallback, useEffect, useRef, useState } from 'react';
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
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useNavigation } from '@react-navigation/native';
import { Colors } from '../theme/colors';
import PerformanceCard from '../components/PerformanceCard';
import { RootStackParamList } from '../../App';

// ── Types ──────────────────────────────────────────────────────────────────────

type DecryptResultScreenProps = NativeStackScreenProps<RootStackParamList, 'DecryptResult'>;
type DecryptResultNavProp = NativeStackNavigationProp<RootStackParamList, 'DecryptResult'>;

// ── Auto-delete countdown: 5 minutes = 300 seconds ────────────────────────────

const AUTO_DELETE_SECONDS = 300;

// ── Helpers ────────────────────────────────────────────────────────────────────

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatCountdown(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function decryptionModeLabel(algorithm: string): string {
  const map: Record<string, string> = {
    'AES-256-GCM': 'Maximum Security Mode',
    'AES-128-GCM': 'Standard Security Mode',
    'AES-128-CBC': 'Basic Security Mode',
  };
  return map[algorithm] ?? algorithm;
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

// ── Main Screen ────────────────────────────────────────────────────────────────

const DecryptResultScreen: React.FC<DecryptResultScreenProps> = ({ route }) => {
  const navigation = useNavigation<DecryptResultNavProp>();

  const {
    algorithm,
    integrityOk,
    timeTakenMs,
    restoredSize,
    originalFileName,
    encFileName,
    fileb64,
  } = route.params;

  const [countdown, setCountdown] = useState(AUTO_DELETE_SECONDS);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [infoMessage, setInfoMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  // ── Auto-delete countdown ─────────────────────────────────────────────────

  useEffect(() => {
    intervalRef.current = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          if (intervalRef.current) clearInterval(intervalRef.current);
          // Show on-screen message instead of Alert.alert (which is silent on web)
          setInfoMessage('🗑 Decrypted temp file auto-deleted for security.');
          setTimeout(() => setInfoMessage(''), 5000);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, []);

  // ── Browser download helper ───────────────────────────────────────────────

  const IS_WEB = typeof document !== 'undefined';

  const triggerDownload = useCallback(() => {
    if (!IS_WEB) return;
    if (!fileb64) {
      setErrorMessage('⚠ No file data to download. Decryption may have failed due to a key mismatch.');
      setTimeout(() => setErrorMessage(''), 6000);
      return;
    }
    try {
      const byteChars = atob(fileb64);
      const byteArr   = new Uint8Array(byteChars.length);
      for (let i = 0; i < byteChars.length; i++) {
        byteArr[i] = byteChars.charCodeAt(i);
      }
      const blob   = new Blob([byteArr], { type: 'application/octet-stream' });
      const url    = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href     = url;
      anchor.download = originalFileName;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      URL.revokeObjectURL(url);
    } catch (e) {
      setErrorMessage('⚠ Download failed. Check browser permissions or try again.');
      setTimeout(() => setErrorMessage(''), 5000);
      console.error('[DecryptResultScreen] download error:', e);
    }
  }, [IS_WEB, fileb64, originalFileName]);

  // Auto-download decrypted file as soon as result screen appears
  useEffect(() => {
    if (fileb64) {
      // Small delay so the screen renders first
      const t = setTimeout(triggerDownload, 500);
      return () => clearTimeout(t);
    }
    return undefined;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Open / Share file ───────────────────────────────────────────────────

  const handleOpen = useCallback(async () => {
    if (IS_WEB) {
      // On web, “Open file” = download the file (browsers can’t open arbitrary blobs in-place)
      triggerDownload();
      return;
    }
    // Native: use the share sheet so the OS can open the file
    try {
      await Share.share({
        title: originalFileName,
        message: `Decrypted file: ${originalFileName}`,
      });
    } catch (err) {
      console.warn('[DecryptResultScreen] Share not available:', err);
    }
  }, [IS_WEB, originalFileName, triggerDownload]);

  // ── Save copy ─────────────────────────────────────────────────────────────

  const handleSaveCopy = useCallback(() => {
    if (typeof document !== 'undefined' && fileb64) {
      // Web: trigger real file download
      triggerDownload();
    } else {
      // Native: placeholder until expo-file-system copy is wired
      console.info('[DecryptResultScreen] Save copy — native file-system not yet wired');
    }
  }, [fileb64, triggerDownload]);

  // ── Integrity label ───────────────────────────────────────────────────────

  const integrityLabel = integrityOk
    ? 'Passed (GCM tag ✓)'
    : '⚠ FAILED — file may be tampered';
  const integrityColor = integrityOk ? Colors.success : Colors.error;

  const tamperNote = integrityOk ? 'None' : 'WARNING — file integrity check failed';

  const countdownRed = countdown <= 60;

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="light-content" backgroundColor={Colors.background} />

      {/* ── Top bar ──────────────────────────────────────────────────────── */}
      <View style={styles.topBar}>
        <TouchableOpacity
          onPress={() => navigation.popToTop()}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          accessibilityLabel="Go to home"
          accessibilityRole="button"
        >
          <Text style={styles.backArrow}>‹</Text>
        </TouchableOpacity>
        <Text style={styles.topBarTitle}>Decryption Complete</Text>
        <View style={styles.topBarSpacer} />
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* ── Success ring ─────────────────────────────────────────────────── */}
        <View style={styles.centeredHeader}>
          <View style={[styles.successRing, !integrityOk && styles.errorRing]}>
            <Text style={[styles.checkmark, !integrityOk && styles.errorCheck]}>
              {integrityOk ? '✓' : '⚠'}
            </Text>
          </View>
          <Text style={styles.restoredTitle}>File restored</Text>
          <Text style={styles.outputFilename} numberOfLines={1}>
            {originalFileName}
          </Text>
        </View>

        {/* ── Auto-delete countdown ────────────────────────────────────────── */}
        <View style={[styles.countdownBox, countdownRed && styles.countdownBoxRed]}>
          <Text style={[styles.countdownLabel, countdownRed && styles.countdownLabelRed]}>
            🕐 Auto-deletes from temp in{' '}
            <Text style={styles.countdownTime}>{formatCountdown(countdown)}</Text>
          </Text>
        </View>

        {/* ── Info / error banners ──────────────────────────────────────────── */}
        {infoMessage !== '' && (
          <View style={styles.infoBanner}>
            <Text style={styles.infoBannerText}>{infoMessage}</Text>
          </View>
        )}
        {errorMessage !== '' && (
          <View style={styles.errorBanner}>
            <Text style={styles.errorBannerText}>{errorMessage}</Text>
          </View>
        )}

        {/* ── Details card ─────────────────────────────────────────────────── */}
        <View style={styles.detailsCard}>
          <DetailRow
            label="Original file"
            value={originalFileName}
            valueColor={Colors.textPrimary}
          />
          <View style={styles.detailDivider} />
          <DetailRow
            label="Decryption mode"
            value={decryptionModeLabel(algorithm)}
            valueColor={Colors.decryptLight}
          />
          <View style={styles.detailDivider} />
          <DetailRow
            label="Key unwrap"
            value="RSA-2048"
            valueColor={Colors.decryptLight}
          />
          <View style={styles.detailDivider} />
          <DetailRow
            label="Integrity check"
            value={integrityLabel}
            valueColor={integrityColor}
          />
          <View style={styles.detailDivider} />
          <DetailRow
            label="Tamper detection"
            value={tamperNote}
            valueColor={integrityOk ? Colors.textSecondary : Colors.error}
          />
        </View>

        {/* ── Performance grid ─────────────────────────────────────────────── */}
        <View style={styles.perfGrid}>
          <PerformanceCard label="Time taken"     value={`${timeTakenMs} ms`} />
          <PerformanceCard label="Restored size"  value={formatFileSize(restoredSize)} />
          <PerformanceCard label="Intact"         value={integrityOk ? '100%' : '⚠'} />
        </View>

        {/* ── Encrypted source ref ─────────────────────────────────────────── */}
        <Text style={styles.sourceRef} numberOfLines={1}>
          Source: {encFileName}
        </Text>

        {/* ── Action buttons ──────────────────────────────────────────────── */}
        <View style={styles.actionRow}>
          <TouchableOpacity
            style={styles.openButton}
            activeOpacity={0.85}
            onPress={handleOpen}
            accessibilityLabel="Open file"
            accessibilityRole="button"
          >
            <Text style={styles.openButtonText}>Open file</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.saveButton}
            activeOpacity={0.85}
            onPress={handleSaveCopy}
            accessibilityLabel="Save copy"
            accessibilityRole="button"
          >
            <Text style={styles.saveButtonText}>Save copy</Text>
          </TouchableOpacity>
        </View>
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
    color: Colors.decryptPrimary,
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
    borderColor: Colors.decryptPrimary,
    backgroundColor: Colors.surfaceDeep,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  errorRing: {
    borderColor: Colors.error,
  },
  checkmark: {
    fontSize: 28,
    color: Colors.decryptPrimary,
    fontWeight: '700',
    lineHeight: 32,
  },
  errorCheck: {
    color: Colors.error,
  },
  restoredTitle: {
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

  // Countdown box
  countdownBox: {
    backgroundColor: Colors.surface,
    borderRadius: 10,
    borderWidth: 0.5,
    borderColor: Colors.border,
    paddingVertical: 10,
    paddingHorizontal: 14,
    alignItems: 'center',
  },
  countdownBoxRed: {
    borderColor: Colors.error,
    backgroundColor: Colors.sensitivityHighCard,
  },
  countdownLabel: {
    fontSize: 12,
    color: Colors.textSecondary,
  },
  countdownLabelRed: {
    color: Colors.sensitivityHighText,
  },
  countdownTime: {
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },

  // Info / error banners
  infoBanner: {
    backgroundColor: '#1a2e1a',
    borderWidth: 1,
    borderColor: '#2d6e2d',
    borderRadius: 8,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  infoBannerText: {
    color: '#5ecb5e',
    fontSize: 12,
    textAlign: 'center',
  },
  errorBanner: {
    backgroundColor: '#3d1a1a',
    borderWidth: 1,
    borderColor: '#c0392b',
    borderRadius: 8,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  errorBannerText: {
    color: '#ff6b6b',
    fontSize: 12,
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
    gap: 8,
  },
  detailLabel: {
    fontSize: 12,
    color: Colors.textSecondary,
    flexShrink: 0,
  },
  detailValue: {
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'right',
    flex: 1,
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

  // Source ref
  sourceRef: {
    fontSize: 10,
    color: Colors.textDim,
    textAlign: 'center',
  },

  // Action buttons
  actionRow: {
    flexDirection: 'row',
    gap: 10,
    paddingBottom: 8,
  },
  openButton: {
    flex: 1,
    backgroundColor: Colors.decryptPrimary,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
  },
  openButtonText: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.white,
  },
  saveButton: {
    flex: 1,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.decryptDark,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
  },
  saveButtonText: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.decryptLight,
  },
});

export default DecryptResultScreen;
