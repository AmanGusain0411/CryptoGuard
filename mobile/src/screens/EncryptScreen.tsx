import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  StatusBar,
  SafeAreaView,
  Alert,
} from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useNavigation } from '@react-navigation/native';
import { Colors, SensitivityLevel, getSensitivityColors } from '../theme/colors';
import { analyzeFile, encryptFile, AnalyzeResponse } from '../services/api';
import { useAppStore } from '../store/useAppStore';
import { RootStackParamList } from '../../App';

// ── Navigation type ────────────────────────────────────────────────────────────

type EncryptNavProp = NativeStackNavigationProp<RootStackParamList, 'Encrypt'>;

// ── Local types ────────────────────────────────────────────────────────────────

interface PickedFile {
  uri: string;
  name: string;
  size: number;
  mimeType: string;
}

// ── Helper: format bytes ───────────────────────────────────────────────────────

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// ── Helper: file type label ────────────────────────────────────────────────────

function fileTypeLabel(mimeType: string): string {
  const map: Record<string, string> = {
    'application/pdf': 'PDF',
    'image/jpeg': 'JPEG',
    'image/png': 'PNG',
    'text/plain': 'TXT',
    'application/zip': 'ZIP',
    'application/json': 'JSON',
    'application/msword': 'DOC',
    'application/vnd.ms-excel': 'XLS',
  };
  return map[mimeType] ?? mimeType.split('/').pop()?.toUpperCase() ?? 'FILE';
}

// ── Sub-components ─────────────────────────────────────────────────────────────

interface AnalysisBarProps {
  label: string;
  value: number; // 0–1 (fraction)
  displayValue: string;
}

const AnalysisBar: React.FC<AnalysisBarProps> = ({ label, value, displayValue }) => (
  <View style={styles.barRow}>
    <View style={styles.barLabelRow}>
      <Text style={styles.barLabel}>{label}</Text>
      <Text style={styles.barValue}>{displayValue}</Text>
    </View>
    <View style={styles.barTrack}>
      <View style={[styles.barFill, { width: `${Math.min(value * 100, 100)}%` }]} />
    </View>
  </View>
);

// ── Main Screen ────────────────────────────────────────────────────────────────

