/**
 * App.tsx — CryptoGuard root navigation and bootstrap logic.
 *
 * Structure:
 *   Bottom Tab Navigator (4 tabs)
 *     ├── Home      → HomeScreen
 *     ├── Encrypt   → Stack: EncryptScreen → EncryptResultScreen
 *     ├── Decrypt   → Stack: DecryptScreen → AuthScreen → DecryptResultScreen
 *     └── Settings  → SettingsScreen
 *
 * On first launch:
 *   1. Check for existing RSA key pair in secure store.
 *   2. If absent → call backend /generate-keys → save both keys.
 *   3. Load public key into Zustand store.
 *
 * RootStackParamList is exported with the flat route names that all existing
 * screens already import and reference — screens continue to work unchanged.
 */

import React, { useEffect } from 'react';
import { Alert, StyleSheet, Text } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator }   from '@react-navigation/native-stack';
import { createBottomTabNavigator }     from '@react-navigation/bottom-tabs';
import { SensitivityLevel }             from './src/theme/colors';

// ── Screen imports ────────────────────────────────────────────────────────────

import HomeScreen          from './src/screens/HomeScreen';
import EncryptScreen       from './src/screens/EncryptScreen';
import EncryptResultScreen from './src/screens/EncryptResultScreen';
import DecryptScreen       from './src/screens/DecryptScreen';
import AuthScreen          from './src/screens/AuthScreen';
import DecryptResultScreen from './src/screens/DecryptResultScreen';
import SettingsScreen      from './src/screens/SettingsScreen';

// ── Service imports ───────────────────────────────────────────────────────────

import { hasRsaKeyPair, saveRsaKeyPair, getRsaPublicKey } from './src/services/secureStore';
import { generateKeys }                                    from './src/services/api';
import { useAppStore }                                     from './src/store/useAppStore';

// ── Route param type — keep flat names so all existing screens compile ────────

export type RootStackParamList = {
  Home:     undefined;
  Encrypt:  undefined;
  EncryptResult: {
    algorithm:        string;
    keyExchange:      string;
    sensitivity:      SensitivityLevel;
    integrity:        'Passed' | 'Failed';
    outputSize:       number;
    outputFilename:   string;
    timeTakenMs:      number;
    keyBits:          number;
    originalFileName: string;
    encFileB64?:      string;   // base64 encrypted bundle — stored in vault for web blob reconstruction
  };
  Decrypt:  undefined;
  Auth: {
    encFileUri:         string;
    encFileName:        string;
    originalAlgorithm:  string;
  };
  DecryptResult: {
    algorithm:        string;
    integrityOk:      boolean;
    timeTakenMs:      number;
    restoredSize:     number;
    originalFileName: string;
    encFileName:      string;
    fileb64:          string;
  };
  Settings: undefined;
};

// Sub-stack param lists (screens within each tab stack)
type EncryptStackParamList = {
  Encrypt:       undefined;
  EncryptResult: RootStackParamList['EncryptResult'];
};

type DecryptStackParamList = {
  Decrypt:       undefined;
  Auth:          RootStackParamList['Auth'];
  DecryptResult: RootStackParamList['DecryptResult'];
};

type TabParamList = {
  HomeTab:     undefined;
  EncryptTab:  undefined;
  DecryptTab:  undefined;
  SettingsTab: undefined;
};

// ── Navigators ────────────────────────────────────────────────────────────────

const Tab           = createBottomTabNavigator<TabParamList>();
const EncryptNav    = createNativeStackNavigator<EncryptStackParamList>();
const DecryptNav    = createNativeStackNavigator<DecryptStackParamList>();

// ── Shared stack screen options ───────────────────────────────────────────────

const STACK_OPTIONS = {
  headerShown:  false,
  contentStyle: { backgroundColor: '#0d0d0f' },
  animation:    'slide_from_right' as const,
};

// ── Sub-navigators (nested inside tab screens) ────────────────────────────────

const EncryptNavigator: React.FC = () => (
  <EncryptNav.Navigator screenOptions={STACK_OPTIONS}>
    <EncryptNav.Screen name="Encrypt"       component={EncryptScreen} />
    <EncryptNav.Screen name="EncryptResult" component={EncryptResultScreen} />
  </EncryptNav.Navigator>
);

const DecryptNavigator: React.FC = () => (
  <DecryptNav.Navigator screenOptions={STACK_OPTIONS}>
    <DecryptNav.Screen name="Decrypt"       component={DecryptScreen} />
    <DecryptNav.Screen name="Auth"          component={AuthScreen} />
    <DecryptNav.Screen name="DecryptResult" component={DecryptResultScreen} />
  </DecryptNav.Navigator>
);

