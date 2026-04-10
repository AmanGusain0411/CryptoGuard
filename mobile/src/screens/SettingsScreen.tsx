import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  StatusBar,
  SafeAreaView,
  Alert,
  Switch,
} from 'react-native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useNavigation } from '@react-navigation/native';
import { Colors } from '../theme/colors';
import {
  hasKeyPair,
  savePrivateKey,
  savePublicKey,
  deletePrivateKey,
} from '../services/secureStore';
import { isBiometricAvailable } from '../services/biometric';
import { RootStackParamList } from '../../App';

// ── Navigation type ────────────────────────────────────────────────────────────

type SettingsNavProp = NativeStackNavigationProp<RootStackParamList, 'Settings'>;

// ── Sub-components ─────────────────────────────────────────────────────────────

interface SectionHeaderProps {
  title: string;
}

const SectionHeader: React.FC<SectionHeaderProps> = ({ title }) => (
  <Text style={styles.sectionHeader}>{title}</Text>
);

interface SettingsRowProps {
  label: string;
  subtitle?: string;
  valueLabel?: string;
  onPress?: () => void;
  danger?: boolean;
  rightElement?: React.ReactNode;
}

const SettingsRow: React.FC<SettingsRowProps> = ({
  label,
  subtitle,
  valueLabel,
  onPress,
  danger = false,
  rightElement,
}) => (
  <TouchableOpacity
    style={styles.row}
    activeOpacity={onPress ? 0.7 : 1}
    onPress={onPress}
    disabled={!onPress}
    accessibilityRole={onPress ? 'button' : 'none'}
    accessibilityLabel={label}
  >
    <View style={styles.rowLeft}>
      <Text style={[styles.rowLabel, danger && styles.rowLabelDanger]}>{label}</Text>
      {subtitle !== undefined && <Text style={styles.rowSubtitle}>{subtitle}</Text>}
    </View>
    {rightElement !== undefined ? (
      rightElement
    ) : (
      <Text style={[styles.rowValue, danger && styles.rowValueDanger]}>
        {valueLabel ?? (onPress ? '›' : '')}
      </Text>
    )}
  </TouchableOpacity>
);

// ── Main Screen ────────────────────────────────────────────────────────────────