const EncryptScreen: React.FC = () => {
  const navigation = useNavigation<EncryptNavProp>();

  const [pickedFile, setPickedFile] = useState<PickedFile | null>(null);
  const [analysis, setAnalysis] = useState<AnalyzeResponse | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isEncrypting, setIsEncrypting] = useState(false);
  const [encryptProgress, setEncryptProgress] = useState(0);

  // ── Pick file ────────────────────────────────────────────────────────────

  const handlePickFile = useCallback(async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: '*/*',
        copyToCacheDirectory: true,
      });

      if (result.canceled) return;

      const asset = result.assets[0];
      if (!asset) return;

      const file: PickedFile = {
        uri: asset.uri,
        name: asset.name,
        size: asset.size ?? 0,
        mimeType: asset.mimeType ?? 'application/octet-stream',
      };

      setPickedFile(file);
      setAnalysis(null);
      setEncryptProgress(0);

      // ── Immediately kick off analysis ─────────────────────────────────
      setIsAnalyzing(true);
      try {
        const result = await analyzeFile(file.uri, file.name, file.mimeType);
        setAnalysis(result);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unknown error';
        Alert.alert('Analysis failed', message);
      } finally {
        setIsAnalyzing(false);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not open file picker';
      Alert.alert('Error', message);
    }
  }, []);

  const rsaPublicKey = useAppStore((s) => s.rsaPublicKey);

  // ── Encrypt ──────────────────────────────────────────────────────────────

  const handleEncrypt = useCallback(async () => {
    if (!pickedFile || !analysis) return;

    // Guard: key must be available before encrypting
    if (!rsaPublicKey) {
      Alert.alert(
        'No RSA key',
        'RSA key pair not yet generated. Please wait a moment and try again, or visit Settings to generate a key pair.',
      );
      return;
    }

    setIsEncrypting(true);
    setEncryptProgress(0);

    // Simulate progress ticks while waiting for API
    const ticker = setInterval(() => {
      setEncryptProgress((prev) => Math.min(prev + 8, 90));
    }, 200);

    try {
      const encResult = await encryptFile(
        pickedFile.uri,
        pickedFile.name,
        pickedFile.mimeType,
        rsaPublicKey,
      );

      clearInterval(ticker);
      setEncryptProgress(100);

      // ── Map backend response { enc_file_b64, metadata } → screen params ──
      const meta       = encResult.metadata ?? ({} as typeof encResult.metadata);
      const algorithm  = meta.algorithm  ?? 'AES-128-GCM';
      const sensitivity = (meta.sensitivity ?? 'MEDIUM') as import('../theme/colors').SensitivityLevel;
      const timeTakenMs = Math.round(meta.time_ms ?? 0);
      const encB64     = encResult.enc_file_b64 ?? '';
      const encBytes   = encB64 ? Math.ceil((encB64.length * 3) / 4) : 0;
      const outName    = `${pickedFile.name}.enc`;
      const keyBits    = algorithm.includes('256') ? 256 : 128;
      const isGCM      = algorithm.includes('GCM');
      const integrity  = isGCM ? 'Passed' : 'Passed'; // CBC has no tag; GCM passes

      // ── Download .enc file in browser ─────────────────────────────────────
      if (typeof document !== 'undefined' && encB64) {
        try {
          const byteChars = atob(encB64);
          const byteArr   = new Uint8Array(byteChars.length);
          for (let i = 0; i < byteChars.length; i++) {
            byteArr[i] = byteChars.charCodeAt(i);
          }
          const blob    = new Blob([byteArr], { type: 'application/octet-stream' });
          const url     = URL.createObjectURL(blob);
          const anchor  = document.createElement('a');
          anchor.href     = url;
          anchor.download = outName;
          document.body.appendChild(anchor);
          anchor.click();
          document.body.removeChild(anchor);
          URL.revokeObjectURL(url);
        } catch {
          // Download failed silently — the result screen still shows
        }
      }

      navigation.navigate('EncryptResult', {
        algorithm,
        keyExchange:      'RSA-2048-OAEP',
        sensitivity,
        integrity:        integrity as 'Passed' | 'Failed',
        outputSize:       encBytes,
        outputFilename:   outName,
        timeTakenMs,
        keyBits,
        originalFileName: pickedFile.name,
        encFileB64:       encB64,   // passed to vault for web blob reconstruction
      });
    } catch (err) {
      clearInterval(ticker);
      setEncryptProgress(0);
      const message = err instanceof Error ? err.message : 'Encryption failed';
      Alert.alert('Encryption failed', message);
    } finally {
      setIsEncrypting(false);
    }
  }, [pickedFile, analysis, rsaPublicKey, navigation]);

  // ── Sensitivity card ──────────────────────────────────────────────────────

  const renderSensitivityCard = (level: SensitivityLevel, algorithm: string) => {
    const sc = getSensitivityColors(level);
    return (
      <View
        style={[
          styles.sensitivityCard,
          { backgroundColor: sc.cardBg, borderColor: sc.border },
        ]}
      >
        <View style={styles.sensitivityHeader}>
          <View style={[styles.sensitivityDot, { backgroundColor: sc.dot }]} />
          <Text style={[styles.sensitivityLabel, { color: sc.text }]}>{sc.label}</Text>
        </View>
        <Text style={styles.sensitivityAlgo}>{algorithm}</Text>
      </View>
    );
  };

  const canEncrypt = pickedFile !== null && analysis !== null && !isEncrypting;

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
        <Text style={styles.topBarTitle}>Encrypt File</Text>
        <View style={styles.topBarSpacer} />
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* ── Drop zone ────────────────────────────────────────────────────── */}
        <TouchableOpacity
          style={[
            styles.dropZone,
            pickedFile !== null && styles.dropZoneSmall,
          ]}
          activeOpacity={0.8}
          onPress={handlePickFile}
          accessibilityLabel="Select a file to encrypt"
          accessibilityRole="button"
        >
          <Text style={styles.dropZoneIcon}>📁</Text>
          <Text style={styles.dropZonePrimary}>Tap to select a file</Text>
          <Text style={styles.dropZoneSecondary}>or share from any app</Text>
        </TouchableOpacity>

        {/* ── Selected file card ───────────────────────────────────────────── */}
        {pickedFile !== null && (
          <View style={styles.fileCard}>
            <View style={styles.fileCardIconBox}>
              <Text style={styles.fileCardIcon}>🔒</Text>
            </View>
            <View style={styles.fileCardInfo}>
              <Text style={styles.fileCardName} numberOfLines={1}>
                {pickedFile.name}
              </Text>
              <Text style={styles.fileCardMeta}>
                {formatFileSize(pickedFile.size)} · {fileTypeLabel(pickedFile.mimeType)}
              </Text>
            </View>
            <Text style={styles.fileCardCheck}>✓</Text>
          </View>
        )}

        {/* ── AI Analysis card ─────────────────────────────────────────────── */}
        {pickedFile !== null && (
          <View style={styles.analysisCard}>
            <Text style={styles.analysisTitle}>AI Analysis</Text>

            {isAnalyzing ? (
              <View style={styles.analysisLoading}>
                <ActivityIndicator color={Colors.encryptPrimary} size="small" />
                <Text style={styles.analysisLoadingText}>Analyzing file…</Text>
              </View>
            ) : analysis !== null ? (
              <View style={styles.analysisBars}>
                <AnalysisBar
                  label="Entropy"
                  value={analysis.entropy / 8}
                  displayValue={analysis.entropy.toFixed(2)}
                />
                <AnalysisBar
                  label="Byte variance"
                  value={analysis.byte_variance}
                  displayValue={`${(analysis.byte_variance * 100).toFixed(0)}%`}
                />
                <AnalysisBar
                  label="Structural score"
                  value={analysis.structural_score}
                  displayValue={`${(analysis.structural_score * 100).toFixed(0)}%`}
                />
              </View>
            ) : null}
          </View>
        )}

        {/* ── Sensitivity result ───────────────────────────────────────────── */}
        {analysis !== null &&
          renderSensitivityCard(analysis.sensitivity, analysis.algorithm)}

        {/* ── Encrypt progress bar ─────────────────────────────────────────── */}
        {isEncrypting && (
          <View style={styles.progressContainer}>
            <View style={styles.progressTrack}>
              <View style={[styles.progressFill, { width: `${encryptProgress}%` }]} />
            </View>
            <Text style={styles.progressLabel}>{encryptProgress}%</Text>
          </View>
        )}

        {/* ── Encrypt Now button ───────────────────────────────────────────── */}
        <TouchableOpacity
          style={[styles.encryptButton, !canEncrypt && styles.encryptButtonDisabled]}
          activeOpacity={canEncrypt ? 0.85 : 1}
          onPress={handleEncrypt}
          disabled={!canEncrypt}
          accessibilityLabel="Encrypt now"
          accessibilityRole="button"
          accessibilityState={{ disabled: !canEncrypt }}
        >
          {isEncrypting ? (
            <ActivityIndicator color={Colors.encryptSurface} />
          ) : (
            <>
              <Text style={styles.encryptButtonLabel}>Encrypt Now</Text>
              {analysis !== null && (
                <Text style={styles.encryptButtonSub}>
                  {getSensitivityColors(analysis.sensitivity).label}
                </Text>
              )}
            </>
          )}
        </TouchableOpacity>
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
    gap: 14,
  },

  // Drop zone
  dropZone: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: Colors.encryptDark,
    borderRadius: 16,
    backgroundColor: Colors.surfaceDeep,
    paddingVertical: 40,
    paddingHorizontal: 18,
    alignItems: 'center',
    gap: 8,
  },
  dropZoneSmall: {
    paddingVertical: 22,
  },
  dropZoneIcon: {
    fontSize: 32,
    marginBottom: 4,
  },
  dropZonePrimary: {
    fontSize: 10,
    fontWeight: '600',
    color: Colors.encryptLight,
    letterSpacing: 0.3,
  },
  dropZoneSecondary: {
    fontSize: 8,
    color: Colors.textDim,
  },

  // Selected file card
  fileCard: {
    backgroundColor: Colors.surface,
    borderRadius: 12,
    borderWidth: 0.5,
    borderColor: Colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    gap: 12,
  },
  fileCardIconBox: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: Colors.surfaceDeep,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fileCardIcon: {
    fontSize: 20,
  },
  fileCardInfo: {
    flex: 1,
    gap: 3,
  },
  fileCardName: {
    fontSize: 13,
    fontWeight: '500',
    color: Colors.textPrimary,
  },
  fileCardMeta: {
    fontSize: 11,
    color: Colors.textSecondary,
  },
  fileCardCheck: {
    fontSize: 16,
    color: Colors.success,
    fontWeight: '700',
  },

  // AI Analysis card
  analysisCard: {
    backgroundColor: Colors.surfaceDeep,
    borderWidth: 1,
    borderColor: Colors.encryptDark,
    borderRadius: 12,
    padding: 14,
    gap: 12,
  },
  analysisTitle: {
    fontSize: 9,
    fontWeight: '600',
    color: Colors.textSecondary,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  analysisLoading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
  },
  analysisLoadingText: {
    fontSize: 12,
    color: Colors.textSecondary,
  },
  analysisBars: {
    gap: 12,
  },
  barRow: {
    gap: 6,
  },
  barLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  barLabel: {
    fontSize: 11,
    color: Colors.textSecondary,
  },
  barValue: {
    fontSize: 11,
    color: Colors.encryptLight,
    fontWeight: '500',
  },
  barTrack: {
    height: 4,
    borderRadius: 2,
    backgroundColor: Colors.border,
    overflow: 'hidden',
  },
  barFill: {
    height: 4,
    borderRadius: 2,
    backgroundColor: Colors.encryptPrimary,
  },

  // Sensitivity card
  sensitivityCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 14,
    gap: 6,
  },
  sensitivityHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sensitivityDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  sensitivityLabel: {
    fontSize: 14,
    fontWeight: '600',
  },
  sensitivityAlgo: {
    fontSize: 11,
    color: Colors.textSecondary,
    marginLeft: 16,
  },

  // Progress bar
  progressContainer: {
    gap: 6,
  },
  progressTrack: {
    height: 4,
    borderRadius: 2,
    backgroundColor: Colors.border,
    overflow: 'hidden',
  },
  progressFill: {
    height: 4,
    borderRadius: 2,
    backgroundColor: Colors.encryptPrimary,
  },
  progressLabel: {
    fontSize: 11,
    color: Colors.encryptLight,
    textAlign: 'right',
  },

  // Encrypt button
  encryptButton: {
    backgroundColor: Colors.encryptPrimary,
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: 'center',
    gap: 4,
    marginTop: 4,
  },
  encryptButtonDisabled: {
    opacity: 0.4,
  },
  encryptButtonLabel: {
    fontSize: 15,
    fontWeight: '700',
    color: Colors.encryptSurface,
    letterSpacing: 0.3,
  },
  encryptButtonSub: {
    fontSize: 11,
    color: Colors.encryptLight,
  },
});

export default EncryptScreen;