// ── RSA key bootstrap ─────────────────────────────────────────────────────────

function useKeyBootstrap(): void {
  const setRsaPublicKey        = useAppStore((s) => s.setRsaPublicKey);
  const setRsaPrivateKeyExists = useAppStore((s) => s.setRsaPrivateKeyExists);

  useEffect(() => {
    let cancelled = false;

    async function bootstrap(): Promise<void> {
      try {
        const hasPair = await hasRsaKeyPair();

        // Validate stored key is a real PEM before trusting it
        let needsGeneration = !hasPair;
        if (hasPair) {
          const pub = await getRsaPublicKey();
          if (!pub || !pub.trim().startsWith('-----BEGIN PUBLIC KEY-----')) {
            needsGeneration = true; // stale / corrupted key — regenerate
          }
        }

        if (needsGeneration) {
          const { public_key, private_key } = await generateKeys();
          await saveRsaKeyPair(public_key, private_key);

          if (!cancelled) {
            setRsaPublicKey(public_key);
            setRsaPrivateKeyExists(true);
          }
        } else {
          const pub = await getRsaPublicKey();
          if (!cancelled && pub !== null) {
            setRsaPublicKey(pub);
            setRsaPrivateKeyExists(true);
          }
        }
      } catch (err) {
        if (!cancelled) {
          const message = err instanceof Error ? err.message : 'Key bootstrap failed';
          Alert.alert(
            'Setup warning',
            `${message}\n\nYou can generate keys manually in Settings.`,
          );
        }
      }
    }

    void bootstrap();
    return () => { cancelled = true; };
  }, []); // only on mount
}

// ── Root App component ────────────────────────────────────────────────────────

const App: React.FC = () => {
  useKeyBootstrap();

  return (
    <NavigationContainer>
      <Tab.Navigator
        screenOptions={{
          headerShown:             false,
          tabBarActiveTintColor:   '#1D9E75',
          tabBarInactiveTintColor: '#555555',
          tabBarStyle:             styles.tabBar,
          tabBarLabelStyle:        styles.tabLabel,
        }}
      >
        {/* ── Home ──────────────────────────────────────────────────────── */}
        <Tab.Screen
          name="HomeTab"
          component={HomeScreen}
          options={{
            title:                 'Home',
            tabBarActiveTintColor: '#1D9E75',
            tabBarIcon:            ({ color }) => (
              <TabIcon label="⊞" color={color} />
            ),
          }}
        />

        {/* ── Encrypt ───────────────────────────────────────────────────── */}
        <Tab.Screen
          name="EncryptTab"
          component={EncryptNavigator}
          options={{
            title:                 'Encrypt',
            tabBarActiveTintColor: '#534AB7',
            tabBarIcon:            ({ color }) => (
              <TabIcon label="🔒" color={color} />
            ),
          }}
        />

        {/* ── Decrypt ───────────────────────────────────────────────────── */}
        <Tab.Screen
          name="DecryptTab"
          component={DecryptNavigator}
          options={{
            title:                 'Decrypt',
            tabBarActiveTintColor: '#1D9E75',
            tabBarIcon:            ({ color }) => (
              <TabIcon label="🔓" color={color} />
            ),
          }}
        />

        {/* ── Settings ──────────────────────────────────────────────────── */}
        <Tab.Screen
          name="SettingsTab"
          component={SettingsScreen}
          options={{
            title:                 'Settings',
            tabBarActiveTintColor: '#888888',
            tabBarIcon:            ({ color }) => (
              <TabIcon label="⚙" color={color} />
            ),
          }}
        />
      </Tab.Navigator>
    </NavigationContainer>
  );
};

// ── Minimal inline tab icon (uses Text imported at top) ──────────────────────

interface TabIconProps { label: string; color: string }
const TabIcon: React.FC<TabIconProps> = ({ label, color }) => (
  // eslint-disable-next-line react-native/no-inline-styles
  <Text style={{ fontSize: 18, color }}>{label}</Text>
);

// ── Styles ────────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  tabBar: {
    backgroundColor: '#131317',
    borderTopWidth:  0.5,
    borderTopColor:  '#2a2a2e',
    height:          60,
    paddingBottom:   8,
    paddingTop:      6,
  },
  tabLabel: {
    fontSize:   10,
    fontWeight: '500',
    marginTop:  -2,
  },
});

export default App;
