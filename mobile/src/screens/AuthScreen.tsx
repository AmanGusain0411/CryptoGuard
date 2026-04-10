import React, { useState, useCallback, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  StatusBar,
  SafeAreaView,
} from 'react-native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Colors } from '../theme/colors';
import { authenticateUser, isBiometricAvailable } from '../services/biometric';
import { loadPrivateKey } from '../services/secureStore';
import { decryptFile } from '../services/api';
import PinPad from '../components/PinPad';
import { RootStackParamList } from '../../App';

// ── Types ──────────────────────────────────────────────────────────────────────

type AuthScreenProps = NativeStackScreenProps<RootStackParamList, 'Auth'>;
type AuthNavProp = NativeStackNavigationProp<RootStackParamList, 'Auth'>;

// ── Dummy PIN (in a real app, compare hash stored in SecureStore) ──────────────

const CORRECT_PIN_HASH_PLACEHOLDER = '123456'; // Replace with SecureStore hash check

// ── Main Screen ────────────────────────────────────────────────────────────────

const AuthScreen: React.FC<AuthScreenProps> = ({ route }) => {
  const navigation = useNavigation<AuthNavProp>();
  const { encFileUri, encFileName, originalAlgorithm } = route.params;

  const [pinDigits, setPinDigits] = useState<string[]>([]);
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  // ── Check biometric on mount ──────────────────────────────────────────────

  useEffect(() => {
    isBiometricAvailable().then(setBiometricAvailable).catch(() => setBiometricAvailable(false));
  }, []);

  // ── Show error (works on both web and native) ────────────────────────────

  const showError = useCallback((title: string, message: string) => {
    setErrorMessage(`${title}: ${message}`);
    setPinDigits([]);
    setTimeout(() => setErrorMessage(''), 5000);
  }, []);

  // ── Core decrypt flow (called after auth succeeds) ────────────────────────

  const proceedToDecrypt = useCallback(async () => {
    setIsDecrypting(true);
    setErrorMessage('');
    setStatusMessage('Loading RSA key from secure enclave…');

    try {
      const keyResult = await loadPrivateKey();
      if (!keyResult.data) {
        throw new Error(
          keyResult.error ?? 'RSA private key not found. Please generate a key pair in Settings first.',
        );
      }

      // Validate it looks like a real PEM key
      if (!keyResult.data.trim().startsWith('-----BEGIN')) {
        throw new Error('Stored private key is invalid. Please regenerate keys in Settings.');
      }

      setStatusMessage('Decrypting file…');
      const decResult = await decryptFile(encFileUri, encFileName, keyResult.data);

      navigation.replace('DecryptResult', {
        algorithm:        decResult.metadata?.algorithm   ?? 'Unknown',
        integrityOk:      decResult.metadata?.integrity_ok ?? false,
        timeTakenMs:      Math.round(decResult.metadata?.time_ms ?? 0),
        restoredSize:     decResult.file_b64
          ? Math.ceil((decResult.file_b64.length * 3) / 4)
          : 0,
        originalFileName: encFileName.replace(/\.enc$/, ''),
        encFileName,
        fileb64:          decResult.file_b64,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Decryption failed';
      // eslint-disable-next-line no-console
      console.error('[AuthScreen] proceedToDecrypt error:', err);
      setStatusMessage('');
      showError('Decryption failed', message);
    } finally {
      setIsDecrypting(false);
    }
  }, [encFileUri, encFileName, navigation, showError]);

  // ── Biometric authentication ───────────────────────────────────────────────

  const handleBiometric = useCallback(async () => {
    if (isAuthenticating || isDecrypting) return;
    setIsAuthenticating(true);
    setErrorMessage('');
    setStatusMessage('Waiting for biometric…');

    const result = await authenticateUser('Touch ID to unlock RSA key');
    setIsAuthenticating(false);

    if (result.success) {
      await proceedToDecrypt();
    } else {
      setStatusMessage('');
      showError('Authentication failed', result.error ?? 'Please try again or use PIN.');
    }
  }, [isAuthenticating, isDecrypting, proceedToDecrypt, showError]);

  // ── Auto-trigger biometric on mount ──────────────────────────────────────

  useEffect(() => {
    if (biometricAvailable) {
      // Small delay so the screen is visible before the system dialog appears
      const timer = setTimeout(() => { handleBiometric(); }, 400);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [biometricAvailable]); // intentionally excludes handleBiometric to avoid retriggering

  // ── PIN logic ─────────────────────────────────────────────────────────────

  const isBusy = isAuthenticating || isDecrypting;

  const handleDigit = useCallback((digit: string) => {
    if (isBusy) return;
    setPinDigits((prev) => {
      const next = [...prev, digit];
      if (next.length === 6) {
        // Verify PIN (compare against stored hash in real implementation)
        const enteredPin = next.join('');
        if (enteredPin === CORRECT_PIN_HASH_PLACEHOLDER) {
          // Proceed async — can't call async directly in setState callback
          setTimeout(() => { proceedToDecrypt(); }, 0);
        } else {
          setTimeout(() => {
            showError('Incorrect PIN', 'Please try again.');
          }, 100);
        }
      }
      return next.length <= 6 ? next : prev;
    });
  }, [proceedToDecrypt, showError, isBusy]);

  const handleDelete = useCallback(() => {
    setPinDigits((prev) => prev.slice(0, -1));
  }, []);

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="light-content" backgroundColor={Colors.background} />

      {/* Top bar */}
      <View style={styles.topBar}>
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          accessibilityLabel="Go back"
          accessibilityRole="button"
          disabled={isBusy}
        >
          <Text style={styles.backArrow}>‹</Text>
        </TouchableOpacity>
        <Text style={styles.topBarTitle}>Authenticate</Text>
        <View style={styles.topBarSpacer} />
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Selected file card */}
        <View style={styles.fileCard}>
          <View style={styles.fileIconBox}>
            <Text style={styles.fileIcon}>🔒</Text>
          </View>
          <View style={styles.fileInfo}>
            <Text style={styles.fileName} numberOfLines={1}>
              {encFileName}
            </Text>
            <Text style={styles.fileAlgo}>{originalAlgorithm}</Text>
          </View>
        </View>

        {/* Biometric ring */}
        <TouchableOpacity
          style={[styles.biometricRing, biometricAvailable && styles.biometricRingActive]}
          activeOpacity={biometricAvailable ? 0.75 : 1}
          onPress={biometricAvailable ? handleBiometric : undefined}
          disabled={isBusy || !biometricAvailable}
          accessibilityLabel="Touch ID to unlock key"
          accessibilityRole="button"
        >
          {isBusy ? (
            <ActivityIndicator color={Colors.decryptPrimary} size="large" />
          ) : (
            <Text style={styles.biometricIcon}>
              {biometricAvailable ? '👆' : '🔑'}
            </Text>
          )}
        </TouchableOpacity>

        {/* Label */}
        <Text style={styles.biometricLabel}>
          {biometricAvailable
            ? 'Touch ID to unlock key'
            : 'Enter PIN to decrypt'}
        </Text>

        {/* Status message */}
        {statusMessage !== '' && (
          <Text style={styles.statusMsg}>{statusMessage}</Text>
        )}

        {/* Error banner — visible on both web and native */}
        {errorMessage !== '' && (
          <View style={styles.errorBanner}>
            <Text style={styles.errorBannerText}>⚠ {errorMessage}</Text>
          </View>
        )}

        {/* RSA key notice */}
        <Text style={styles.rsaNotice}>🛡 RSA private key loaded from secure enclave</Text>

        {/* PIN pad — always shown as fallback */}
        <View style={styles.pinPadWrapper}>
          <PinPad
            digits={pinDigits}
            onDigit={handleDigit}
            onDelete={handleDelete}
          />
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
    gap: 24,
    alignItems: 'center',
  },

  // File card
  fileCard: {
    width: '100%',
    backgroundColor: Colors.surface,
    borderRadius: 12,
    borderWidth: 0.5,
    borderColor: Colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    gap: 12,
  },
  fileIconBox: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: Colors.surfaceDeep,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fileIcon: {
    fontSize: 20,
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
  fileAlgo: {
    fontSize: 11,
    color: Colors.textSecondary,
  },

  // Biometric ring
  biometricRing: {
    width: 100,
    height: 100,
    borderRadius: 50,
    borderWidth: 2,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  biometricRingActive: {
    borderColor: Colors.decryptPrimary,
    backgroundColor: Colors.surfaceDeep,
  },
  biometricIcon: {
    fontSize: 40,
  },
  biometricLabel: {
    fontSize: 13,
    color: Colors.textSecondary,
    textAlign: 'center',
    marginTop: -8,
  },

  // Status
  statusMsg: {
    fontSize: 12,
    color: Colors.decryptLight,
    textAlign: 'center',
  },

  // Error banner
  errorBanner: {
    width: '100%',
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
    lineHeight: 18,
  },

  // RSA notice
  rsaNotice: {
    fontSize: 11,
    color: Colors.textMuted,
    textAlign: 'center',
    paddingHorizontal: 16,
  },

  // PIN pad
  pinPadWrapper: {
    width: '100%',
    paddingHorizontal: 8,
    marginTop: 4,
  },
});

export default AuthScreen;