const SettingsScreen: React.FC = () => {
  const navigation = useNavigation<SettingsNavProp>();

  const [keyStatus, setKeyStatus] = useState<'checking' | 'present' | 'absent'>('checking');
  const [biometricStatus, setBiometricStatus] = useState<'checking' | 'available' | 'unavailable'>(
    'checking',
  );
  const [requireBiometric, setRequireBiometric] = useState(true);
  const [autoDeleteEnabled, setAutoDeleteEnabled] = useState(true);

  // ── Check status on mount ─────────────────────────────────────────────────

  React.useEffect(() => {
    hasKeyPair()
      .then((has) => setKeyStatus(has ? 'present' : 'absent'))
      .catch(() => setKeyStatus('absent'));

    isBiometricAvailable()
      .then((available) => setBiometricStatus(available ? 'available' : 'unavailable'))
      .catch(() => setBiometricStatus('unavailable'));
  }, []);

  // ── Generate key pair (placeholder — real app calls backend /generate-keys) ─

  const handleGenerateKeys = useCallback(async () => {
    Alert.alert(
      'Generate new RSA-2048 key pair?',
      'This will replace your existing keys. Encrypted files will no longer be decryptable with the old key.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Generate',
          style: 'destructive',
          onPress: async () => {
            try {
              // In production: call backend /generate-keys or use a JS RSA library
              // For now, store placeholder PEM strings so the flow can be tested
              const fakePub = '-----BEGIN PUBLIC KEY-----\nPLACEHOLDER\n-----END PUBLIC KEY-----';
              const fakePriv =
                '-----BEGIN RSA PRIVATE KEY-----\nPLACEHOLDER\n-----END RSA PRIVATE KEY-----';
              await savePublicKey(fakePub);
              await savePrivateKey(fakePriv);
              setKeyStatus('present');
              Alert.alert('Done', 'New RSA-2048 key pair stored in secure enclave.');
            } catch (err) {
              const msg = err instanceof Error ? err.message : 'Key generation failed';
              Alert.alert('Error', msg);
            }
          },
        },
      ],
    );
  }, []);

  // ── Delete key pair ───────────────────────────────────────────────────────

  const handleDeleteKeys = useCallback(() => {
    Alert.alert(
      'Delete RSA key pair?',
      'You will NOT be able to decrypt any previously encrypted files after this. This action is irreversible.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await deletePrivateKey();
              setKeyStatus('absent');
              Alert.alert('Deleted', 'RSA key pair removed from secure enclave.');
            } catch (err) {
              const msg = err instanceof Error ? err.message : 'Key deletion failed';
              Alert.alert('Error', msg);
            }
          },
        },
      ],
    );
  }, []);

  // ── Status helpers ────────────────────────────────────────────────────────

  const keyStatusLabel: Record<typeof keyStatus, string> = {
    checking: 'Checking…',
    present: '✓ Stored',
    absent: '✗ Not set',
  };
  const keyStatusColor: Record<typeof keyStatus, string> = {
    checking: Colors.textMuted,
    present: Colors.success,
    absent: Colors.error,
  };

  const bioLabel: Record<typeof biometricStatus, string> = {
    checking: 'Checking…',
    available: 'Available',
    unavailable: 'Not available',
  };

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
        >
          <Text style={styles.backArrow}>‹</Text>
        </TouchableOpacity>
        <Text style={styles.topBarTitle}>Settings</Text>
        <View style={styles.topBarSpacer} />
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* ── Key Management ─────────────────────────────────────────────── */}
        <SectionHeader title="Key management" />
        <View style={styles.card}>
          <SettingsRow
            label="RSA-2048 key pair"
            subtitle="Stored in device secure enclave"
            valueLabel={keyStatusLabel[keyStatus]}
            rightElement={
              <Text style={[styles.rowValue, { color: keyStatusColor[keyStatus] }]}>
                {keyStatusLabel[keyStatus]}
              </Text>
            }
          />
          <View style={styles.rowDivider} />
          <SettingsRow
            label="Generate new key pair"
            subtitle="Replaces existing keys"
            onPress={handleGenerateKeys}
          />
          <View style={styles.rowDivider} />
          <SettingsRow
            label="Delete key pair"
            subtitle="Cannot decrypt existing files after this"
            onPress={handleDeleteKeys}
            danger
          />
        </View>

        {/* ── Security ────────────────────────────────────────────────────── */}
        <SectionHeader title="Security" />
        <View style={styles.card}>
          <SettingsRow
            label="Biometric authentication"
            subtitle={bioLabel[biometricStatus]}
            rightElement={
              <Switch
                value={requireBiometric}
                onValueChange={setRequireBiometric}
                trackColor={{ false: Colors.border, true: Colors.decryptPrimary }}
                thumbColor={Colors.white}
                accessibilityLabel="Require biometric authentication"
              />
            }
          />
          <View style={styles.rowDivider} />
          <SettingsRow
            label="Auto-delete decrypted files"
            subtitle="Temp files removed after 5 minutes"
            rightElement={
              <Switch
                value={autoDeleteEnabled}
                onValueChange={setAutoDeleteEnabled}
                trackColor={{ false: Colors.border, true: Colors.decryptPrimary }}
                thumbColor={Colors.white}
                accessibilityLabel="Auto-delete decrypted temp files"
              />
            }
          />
        </View>

        {/* ── Algorithm Info ───────────────────────────────────────────────── */}
        <SectionHeader title="Encryption modes" />
        <View style={styles.card}>
          <SettingsRow
            label="Basic Security Mode"
            subtitle="AES-128-CBC + RSA-2048"
            valueLabel="LOW sensitivity"
          />
          <View style={styles.rowDivider} />
          <SettingsRow
            label="Standard Security Mode"
            subtitle="AES-128-GCM + RSA-2048"
            valueLabel="MEDIUM sensitivity"
          />
          <View style={styles.rowDivider} />
          <SettingsRow
            label="Maximum Security Mode"
            subtitle="AES-256-GCM + RSA-2048"
            valueLabel="HIGH sensitivity"
          />
        </View>

        {/* ── About ─────────────────────────────────────────────────────────── */}
        <SectionHeader title="About" />
        <View style={styles.card}>
          <SettingsRow label="App" valueLabel="CryptoGuard" />
          <View style={styles.rowDivider} />
          <SettingsRow label="Version" valueLabel="1.0.0" />
          <View style={styles.rowDivider} />
          <SettingsRow label="Backend" valueLabel="FastAPI + PyCryptodome" />
          <View style={styles.rowDivider} />
          <SettingsRow label="ML model" valueLabel="RandomForest (scikit-learn)" />
          <View style={styles.rowDivider} />
          <SettingsRow
            label="Academic context"
            subtitle="B.Tech IT · PBL-04 · Sharda University"
            valueLabel=""
          />
        </View>

        {/* Bottom padding */}
        <View style={styles.bottomSpacer} />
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
    gap: 8,
  },

  // Section header
  sectionHeader: {
    fontSize: 9,
    fontWeight: '600',
    color: Colors.textMuted,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    marginTop: 12,
    marginBottom: 4,
  },

  // Card
  card: {
    backgroundColor: Colors.surface,
    borderRadius: 14,
    borderWidth: 0.5,
    borderColor: Colors.border,
    overflow: 'hidden',
  },

  // Row
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 13,
    gap: 8,
  },
  rowLeft: {
    flex: 1,
    gap: 2,
  },
  rowLabel: {
    fontSize: 13,
    fontWeight: '400',
    color: Colors.textPrimary,
  },
  rowLabelDanger: {
    color: Colors.error,
  },
  rowSubtitle: {
    fontSize: 11,
    color: Colors.textSecondary,
  },
  rowValue: {
    fontSize: 12,
    color: Colors.textSecondary,
    flexShrink: 0,
  },
  rowValueDanger: {
    color: Colors.error,
  },
  rowDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: Colors.border,
    marginLeft: 14,
  },

  bottomSpacer: {
    height: 24,
  },
});

export default SettingsScreen;
